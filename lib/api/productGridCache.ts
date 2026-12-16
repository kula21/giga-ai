/**
 * Rezultati mreže proizvoda (/api/products) se pamte 60 s.
 *
 * Dijeljeni modul — ako cache živi u route modulu, svaka ruta dobije svoju
 * kopiju i invalidacija iz druge route ne bi pobjegla. Zato ga drugi moduli
 * (npr. ručna dostupnost) mogu pokvariti da mreža odmah prikaže novo stanje.
 */
export interface GridCacheEntry {
  at: number;
  rows: unknown[];
}

const cache = new Map<string, GridCacheEntry>();
const TTL_MS = 60_000;
const MAX_ENTRIES = 40;

export function getGridRows(key: string): unknown[] | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.rows;
}

export function setGridRows(key: string, rows: unknown[]): void {
  cache.set(key, { at: Date.now(), rows });
  if (cache.size > MAX_ENTRIES) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
}

/** Nakon ručne izmjene dostupnosti — mreža da odmah prikaže novo stanje. */
export function invalidateProductGrid(): void {
  cache.clear();
}
