import { describe, expect, it } from 'vitest';
import { selectWeight } from '@/lib/domain/weightSelection';
import type { WeightRecord } from '@/lib/domain/types';

const NOW = '2026-12-16T10:00:00.000Z';

const memory = (overrides: Partial<WeightRecord> = {}): WeightRecord => ({
  sku: 'SKU-1',
  productName: 'Test proizvod',
  weightKg: 12.5,
  dimensionsCm: null,
  weightType: 'actual',
  weightSource: 'agent — ručno uneseno',
  weightConfidence: 'high',
  weightUpdatedAt: '2026-12-15T10:00:00.000Z',
  ...overrides,
});

describe('selectWeight — koja težina pobjeđuje pri uvozu (R51/R53)', () => {
  it('ručno unesena težina (manual) ima prednost nad feedom', () => {
    const chosen = selectWeight(20_000, memory({ manual: true }), NOW);
    expect(chosen?.weightKg).toBe(12.5);
    expect(chosen?.manual).toBe(true);
    expect(chosen?.weightSource).toBe('agent — ručno uneseno');
  });

  it('feed (grams) pobjeđuje zapamćenu težinu koja nije ručna', () => {
    const chosen = selectWeight(20_000, memory({ manual: false }), NOW);
    expect(chosen?.weightKg).toBe(20);
    expect(chosen?.weightSource).toBe('giga.ba (podatak sa sajta)');
    expect(chosen?.manual).toBe(false);
  });

  it('feed bez memorije — težina iz grams', () => {
    const chosen = selectWeight(7_900, null, NOW);
    expect(chosen?.weightKg).toBe(7.9);
    expect(chosen?.weightType).toBe('actual');
  });

  it('bez feeda — vraća zapamćenu težinu', () => {
    const chosen = selectWeight(null, memory({ manual: false }), NOW);
    expect(chosen?.weightKg).toBe(12.5);
  });

  it('ručna memorija bez težine ne blokira feed', () => {
    const chosen = selectWeight(5_000, memory({ manual: true, weightKg: null }), NOW);
    expect(chosen?.weightKg).toBe(5);
    expect(chosen?.manual).toBe(false);
  });

  it('nijedan izvor — null (težina se ne izmišlja)', () => {
    expect(selectWeight(null, memory({ weightKg: null }), NOW)).toBeNull();
    expect(selectWeight(0, null, NOW)).toBeNull();
    expect(selectWeight(null, null, NOW)).toBeNull();
  });

  it('dimenzije iz memorije se prenose na feed rezultat', () => {
    const dims = { lengthCm: 10, widthCm: 5, heightCm: 3 };
    const chosen = selectWeight(20_000, memory({ manual: false, dimensionsCm: dims }), NOW);
    expect(chosen?.dimensionsCm).toEqual(dims);
  });
});
