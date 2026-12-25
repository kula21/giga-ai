import { describe, expect, it } from 'vitest';
import { dimensionsFromSpecs, parseDimensions } from '@/lib/domain/dimensions';

describe('parseDimensions — dimenzije sa giga.ba u cm', () => {
  it('mm sa oznakom redoslijeda (ŠxVxD)', () => {
    const dims = parseDimensions('299 x 195 x 20 mm (ŠxVxD)');
    expect(dims).toEqual({ widthCm: 29.9, heightCm: 19.5, lengthCm: 2 });
  });

  it('mm bez razmaka', () => {
    expect(parseDimensions('120x50x14MM')).toEqual({ lengthCm: 12, widthCm: 5, heightCm: 1.4 });
  });

  it('cm velikim slovima', () => {
    expect(parseDimensions('15x20x16 CM')).toEqual({ lengthCm: 15, widthCm: 20, heightCm: 16 });
  });

  it('dva broja sa riječima (visina/širina)', () => {
    const dims = parseDimensions('140 CM visina x 45 CM širina');
    expect(dims).toEqual({ lengthCm: null, widthCm: 45, heightCm: 140 });
  });

  it('decimalni zarez', () => {
    expect(parseDimensions('120,5 x 40,5 x 50 cm')).toEqual({
      lengthCm: 120.5,
      widthCm: 40.5,
      heightCm: 50,
    });
  });

  it('bez brojeva ili sa jednim brojem — null (ne izmišlja)', () => {
    expect(parseDimensions('nema podataka')).toBeNull();
    expect(parseDimensions('20 cm')).toBeNull();
    expect(parseDimensions('')).toBeNull();
    expect(parseDimensions(null)).toBeNull();
  });
});

describe('dimensionsFromSpecs — pronalazi ključ u specifikacijama', () => {
  it('preferira tačan ključ „Dimenzije"', () => {
    const dims = dimensionsFromSpecs({
      'Dimenzije sklapanja': 'nema',
      Dimenzije: '15x20x16 CM',
    });
    expect(dims).toEqual({ lengthCm: 15, widthCm: 20, heightCm: 16 });
  });

  it('traži i druge ključeve sa „dimenz"', () => {
    const dims = dimensionsFromSpecs({ 'Dimenzije proizvoda': '50 x 40 x 30 cm' });
    expect(dims).toEqual({ lengthCm: 50, widthCm: 40, heightCm: 30 });
  });

  it('bez dimenzija u specifikacijama — null', () => {
    expect(dimensionsFromSpecs({ Brand: 'X', Težina: '5 kg' })).toBeNull();
    expect(dimensionsFromSpecs(null)).toBeNull();
  });
});
