import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalStore } from '@/lib/store/localStore';
import type { AvailabilityOverride, Product, ProductAdditionalData } from '@/lib/domain/types';

let dir = '';

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'giga-override-'));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const product = (id: string, status: Product['availability']['status']): Product => ({
  id,
  sourceId: id,
  sku: `SKU-${id}`,
  name: `Proizvod ${id}`,
  brand: 'B',
  category: 'K',
  tags: [],
  url: 'https://giga.ba/p',
  images: [],
  price: 100,
  compareAtPrice: null,
  discountPercent: null,
  currency: 'BAM',
  descriptionHtml: null,
  shortDescription: null,
  specifications: {},
  options: [],
  variants: [],
  availability: { status, raw: null, checkedAt: null, source: 'products.json' },
  source: 'giga.ba',
  sourceUpdatedAt: null,
  scrapedAt: null,
  lastValidScrapeAt: null,
  contentHash: null,
  extractionStatus: 'complete',
  missingFields: [],
  lastError: null,
});

const additional = (productId: string, weightKg: number | null): ProductAdditionalData => ({
  productId,
  fields: [],
  weightKg,
  dimensionsCm: null,
  updatedAt: '2026-12-16T10:00:00.000Z',
  updatedBy: 'test',
});

describe('ručna dostupnost (R52) — privremena, briše se pri uvozu', () => {
  it('override se primjenjuje pri čitanju, ali se ne upisuje u katalog', async () => {
    const store = new LocalStore(dir);
    await store.upsertProducts([product('giga_1', 'out_of_stock')]);

    const override: AvailabilityOverride = await store.saveAvailabilityOverride(
      'giga_1',
      'in_stock',
      'agent',
    );
    expect(override.status).toBe('in_stock');

    // Sva čitanja vide override...
    expect((await store.getProduct('giga_1'))?.availability.status).toBe('in_stock');
    expect((await store.getProduct('giga_1'))?.availability.source).toBe('manual');
    expect((await store.listProducts(10)).at(0)?.availability.status).toBe('in_stock');
    expect((await store.searchProducts('Proizvod')).at(0)?.availability.status).toBe('in_stock');

    // ...ali katalog (products) ostaje netaknut — uvoz ga ne pregazi.
    const saved = JSON.parse(await readFile(join(dir, 'db.json'), 'utf8')) as {
      products: Record<string, Product>;
    };
    expect(saved.products['giga_1']?.availability.status).toBe('out_of_stock');
  });

  it('poništenje vraća sajtovo stanje', async () => {
    const store = new LocalStore(dir);
    await store.clearAvailabilityOverride('giga_1');
    expect((await store.getProduct('giga_1'))?.availability.status).toBe('out_of_stock');
    expect(await store.getAvailabilityOverride('giga_1')).toBeNull();
  });

  it('clearAvailabilityOverrides briše sva ručna stanja', async () => {
    const store = new LocalStore(dir);
    await store.upsertProducts([product('giga_2', 'in_stock')]);
    await store.saveAvailabilityOverride('giga_1', 'in_stock', 'agent');
    await store.saveAvailabilityOverride('giga_2', 'out_of_stock', 'agent');
    await store.clearAvailabilityOverrides();
    expect(await store.getAvailabilityOverride('giga_1')).toBeNull();
    expect(await store.getAvailabilityOverride('giga_2')).toBeNull();
  });
});

describe('težina je trajna (R51/R53)', () => {
  it('ručni upis težine ide u weights evidenciju sa manual=true', async () => {
    const store = new LocalStore(dir);
    await store.saveProductAdditional(additional('giga_1', 14.9));

    const saved = JSON.parse(await readFile(join(dir, 'db.json'), 'utf8')) as {
      weights: Record<string, { weightKg: number | null; manual: boolean; weightSource: string }>;
    };
    expect(saved.weights['SKU-giga_1']?.weightKg).toBe(14.9);
    expect(saved.weights['SKU-giga_1']?.manual).toBe(true);
    expect(saved.weights['SKU-giga_1']?.weightSource).toBe('agent — ručno uneseno');
  });

  it('brisanje težine briše i evidenciju da se ne vrati', async () => {
    const store = new LocalStore(dir);
    await store.saveProductAdditional(additional('giga_1', null));

    const saved = JSON.parse(await readFile(join(dir, 'db.json'), 'utf8')) as {
      weights: Record<string, unknown>;
    };
    expect(saved.weights['SKU-giga_1']).toBeUndefined();
  });
});
