import type { AvailabilityStatus } from './types';
import { formatMoney } from './money';

export interface SelectionMessageItem {
  name: string;
  /** Cijena artikla, u KM. */
  priceKm: number | null;
  /** Dostava za taj artikal pojedinačno, u KM; null = nije poznata. */
  deliveryAmountKm: number | null;
  /** Ukupno za taj artikal (cijena + dostava), u KM. */
  totalKm: number | null;
}

export interface SelectionMessageInput {
  items: SelectionMessageItem[];
  /** Potpis iz Postavki, već renderovan. */
  signature: string;
}

export interface QuoteMessageItem {
  name: string;
  /** Koliko komada. */
  quantity: number;
  /** Cijena jednog komada poslije popusta, u KM. */
  unitPriceKm: number;
  /** Ukupno za tu stavku (cijena × količina), u KM. */
  lineTotalKm: number;
}

export interface QuoteMessageInput {
  items: QuoteMessageItem[];
  /** Dostava za cijeli paket, u KM; null = nije izračunata. */
  deliveryAmountKm: number | null;
  /** Ukupno proizvodi (bez dostave), u KM. */
  itemsTotalKm: number;
  /** Ukupno sve sa dostavom, u KM. */
  grandTotalKm: number;
  /** Potpis iz Postavki, već renderovan. */
  signature: string;
}

export interface ArticleMessageInput {
  name: string;
  /** Cijena u KM (npr. 300 ili 69.5). */
  priceKm: number | null;
  /** Iznos dostave u KM; null = težina nije poznata. */
  deliveryAmountKm: number | null;
  status: AvailabilityStatus;
  /** Potpis iz Postavki, već renderovan (renderSignature). */
  signature: string;
}

/**
 * Iznos u tekstu za kupca: cijeli iznosi bez decimala („300 KM“), iznosi sa
 * centima decimalnim zarezom („69,50 KM“). Nikad „BAM“ (R49).
 */
function kmText(km: number | null): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '________ KM';
  if (Number.isInteger(km)) return `${km.toLocaleString('bs-BA')} KM`;
  return formatMoney(km);
}

/**
 * Tekst za kopiranje u razgovor (WhatsApp) — po uzoru na onaj što agent šalje
 * kupcu: pozdrav, artikal sa cijenom i dostavom, lista podataka, uvjeti, potpis
 * iz Postavki (R37). Kupac nikad ne vidi težinu (R35).
 */
export function buildArticleMessage(input: ArticleMessageInput): string {
  const { name, priceKm, deliveryAmountKm, status, signature } = input;
  const price = kmText(priceKm);

  const availability =
    status === 'in_stock'
      ? `Artikal ${name} je dostupan na stanju po cijeni od ${price}.`
      : status === 'out_of_stock'
        ? `Artikal ${name} trenutno nije dostupan na stanju. Cijena: ${price}.`
        : `Artikal ${name} — dostupnost treba potvrditi. Cijena: ${price}.`;

  const deliveryLine =
    deliveryAmountKm === null
      ? 'Dostava se računa po težini paketa.'
      : `Dostava je ${kmText(deliveryAmountKm)} za cijelu BiH.`;

  const body = [
    'Poštovani,',
    '',
    availability,
    '',
    'Rok isporuke je 2 do 3 radna dana',
    '',
    'Za narudžbu, molimo Vas da nam dostavite sljedeće podatke:',
    '',
    'Ime i prezime',
    'Grad',
    'Adresa',
    'Broj telefona',
    'Rezervni broj telefona ukoliko na prvi ne budete dostupni',
    '',
    `${deliveryLine} Paket možete otvoriti i provjeriti prije preuzimanja.`,
    'Rok za povrat robe je 15 dana, pod uslovom da je proizvod u originalnom pakovanju. Troškove povrata snosi kupac.',
    'Za sva dodatna pitanja, stojimo Vam na raspolaganju.',
  ].join('\n');

  return signature ? `${body}\n\n${signature}` : body;
}

