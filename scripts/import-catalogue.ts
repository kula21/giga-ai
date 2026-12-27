/**
 * Ponovni uvoz cijelog kataloga sa javne stranice giga.ba.
 *
 *   npm run import:catalogue            (ili: npx tsx --env-file=.env.local scripts/import-catalogue.ts)
 *   --reset     prvo obrise katalog (giga_products, giga_additional) — samo uz potvrdu
 *   --limit N   uvezi samo prvih N proizvoda (proba)
 *
 * Tezine se ne gube: trajne su u giga_weights (kljuc = SKU). Redoslijed pri
 * odabiru: ručno unesena težina agenta (manual) > feed (grams) > zapamćena.
 *
 * Ručna stanja dostupnosti (giga_availability) su PRIVREMENA i brišu se pri
 * svakom uvozu — novi podaci sa giga.ba su ponovo mjerodavni (R52/R53).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { normalizeShopifyProduct, type ShopifyProduct } from '../lib/domain/productNormalize';
import { selectWeight } from '../lib/domain/weightSelection';
import { dimensionsFromSpecs } from '../lib/domain/dimensions';
import type { Product, WeightRecord } from '../lib/domain/types';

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
/** Vec skinut feed (npr. kroz browser kad sajt blokira server) — { products: [...] } */
const FROM_FILE = (() => {
  const i = args.indexOf('--from');
  return i >= 0 ? (args[i + 1] ?? null) : null;
})();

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
  const oldWeights = (await db.ref('giga_weights').get()).val() as Record<string, WeightRecord> | null;
  const weights: Record<string, WeightRecord> = {};

  // 1) Trajne tezine agenta (manual=true) — pamte se bez obzira na feed (R53).
  for (const [sku, entry] of Object.entries(oldWeights ?? {})) {
    if (!entry || typeof entry.weightKg !== 'number' || entry.weightKg <= 0) continue;
    weights[sku] = { ...entry, sku };
  }
  // 2) Naslijedeni zapisi iz giga_additional (stariji uvoz, bez giga_weights).
  for (const [id, product] of Object.entries(oldProducts ?? {})) {
    const sku = String(product.sku ?? '').trim();
    if (!sku || weights[sku]) continue;
    const extra = oldAdditional?.[id] ?? {};
    const weightKg = typeof extra.weightKg === 'number' && extra.weightKg > 0 ? extra.weightKg : null;
    const dims = (extra.dimensionsCm as WeightRecord['dimensionsCm']) ?? null;
    if (weightKg === null && !dims) continue;
    weights[sku] = {
      sku,
      productName: product.name ?? '',
      weightKg,
      dimensionsCm: dims,
      weightType: weightKg !== null ? 'actual' : null,
      weightSource: 'interna evidencija',
      weightConfidence: weightKg !== null ? 'high' : null,
      weightUpdatedAt: new Date().toISOString(),
      manual: false,
    };
  }
  const manualCount = Object.values(weights).filter((entry) => entry.manual).length;
  console.log(`   zapamceno ${Object.keys(weights).length} SKU sa tezinom/dimenzijama (od toga ručno unesenih: ${manualCount})`);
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
  // Kada je feed skinut u fajl (--from), ne idemo na mrezu.
  const fromFile = FROM_FILE
    ? ((JSON.parse(readFileSync(FROM_FILE, 'utf8')) as { products?: ShopifyProduct[] }).products ?? [])
    : null;
  if (fromFile) console.log(`   iz fajla: ${fromFile.length} proizvoda`);
  let page = 1;
  for (;;) {
    const list = fromFile ? (page === 1 ? fromFile : []) : await fetchPage(page);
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

  // tezine: ručno unesena (manual) > feed grams > zapamćena (R51/R53)
  let fromFeed = 0;
  let fromMemory = 0;
  let fromManual = 0;
  let fromSpecsDims = 0;
  const weightBatch: Record<string, unknown> = {};
  for (const product of products) {
    if (!product.sku) continue;
    const feed = feedGrams[product.sku];
    const memory = weights[product.sku] ?? null;
    const entry = selectWeight(feed && feed.grams > 0 ? feed.grams : null, memory, now);
    // Dimenzije: zapamćene (agent ili sajt) ili iz specifikacija („Dimenzije").
    const specsDims = dimensionsFromSpecs(product.specifications);
    const dims = entry?.dimensionsCm ?? specsDims;
    if (!entry && !dims) continue;
    if (entry?.manual) fromManual += 1;
    else if (entry && feed && feed.grams > 0) fromFeed += 1;
    else if (entry) fromMemory += 1;
    if (specsDims) fromSpecsDims += 1;

    if (entry) {
      weightBatch[`giga_weights/${product.sku}`] = { ...entry, dimensionsCm: dims };
      weightBatch[`giga_additional/${product.id}/weightKg`] = entry.weightKg;
      weightBatch[`giga_additional/${product.id}/weightType`] = entry.weightType;
      weightBatch[`giga_additional/${product.id}/weightSource`] = entry.weightSource;
      weightBatch[`giga_additional/${product.id}/weightConfidence`] = entry.weightConfidence;
      weightBatch[`giga_additional/${product.id}/weightUpdatedAt`] = entry.weightUpdatedAt;
      weightBatch[`giga_additional/${product.id}/manual`] = Boolean(entry.manual);
    }
    weightBatch[`giga_additional/${product.id}/productId`] = product.id;
    weightBatch[`giga_additional/${product.id}/dimensionsCm`] = dims;
    weightBatch[`giga_additional/${product.id}/updatedAt`] = now;
    weightBatch[`giga_additional/${product.id}/updatedBy`] = 'uvoz';
  }

  const keys = Object.keys(weightBatch);
  for (let i = 0; i < keys.length; i += 200) {
    const batch: Record<string, unknown> = {};
    for (const k of keys.slice(i, i + 200)) batch[k] = weightBatch[k];
    await db.ref().update(batch);
  }
  console.log(`   tezina: ručno unesenih ${fromManual} | iz feeda ${fromFeed} | zapamćenih ${fromMemory}`);
  console.log(`   dimenzije iz specifikacija: ${fromSpecsDims}`);

  // Ručna stanja dostupnosti su privremena (R52) — novi podaci sa giga.ba su
  // upravo učitani, pa ponovo pobjeđuju. Težine se NE diraju (trajne su).
  const overridden = (await db.ref('giga_availability').get()).val() as Record<string, unknown> | null;
  const overrideCount = Object.keys(overridden ?? {}).length;
  if (overrideCount) {
    await db.ref('giga_availability').remove();
    console.log(`   obrisano ručnih stanja dostupnosti: ${overrideCount}`);
  }

  const total = Object.keys(((await db.ref('giga_products').get()).val() as Record<string, unknown>) ?? {}).length;
  console.log(`GOTOVO. Proizvoda u bazi: ${total}`);
  process.exit(0);
}

main().catch((error) => {
  console.error('GRESKA:', error);
  process.exit(1);
});
