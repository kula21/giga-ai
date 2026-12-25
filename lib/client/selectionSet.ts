'use client';

/**
 * „Izbor" — skup artikala koje agent označi da kupcu ponudi kao opcije.
 *
 * Razlika od obračuna: obračun je NARUDŽBA (količine, popusti, jedna dostava za
 * sve, jedno ukupno), a izbor je PONUDA — kupac bira jedan od navedenih
 * artikala, pa svaki ima svoju cijenu i svoju dostavu pojedinačno.
 *
 * Čuva se u localStorage, odvojeno od obračuna.
 */

export interface SelectionItem {
  productId: string;
  name: string;
  sku: string | null;
  /** Cijena jednog komada (bez popusta — u izboru nema količine). */
  unitPrice: number;
  currency: string;
  /** Težina komada; iz nje se računa dostava za taj artikal pojedinačno. */
  weightKg?: number | null;
  imageUrl?: string | null;
}

const STORAGE_KEY = 'giga.products.selection.v1';

export function loadSelection(): SelectionItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SelectionItem => Boolean(item) && typeof (item as SelectionItem).productId === 'string')
      .map((item) => ({
        productId: item.productId,
        name: String(item.name ?? ''),
        sku: item.sku ?? null,
        unitPrice: Number.isFinite(item.unitPrice) ? item.unitPrice : 0,
        currency: item.currency === 'BAM' || item.currency === 'KM' ? item.currency : 'BAM',
        weightKg: typeof item.weightKg === 'number' && item.weightKg > 0 ? item.weightKg : null,
        imageUrl: item.imageUrl ?? null,
      }));
  } catch {
    return [];
  }
}

export function saveSelection(items: SelectionItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Bez localStorage izbor i dalje radi u memoriji stranice.
  }
}
