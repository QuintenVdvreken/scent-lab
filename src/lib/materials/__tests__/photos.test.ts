import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import credits from '@/lib/materials/photoCredits.json';
import { FULL_CATALOG } from '@/lib/materials/catalog';
import { MOTIFS, photoCredit, photoLabel, photoSrc, scentPhoto, type MotifKey } from '@/lib/materials/photos';
import { STARTER } from '@/lib/materials/starter';

const KEYS = Object.keys(MOTIFS) as MotifKey[];
const DIR = path.join(process.cwd(), 'public');

describe('photo files', () => {
  test('every image has both sizes, small enough for a list, and a credited free licence', () => {
    for (const key of KEYS) {
      for (const size of ['full', 'thumb'] as const) {
        const file = path.join(DIR, photoSrc(key, size));
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size, file).toBeLessThan(size === 'thumb' ? 8_000 : 120_000);
      }
      const credit = photoCredit(key);
      expect(credit.author, key).toBeTruthy();
      expect(credit.license, key).toMatch(/^(CC0|Public domain|CC BY)/);
      expect(credit.licenseUrl, key).toMatch(/^https:\/\//);
      expect(credit.source, key).toMatch(/^https:\/\//);
    }
  });

  test('there are no leftover files or credits', () => {
    expect(Object.keys(credits).sort()).toEqual([...KEYS].sort());
    expect(readdirSync(path.join(DIR, 'assets/scents')).sort()).toEqual(KEYS.flatMap((key) => [`${key}.webp`, `${key}-s.webp`]).sort());
  });
});

describe('scentPhoto', () => {
  test('every scented starter and catalogue material has a photo, solvents have none', () => {
    for (const s of STARTER) expect(Boolean(scentPhoto({ name: s.name, cas: s.cas, is_solvent: s.solvent })), s.name).toBe(!s.solvent);
    for (const c of FULL_CATALOG) expect(Boolean(scentPhoto({ name: c.name, cas: c.cas, is_solvent: c.solvent })), c.name).toBe(!c.solvent);
  });

  test('CAS wins over the name', () => {
    expect(scentPhoto({ name: 'Cinnamyl alcohol', cas: ' 104-54-1 ', odor_desc: 'balsamic' })).toBe('hyacinth');
  });

  test.each<[string, MotifKey]>([
    ['Cederhout Virginia', 'cedar'],
    ['Citroen CP', 'lemon'],
    ['Lavendel Bulgarije', 'lavender'],
    ['Sinaasappel (zoet) CP', 'orange'],
    ['Patchouli Indonesië', 'patchouli'],
    ['Bergamot FCR', 'bergamot'],
    ['Geranium Egypte', 'geranium'],
    ['Kruidnagel nagel', 'clove'],
    ['Ylang ylang compleet', 'ylang'],
    ['Benzoë Siam', 'resin'],
    ['Eikenmos absolue', 'oakmoss'],
    ['Labdanum absolue', 'labdanum'],
    ['Coumarine', 'hay'],
    ['Benzylsalicylaat', 'blossom'],
    ['Isoraldeine 95 (Givaudan)', 'violet'],
    ['Methyljonon', 'violet'],
    ['Iso E Super (IFF)', 'cedar'],
    ['Aldehyde C12 Lauryl', 'soap'],
    ['Hedione (Firmenich)', 'jasmine'],
    ['Ethyleenbrassylaat', 'linen'],
    ['Calone 1951 (Firmenich)', 'sea'],
    ['Helional (IFF)', 'watermelon'],
    ['Aurantiol', 'orangeblossom'],
    ['Orange blossom absolute', 'orangeblossom'],
    ['Isoeugenol 10%', 'carnation'],
    ['Phenylethyl alcohol', 'rose'],
    ['Ethyl maltol', 'candyfloss'],
    ['Rosemary oil', 'rosemary'],
    ['Lily of the valley base', 'lilyvalley'],
    ['Pink pepper CO2', 'pinkpepper'],
    ['Cocoa absolute', 'cocoa'],
  ])('%s without a CAS number shows %s', (name, key) => {
    expect(scentPhoto({ name })).toBe(key);
  });

  test('an unknown name uses the first thing its description mentions', () => {
    expect(scentPhoto({ name: 'Dorinia SA E', odor_desc: 'warm, roos met hout en vanille' })).toBe('rose');
    expect(scentPhoto({ name: 'Base 12', odor_desc: 'vanilla, then rose' })).toBe('vanilla');
  });

  test('a dilution borrows the photo of its pure material', () => {
    const pure = { name: 'Hedione', cas: '24851-98-7' };
    expect(scentPhoto({ name: 'My 10% mix', cas: null, odor_desc: null }, pure)).toBe('jasmine');
    expect(scentPhoto({ name: 'My 10% mix' }, null)).toBeNull();
  });

  test('never guesses: nothing recognisable means no photo', () => {
    expect(scentPhoto({ name: 'Xylo 3000', odor_desc: 'nice' })).toBeNull();
    expect(scentPhoto({ name: 'Rose water', is_solvent: true })).toBeNull();
  });
});

test('labels follow the language', () => {
  expect(photoLabel('hay', false)).toBe('hay');
  expect(photoLabel('hay', true)).toBe('hooi');
});