/**
 * Ponuda iz bora (opcije): kupac sam bira jedan od navedenih artikala, pa
 * svaki ima SVOJU cijenu i SVOJU dostavu pojedinačno — nema zajedničkog
 * ukupnog iznosa kao u obračunu. Kupac ne vidi težinu (R35), nema „BAM” (R49).
 */
export function buildSelectionMessage(input: SelectionMessageInput): string {
  const { items, signature } = input;

  const rows = items.map((item, index) => {
    const price = kmText(item.priceKm);
    if (item.deliveryAmountKm === null) return `${index + 1}. ${item.name} — ${price}`;
    return `${index + 1}. ${item.name} — ${price} + dostava ${kmText(item.deliveryAmountKm)}${
      item.totalKm !== null ? ` = ${kmText(item.totalKm)}` : ''
    }`;
  });

  const body = [
    'Poštovani,',
    '',
    'Artikli koje možete izabrati:',
    ...rows,
    '',
    'Cijene važe za jedan komad, a dostava je navedena za svaki artikal pojedinačno.',
    '',
    'Rok isporuke je 2 do 3 radna dana',
    '',
    'Za narudžbu, molimo Vas da nam dostavite sljedeće podatke:',
    '',
    'Ime i prezime',
    'Grad',
    'Adresa',
    'Broj telefona',
    'Rezervni broj telefona ukoliko na prvi ne budete dostupni',
    '',
    'Paket možete otvoriti i provjeriti prije preuzimanja.',
    'Rok za povrat robe je 15 dana, pod uslovom da je proizvod u originalnom pakovanju. Troškove povrata snosi kupac.',
    'Za sva dodatna pitanja, stojimo Vam na raspolaganju.',
  ].join('\n');

  return signature ? `${body}\n\n${signature}` : body;
}

/**
 * Isti tekst kao za jedan artikal, ali za CIJELI obračun: svaka stavka sa
 * svojom cijenom, pa ukupno proizvodi, dostava i ukupno sve — spremno za
 * kopiranje u razgovor s kupcem. Kupac ne vidi težinu (R35), nema „BAM” (R49).
 */
export function buildQuoteMessage(input: QuoteMessageInput): string {
  const { items, deliveryAmountKm, itemsTotalKm, grandTotalKm, signature } = input;

  const rows = items.map((item, index) => {
    const quantity = item.quantity > 1 ? `${item.quantity} kom × ${kmText(item.unitPriceKm)} = ` : '';
    return `${index + 1}. ${item.name} — ${quantity}${kmText(item.lineTotalKm)}`;
  });

  const totals = [
    `Ukupno proizvodi: ${kmText(itemsTotalKm)}`,
    deliveryAmountKm === null
      ? 'Dostava se računa po težini paketa.'
      : `Dostava: ${kmText(deliveryAmountKm)}`,
    deliveryAmountKm === null ? '' : `UKUPNO SVE: ${kmText(grandTotalKm)}`,
  ].filter(Boolean);

  const body = [
    'Poštovani,',
    '',
    'Artikli:',
    ...rows,
    '',
    ...totals,
    '',
    'Rok isporuke je 2 do 3 radna dana',
    '',
    'Za narudžbu, molimo Vas da nam dostavite sljedeće podatke:',
    '',
    'Ime i prezime',
    'Grad',
    'Adresa',
    'Broj telefona',
    'Rezervni broj telefona ukoliko na prvi ne budete dostupni',
    '',
    'Paket možete otvoriti i provjeriti prije preuzimanja.',
    'Rok za povrat robe je 15 dana, pod uslovom da je proizvod u originalnom pakovanju. Troškove povrata snosi kupac.',
    'Za sva dodatna pitanja, stojimo Vam na raspolaganju.',
  ].join('\n');

  return signature ? `${body}\n\n${signature}` : body;
}
