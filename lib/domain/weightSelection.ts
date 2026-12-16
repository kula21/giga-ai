import type { WeightRecord } from './types';

/**
 * Koja težina se upisuje prilikom uvoza kataloga (R51/R53):
 *
 *   1. ručno unesena težina agenta (`manual`) — TRAJNA je, ima prednost nad
 *      zvaničnim feedom jer ju je agent svjesno unio/ispravio,
 *   2. težina iz feeda giga.ba (`grams`) — zvanični podatak sajta,
 *   3. zapamćena prethodna vrijednost (interna evidencija).
 *
 * Čista funkcija bez I/O-ja da se lako testira.
 */
export function selectWeight(
  feedGrams: number | null,
  memory: WeightRecord | null,
  now: string,
): WeightRecord | null {
  const memoryHasWeight =
    memory !== null && typeof memory.weightKg === 'number' && memory.weightKg > 0;

  // 1. Ručno unesena težina uvijek pobjeđuje — trajna je (R53).
  if (memory?.manual && memoryHasWeight) {
    return { ...memory, manual: true };
  }

  // 2. Zvanični podatak sa sajta.
  if (feedGrams !== null && feedGrams > 0) {
    return {
      sku: memory?.sku ?? '',
      productName: memory?.productName ?? '',
      weightKg: Math.round(feedGrams) / 1000,
      dimensionsCm: memory?.dimensionsCm ?? null,
      weightType: 'actual',
      weightSource: 'giga.ba (podatak sa sajta)',
      weightConfidence: 'high',
      weightUpdatedAt: now,
      manual: false,
    };
  }

  // 3. Zapamćena vrijednost (nema feeda).
  if (memoryHasWeight && memory) {
    return { ...memory, weightUpdatedAt: memory.weightUpdatedAt ?? now };
  }

  return null;
}
