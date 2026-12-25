import { describe, expect, it } from 'vitest';
import { buildArticleMessage, buildQuoteMessage, buildSelectionMessage } from '@/lib/domain/articleMessage';

const signature = 'Srdačno,\nAfan\nGIGA d.o.o.\nTel: 033/870-666\nE-mail: prodaja@giga.ba';

const base = {
  name: 'STRAVELLE FITNESS TRAKA ZA HODANJE I TRČANJE CRNA',
  priceKm: 300,
  deliveryAmountKm: 15,
  status: 'in_stock' as const,
  signature,
};

describe('buildArticleMessage — tekst za kupca (WhatsApp)', () => {
  it('gradi tekst po uzoru na primjer: pozdrav, artikal, cijena, dostava, podaci, potpis', () => {
    const text = buildArticleMessage(base);
    expect(text.startsWith('Poštovani,')).toBe(true);
    expect(text).toContain(
      'Artikal STRAVELLE FITNESS TRAKA ZA HODANJE I TRČANJE CRNA je dostupan na stanju po cijeni od 300 KM.',
    );
    expect(text).toContain('Rok isporuke je 2 do 3 radna dana');
    expect(text).toContain('Za narudžbu, molimo Vas da nam dostavite sljedeće podatke:');
    expect(text).toContain('Ime i prezime');
    expect(text).toContain('Grad');
    expect(text).toContain('Adresa');
    expect(text).toContain('Broj telefona');
    expect(text).toContain('Rezervni broj telefona ukoliko na prvi ne budete dostupni');
    expect(text).toContain('Dostava je 15 KM za cijelu BiH.');
    expect(text).toContain('Paket možete otvoriti i provjeriti prije preuzimanja.');
    expect(text).toContain('Rok za povrat robe je 15 dana');
    expect(text).toContain('Troškove povrata snosi kupac.');
    expect(text).toContain('stojimo Vam na raspolaganju.');
    // Završava potpisom iz Postavki (R37).
    expect(text.endsWith(signature)).toBe(true);
  });

  it('cijeli iznosi bez decimala, sa centima decimalnim zarezom (R49)', () => {
    expect(buildArticleMessage({ ...base, priceKm: 69.5 })).toContain('po cijeni od 69,50 KM.');
    expect(buildArticleMessage({ ...base, priceKm: 1234.56 })).toContain('po cijeni od 1.234,56 KM.');
  });

  it('nema decimala kod cijelih iznosa', () => {
    expect(buildArticleMessage(base)).toContain('od 300 KM.');
    expect(buildArticleMessage(base)).toContain('Dostava je 15 KM');
  });

  it('nedostupan artikal — ne kaže da je dostupan', () => {
    const text = buildArticleMessage({ ...base, status: 'out_of_stock' });
    expect(text).toContain('trenutno nije dostupan na stanju');
    expect(text).toContain('Cijena: 300 KM.');
  });

  it('nepotvrđeno stanje — traži provjeru, ne izmišlja', () => {
    const text = buildArticleMessage({ ...base, status: 'unknown' });
    expect(text).toContain('dostupnost treba potvrditi');
  });

  it('bez dostave — ne izmišlja iznos', () => {
    const text = buildArticleMessage({ ...base, deliveryAmountKm: null });
    expect(text).toContain('Dostava se računa po težini paketa.');
    expect(text).not.toContain('Dostava je ________ KM');
  });

  it('kupac nikad ne vidi težinu (R35) i nema „BAM“ (R49)', () => {
    const text = buildArticleMessage(base);
    expect(text).not.toMatch(/\bkg\b/i);
    expect(text).not.toMatch(/\btežina\b/i);
    expect(text).not.toContain('BAM');
  });

  it('bez potpisa — tekst završava uvjetima, bez praznog repa', () => {
    const text = buildArticleMessage({ ...base, signature: '' });
    expect(text.endsWith('stojimo Vam na raspolaganju.')).toBe(true);
    expect(text).not.toContain(signature);
  });
});

