/**
 * Ponovni uvoz cijelog kataloga sa javne stranice giga.ba.
 *
 *   npm run import:catalogue            (ili: npx tsx --env-file=.env.local scripts/import-catalogue.ts)
 *   --reset     prvo obrise katalog (giga_products, giga_additional) — samo uz potvrdu
 *   --limit N   uvezi samo prvih N proizvoda (proba)
 *
 * Tezine se ne gube: prije uvoza se sve postojece tezine i dimenzije spremaju u
 * giga_weights (kljuc = SKU), a poslije uvoza se ponovo pripajaju proizvodima.
 * Tezina iz feeda (polje `grams`) ima prednost jer je zvanican podatak sajta.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { normalizeShopifyProduct, type ShopifyProduct } from '../lib/domain/productNormalize';
import type { Product } from '../lib/domain/types';

const BASE = 'https://giga.ba';
const PAGE_SIZE = 250;
const GAP_MS = Number(process.env.IMPORT_GAP_MS ?? 1500);
const UA = 'GIGA-AI/1.0 (catalogue import)';

const args = process.argv.slice(2);
const RESET = args.includes('--reset');
const LIMIT = (() => {
  const i = args.indexOf('--limit');
  return i >= 0 ? Number(args[i + 1]) : Infinity;
})();

interface WeightEntry {
  sku: string;
  productName: string;
  weightKg: number | null;
  dimensionsCm: { lengthCm: number | null; widthCm: number | null; heightCm: number | null } | null;
  weightType: 'actual' | 'estimated' | null;
  weightSource: string;
  weightConfidence: string | null;
  weightUpdatedAt: string;
}

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(join(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && m[1]) out[m[1]] = m[2] ?? '';
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(page: number): Promise<ShopifyProduct[]> {
  const url = `${BASE}/products.json?limit=${PAGE_SIZE}&page=${page}`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (res.status === 429 || res.status >= 500) {
      const wait = 5000 * (attempt + 1);
      console.log(`  HTTP ${res.status} — cekam ${wait} ms`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} za ${url}`);
    const data = (await res.json()) as { products?: ShopifyProduct[] };
    return data.products ?? [];
  }
  throw new Error(`Neuspjesno citanje stranice ${page}`);
}

async function main() {
  const env = loadEnv();
  const credentialPath = (env.FIREBASE_SERVICE_ACCOUNT_PATH ?? '').replace(/^~/, homedir());
  if (!getApps().length) {
    initializeApp({
      credential: cert(JSON.parse(readFileSync(credentialPath, 'utf8'))),
      databaseURL: env.FIREBASE_DB_URL,
    });
  }
  const db = getDatabase();
  mkdirSync('backups', { recursive: true });

  // ---- 1. sacuvaj sve postojece tezine (prije bilo kakvog brisanja) ------
  console.log('1/4 cuvam postojece tezine…');
  const oldProducts = (await db.ref('giga_products').get()).val() as Record<string, Product> | null;
  const oldAdditional = (await db.ref('giga_additional').get()).val() as Record<string, Record<string, unknown>> | null;
  const weights: Record<string, WeightEntry> = {};

  for (const [id, product] of Object.entries(oldProducts ?? {})) {
    const extra = oldAdditional?.[id] ?? {};
    const weightKg = typeof extra.weightKg === 'number' && extra.weightKg > 0 ? extra.weightKg : null;
    const dims = (extra.dimensionsCm as WeightEntry['dimensionsCm']) ?? null;
    if (weightKg === null && !dims) continue;
    const sku = String(product.sku ?? '').trim();
    if (!sku) continue;
    const prev = weights[sku];
    if (prev && prev.weightKg !== null && (weightKg === null || prev.weightKg >= weightKg)) continue;
    weights[sku] = {
      sku,
      productName: product.name ?? '',
      weightKg,
      dimensionsCm: dims,
      weightType: weightKg !== null ? 'actual' : null,
      weightSource: 'interna evidencija',
      weightConfidence: weightKg !== null ? 'high' : null,
      weightUpdatedAt: new Date().toISOString(),
    };
  }
  console.log(`   zapamceno ${Object.keys(weights).length} SKU sa tezinom/dimenzijama`);
  writeFileSync(join('backups', 'weights-master.json'), JSON.stringify({ savedAt: new Date().toISOString(), count: Object.keys(weights).length, items: weights }, null, 1));

  // ---- 2. reset kataloga (samo ako je trazeno) --------------------------
  if (RESET) {
    console.log('2/4 brisem stari katalog…');
    const backupFile = join('backups', `catalogue-before-reset-${new Date().toISOString().slice(0, 10)}.json`);
    writeFileSync(backupFile, JSON.stringify({ products: oldProducts, additional: oldAdditional }, null, 0));
    console.log('   backup:', backupFile);
    await db.ref('giga_products').remove();
    await db.ref('giga_additional').remove();
    console.log('   katalog obrisan');
  } else {
    console.log('2/4 reset preskocen (dodaj --reset da se katalog obrise)');
  }

  // ---- 3. uvoz sa giga.ba ----------------------------------------------
  console.log('3/4 uvozim katalog sa giga.ba…');
  const products: Product[] = [];
  const feedGrams: Record<string, { grams: number; title: string }> = {};
  let page = 1;
  for (;;) {
    const list = await fetchPage(page);
    if (!list.length) break;
    for (const raw of list) {
      if (products.length >= LIMIT) break;
      try {
        const { product } = normalizeShopifyProduct(raw, { currency: 'BAM', domain: BASE });
        products.push(product);
        const grams = Math.max(...(raw.variants ?? []).map((v) => Number(v.grams) || 0));
        if (product.sku && grams > 0) feedGrams[product.sku] = { grams, title: product.name };
      } catch (error) {
        console.log('   preskoceno:', raw?.id, (error as Error).message);
      }
    }
    console.log(`   strana ${page}: ukupno ${products.length}`);
    if (products.length >= LIMIT) break;
    if (list.length < PAGE_SIZE) break;
    page += 1;
    await sleep(GAP_MS);
  }
  console.log(`   uvezeno proizvoda: ${products.length} | sa tezinom iz feeda: ${Object.keys(feedGrams).length}`);

  // ---- 4. upis proizvoda + tezina --------------------------------------
  console.log('4/4 upisujem u bazu…');
  const now = new Date().toISOString();
  for (let i = 0; i < products.length; i += 200) {
    const batch: Record<string, unknown> = {};
    for (const product of products.slice(i, i + 200)) {
      batch[`giga_products/${product.id}`] = product;
    }
    await db.ref().update(batch);
    if (i % 1000 === 0) console.log(`   upisano ${Math.min(i + 200, products.length)} / ${products.length}`);
  }

  // tezine: feed (grams) ima prednost, zatim zapamcena vrijednost po SKU
  let fromFeed = 0;
  let fromMemory = 0;
  const weightBatch: Record<string, unknown> = {};
  for (const product of products) {
    if (!product.sku) continue;
    const feed = feedGrams[product.sku];
    const memory = weights[product.sku];
    let entry: WeightEntry | null = null;

    if (feed && feed.grams > 0) {
      fromFeed += 1;
      entry = {
        sku: product.sku,
        productName: product.name,
        weightKg: Math.round((feed.grams / 1000) * 1000) / 1000,
        dimensionsCm: memory?.dimensionsCm ?? null,
        weightType: 'actual',
        weightSource: 'giga.ba (podatak sa sajta)',
        weightConfidence: 'high',
        weightUpdatedAt: now,
      };
    } else if (memory) {
      fromMemory += 1;
      entry = { ...memory, productName: product.name, weightUpdatedAt: memory.weightUpdatedAt ?? now };
    }
    if (!entry) continue;

    weightBatch[`giga_weights/${product.sku}`] = entry;
    weightBatch[`giga_additional/${product.id}/productId`] = product.id;
    weightBatch[`giga_additional/${product.id}/weightKg`] = entry.weightKg;
    weightBatch[`giga_additional/${product.id}/dimensionsCm`] = entry.dimensionsCm;
    weightBatch[`giga_additional/${product.id}/weightType`] = entry.weightType;
    weightBatch[`giga_additional/${product.id}/weightSource`] = entry.weightSource;
    weightBatch[`giga_additional/${product.id}/weightConfidence`] = entry.weightConfidence;
    weightBatch[`giga_additional/${product.id}/weightUpdatedAt`] = entry.weightUpdatedAt;
    weightBatch[`giga_additional/${product.id}/updatedAt`] = now;
    weightBatch[`giga_additional/${product.id}/updatedBy`] = 'uvoz';
  }

  const keys = Object.keys(weightBatch);
  for (let i = 0; i < keys.length; i += 200) {
    const batch: Record<string, unknown> = {};
    for (const k of keys.slice(i, i + 200)) batch[k] = weightBatch[k];
    await db.ref().update(batch);
  }
  console.log(`   tezina iz feeda: ${fromFeed} | iz zapamcenih: ${fromMemory}`);

  const total = Object.keys(((await db.ref('giga_products').get()).val() as Record<string, unknown>) ?? {}).length;
  console.log(`GOTOVO. Proizvoda u bazi: ${total}`);
  process.exit(0);
}

main().catch((error) => {
  console.error('GRESKA:', error);
  process.exit(1);
});
