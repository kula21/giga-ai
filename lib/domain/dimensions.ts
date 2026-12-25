import type { ProductDimensions } from './types';

/**
 * Dimenzije iz specifikacija sa giga.ba (polje „Dimenzije" i slično).
 *
 * Sajt ih piše na razne načine:
 *   "299 x 195 x 20 mm (ŠxVxD)"
 *   "120x50x14MM"
 *   "15x20x16 CM"
 *   "140 CM visina x 45 CM širina"
 *
 * Uvijek se pretvara u centimetre (mm ÷ 10, m × 100) jer aplikacija radi u cm.
 * Ako redoslijed nije jasno označen, podrazumijeva se (dužina × širina × visina).
 */
export function parseDimensions(raw: string | null | undefined): ProductDimensions | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;

  const numbers = text.match(/\d+(?:[.,]\d+)?/g);
  if (!numbers || numbers.length < 2) return null;

  const lower = text.toLowerCase();
  let factor = 1;
  if (/mm\b/.test(lower)) factor = 0.1;
  else if (!/cm/.test(lower) && /\bm\b/.test(lower)) factor = 100;

  const toCm = (value: string) => Math.round(Number(value.replace(',', '.')) * factor * 100) / 100;

  // Oznake redoslijeda u zagradi: (ŠxVxD), (DxŠxV), (WxHxD)...
  const orderMatch = text.match(/\(([^)]*)\)/);
  if (orderMatch) {
    const letters = (orderMatch[1] ?? '')
      .split(/x/i)
      .map((part) => part.trim().toUpperCase().replace(/[^A-ZŠĐČĆŽ]/g, ''))
      .join('');
    if (letters.length >= 3) {
      const dims: ProductDimensions = { lengthCm: null, widthCm: null, heightCm: null };
      for (let i = 0; i < 3; i += 1) {
        const rawValue = numbers[i];
        if (rawValue === undefined) break;
        const value = toCm(rawValue);
        const letter = letters[i] as string;
        if (letter === 'D' || letter === 'L') dims.lengthCm = value;
        else if (letter === 'Š' || letter === 'S' || letter === 'W') dims.widthCm = value;
        else if (letter === 'V' || letter === 'H') dims.heightCm = value;
      }
      if (dims.lengthCm !== null || dims.widthCm !== null || dims.heightCm !== null) return dims;
    }
  }

  // Dva broja sa riječima: "140 CM visina x 45 CM širina".
  if (numbers.length === 2 && /visin|širin|dužin|dubin/i.test(text)) {
    const dims: ProductDimensions = { lengthCm: null, widthCm: null, heightCm: null };
    const parts = text.split(/\bx\b/i);
    for (const part of parts) {
      const value = part.match(/\d+(?:[.,]\d+)?/);
      if (!value) continue;
      if (/visin/i.test(part)) dims.heightCm = toCm(value[0]);
      else if (/širin/i.test(part)) dims.widthCm = toCm(value[0]);
      else if (/dužin|dubin/i.test(part)) dims.lengthCm = toCm(value[0]);
    }
    if (dims.lengthCm !== null || dims.widthCm !== null || dims.heightCm !== null) return dims;
  }

  // Tri broja bez oznaka: dužina × širina × visina.
  if (numbers.length >= 3) {
    return {
      lengthCm: toCm(numbers[0] as string),
      widthCm: toCm(numbers[1] as string),
      heightCm: toCm(numbers[2] as string),
    };
  }

  return null;
}

/**
 * Traži dimenzije u specifikacijama proizvoda. Prvo tačan ključ „Dimenzije",
 * pa bilo koji kraći ključ koji sadrži „dimenz".
 */
export function dimensionsFromSpecs(
  specs: Record<string, string> | null | undefined,
): ProductDimensions | null {
  const entries = Object.entries(specs ?? {});
  const candidates = entries
    .filter(([key]) => /dimenz/i.test(key))
    .sort(([a], [b]) => {
      const exactA = /^dimenzije$/i.test(a) ? 0 : 1;
      const exactB = /^dimenzije$/i.test(b) ? 0 : 1;
      return exactA - exactB || a.length - b.length;
    });

  for (const [, value] of candidates) {
    const parsed = parseDimensions(value);
    if (parsed) return parsed;
  }
  return null;
}