describe('buildQuoteMessage — tekst za više artikala iz obračuna', () => {
  const items = [
    { name: 'PULSAR ORMARICI KOMODA POLICE 127 X 40 BEŽ', quantity: 1, unitPriceKm: 69, lineTotalKm: 69 },
    { name: 'ZEN NOĆNI ORMARIĆ 32x48 CM', quantity: 2, unitPriceKm: 32, lineTotalKm: 64 },
  ];

  const quote = {
    items,
    deliveryAmountKm: 12,
    itemsTotalKm: 133,
    grandTotalKm: 145,
    signature,
  };

  it('navodi svaki artikal sa njegovom cijenom', () => {
    const text = buildQuoteMessage(quote);
    expect(text).toContain('1. PULSAR ORMARICI KOMODA POLICE 127 X 40 BEŽ — 69 KM');
    expect(text).toContain('2. ZEN NOĆNI ORMARIĆ 32x48 CM — 2 kom × 32 KM = 64 KM');
  });

  it('navodi ukupno proizvode, dostavu i ukupno sve', () => {
    const text = buildQuoteMessage(quote);
    expect(text).toContain('Ukupno proizvodi: 133 KM');
    expect(text).toContain('Dostava: 12 KM');
    expect(text).toContain('UKUPNO SVE: 145 KM');
  });

  it('pozdrav, rok, podaci, uvjeti i potpis', () => {
    const text = buildQuoteMessage(quote);
    expect(text.startsWith('Poštovani,')).toBe(true);
    expect(text).toContain('Rok isporuke je 2 do 3 radna dana');
    expect(text).toContain('Ime i prezime');
    expect(text).toContain('Rok za povrat robe je 15 dana');
    expect(text.endsWith(signature)).toBe(true);
  });

  it('bez dostave ne izmišlja iznos ni UKUPNO SVE', () => {
    const text = buildQuoteMessage({ ...quote, deliveryAmountKm: null });
    expect(text).toContain('Dostava se računa po težini paketa.');
    expect(text).not.toContain('UKUPNO SVE');
  });

  it('kupac nikad ne vidi težinu (R35) ni „BAM" (R49)', () => {
    const text = buildQuoteMessage(quote);
    expect(text).not.toMatch(/\bkg\b/i);
    expect(text).not.toMatch(/\btežina\b/i);
    expect(text).not.toContain('BAM');
  });
});

describe('buildSelectionMessage — ponuda izbora (opcije za kupca)', () => {
  const sel = {
    items: [
      { name: 'PULSAR ORMARICI KOMODA POLICE 127 X 40 BEŽ', priceKm: 69, deliveryAmountKm: 12, totalKm: 81 },
      { name: 'NOVOGODIŠNJA BOŽIĆNA PRAZNIČNA JELKA PLASTIČNA 2.1 M', priceKm: 40, deliveryAmountKm: 10, totalKm: 50 },
    ],
    signature,
  };

  it('svaki artikal ima svoju cijenu i svoju dostavu pojedinačno', () => {
    const text = buildSelectionMessage(sel);
    expect(text).toContain('1. PULSAR ORMARICI KOMODA POLICE 127 X 40 BEŽ — 69 KM + dostava 12 KM = 81 KM');
    expect(text).toContain('2. NOVOGODIŠNJA BOŽIĆNA PRAZNIČNA JELKA PLASTIČNA 2.1 M — 40 KM + dostava 10 KM = 50 KM');
  });

  it('objašnjava da je ponuda pojedinačna, nema zajedničkog ukupnog iznosa', () => {
    const text = buildSelectionMessage(sel);
    expect(text).toContain('Artikli koje možete izabrati:');
    expect(text).toContain('Cijene važe za jedan komad, a dostava je navedena za svaki artikal pojedinačno.');
    // Nema ukupnog iznosa kao u obračunu — kupac bira jedan artikal.
    expect(text).not.toContain('Ukupno proizvodi');
    expect(text).not.toContain('UKUPNO SVE');
  });

  it('bez dostave za artikal — ne izmišlja iznos', () => {
    const text = buildSelectionMessage({
      items: [{ name: 'Test artikal', priceKm: 69, deliveryAmountKm: null, totalKm: null }],
      signature,
    });
    expect(text).toContain('1. Test artikal — 69 KM');
    // Nema izmišljenog iznosa dostave za taj artikal.
    expect(text).not.toMatch(/1. Test artikal — 69 KM + dostava/);
  });

  it('kupac ne vidi težinu (R35), nema „BAM“ (R49), završava potpisom (R37)', () => {
    const text = buildSelectionMessage(sel);
    expect(text).not.toMatch(/\bkg\b/i);
    expect(text).not.toContain('BAM');
    expect(text.endsWith(signature)).toBe(true);
  });
});
