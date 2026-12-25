/**
 * Dimenzije iz specifikacija sa giga.ba (polje „Dimenzije") u giga_additional.
 *
 *   npx tsx --env-file=.env.local scripts/backfill-dimensions.ts
 *   npx tsx --env-file=.env.local scripts/backfill-dimensions.ts --dry   (samo proba)
 *
 * Ne dira dimenzije koje je agent ručno unio (samo popunjava prazna polja).
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { dimensionsFromSpecs } from '../lib/domain/dimensions';
import type { Product, ProductDimensions } from '../lib/domain/types';

const DRY = process.argv.includes('--dry');

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && m[1]) out[m[1]] = (m[2] ?? '').replace(/^["']|["']$/g, '');
  }
  return out;
}

const hasDims = (dims: ProductDimensions | null | undefined): boolean =>
  Boolean(dims && (dims.lengthCm || dims.widthCm || dims.heightCm));

async function main() {
  const env = loadEnv();
  if (!getApps().length) {
    initializeApp({
      credential: cert(
        JSON.parse(
          readFileSync((env.FIREBASE_SERVICE_ACCOUNT_PATH ?? '').replace(/^~/, homedir()), 'utf8'),
        ),
      ),
      databaseURL: env.FIREBASE_DB_URL,
    });
  }
  const db = getDatabase();
  const products = ((await db.ref('giga_products').get()).val() as Record<string, Product>) ?? {};
  const additional =
    ((await db.ref('giga_additional').get()).val() as Record<string, Record<string, unknown>>) ?? {};

  let filled = 0;
  let skippedManual = 0;
  let noDims = 0;
  const batch: Record<string, unknown> = {};
  const now = new Date().toISOString();

  for (const [id, product] of Object.entries(products)) {
    const extra = additional[id] ?? {};
    const existing = extra.dimensionsCm as ProductDimensions | null | undefined;
    if (hasDims(existing)) {
      skippedManual += 1;
      continue;
    }
    const dims = dimensionsFromSpecs(product.specifications);
    if (!dims) {
      noDims += 1;
      continue;
    }
    filled += 1;
    batch[`giga_additional/${id}/productId`] = product.id;
    batch[`giga_additional/${id}/dimensionsCm`] = dims;
    batch[`giga_additional/${id}/dimensionsSource`] = 'giga.ba (specifikacije)';
    batch[`giga_additional/${id}/dimensionsUpdatedAt`] = now;
    batch[`giga_additional/${id}/updatedAt`] = now;
    batch[`giga_additional/${id}/updatedBy`] = 'uvoz';
  }

  if (!DRY) {
    const keys = Object.keys(batch);
    for (let i = 0; i < keys.length; i += 200) {
      const chunk: Record<string, unknown> = {};
      for (const key of keys.slice(i, i + 200)) chunk[key] = batch[key];
      await db.ref().update(chunk);
    }
  }

  console.log(`proizvoda: ${Object.keys(products).length}`);
  console.log(`dimenzije popunjene: ${filled}`);
  console.log(`preskoceno (vec ima dimenzije): ${skippedManual}`);
  console.log(`bez dimenzija u specifikacijama: ${noDims}`);
  if (DRY) console.log('(dry run — nista nije upisano)');
  process.exit(0);
}

main().catch((error) => {
  console.error('GRESKA:', error);
  process.exit(1);
});
