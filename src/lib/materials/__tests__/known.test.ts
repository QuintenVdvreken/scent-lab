import { describe, expect, test } from 'vitest';
import { SCENT_GROUPS, byPhoto, type OwnScent } from '@/lib/materials/gallery';
import { galleryRows, knownScents, picksFor, type GalleryQuery } from '@/lib/materials/known';

const own = (id: string, name: string, over: Partial<OwnScent> = {}): OwnScent => ({ id, name, ...over });

test('known scents come from the catalogue, in the app language; otherwise the photo itself', () => {
  expect(knownScents('orange', false).map((s) => s.name)).toContain('Limonene');
  expect(knownScents('orange', true).map((s) => s.name)).toContain('Limoneen');
  expect(knownScents('mint', false)).toContainEqual({ name: 'Menthol', position: 'top', family: 'aromatisch', cas: '89-78-1' });
  expect(knownScents('cherry', false)).toEqual([{ name: 'Cherry', position: 'heart', family: 'fruitig' }]);
});

test('every known scent has a layer', () => {
  for (const { motifs } of SCENT_GROUPS) for (const motif of motifs) for (const scent of knownScents(motif, false)) expect(scent.position, scent.name).toMatch(/^(top|heart|base)$/);
});

test('picks prefer your own material: named after the photo, then undiluted, then by name', () => {
  const rows = [
    own('1', 'Citronellol', { cas: '106-22-9', note_position: 'heart', family: 'bloemig' }),
    own('2', 'Rose absolute 10%', { dilution_pct: 10 }),
    own('3', 'Rose absolute', { dilution_pct: 100, note_position: 'base', family: 'bloemig' }),
    own('4', 'Lemon oil', { note_position: 'odd' }),
    own('5', 'Citral', { cas: '5392-40-5' }),
    own('6', 'Geraniol', { cas: '106-24-1' }),
  ];
  expect(picksFor(['rose', 'lemon', 'rosemary'], rows, false)).toEqual([
    { name: 'Rose absolute', position: 'base', family: 'bloemig' },
    { name: 'Lemon oil', position: 'top', family: 'citrus' },
    { name: 'Rosemary oil', position: 'top', family: 'aromatisch' },
  ]);
  expect(picksFor(['rose'], [rows[5], rows[0]], false)[0].name).toBe('Citronellol');
});

test('the same scent never lands in the pyramid twice', () => {
  const twice = [own('a', 'Mix', { odor_desc: 'rose' }), own('b', 'mix', { odor_desc: 'vanilla' })];
  expect(picksFor(['rose', 'vanilla'], twice, false)).toHaveLength(1);
});

describe('what the photo overview shows', () => {
  const rows = [own('r', 'Citronellol', { cas: '106-22-9' }), own('l', 'Limonene', { cas: '138-86-3' })];
  const map = (list: OwnScent[]) => byPhoto(list, new Map(rows.map((row) => [row.id, row])));
  const query = (over: Partial<GalleryQuery<OwnScent>> = {}): GalleryQuery<OwnScent> => ({ term: '', pos: '', fam: '', ownOnly: false, owned: map(rows), matched: map(rows), unsearched: map(rows), ...over });

  test('searching a group, a photo or a known scent finds it, also when it is not yours', () => {
    const search = (term: string) => query({ term, matched: map([]) });
    expect(galleryRows('rose', search('flowers'))).toHaveLength(1);
    expect(galleryRows('jasmine', search('bloemen'))).toEqual([]);
    expect(galleryRows('orange', search('flowers'))).toBeNull();
    expect(galleryRows('mint', search('munt'))).toEqual([]);
    expect(galleryRows('mint', search('menthol'))).toEqual([]);
    expect(galleryRows('mint', search('rose'))).toBeNull();
  });

  test('layer and family also apply to what is not yours; a filter on your own things hides it', () => {
    expect(galleryRows('vanilla', query({ pos: 'base' }))).toEqual([]);
    expect(galleryRows('vanilla', query({ pos: 'top' }))).toBeNull();
    expect(galleryRows('mint', query({ fam: 'aromatisch' }))).toEqual([]);
    expect(galleryRows('mint', query({ fam: 'zoet' }))).toBeNull();
    expect(galleryRows('mint', query({ ownOnly: true }))).toBeNull();
    /* Wel van jou, maar weggefilterd: niet als "nog niet in huis" terugkomen. */
    expect(galleryRows('rose', query({ matched: map([]), unsearched: map([]) }))).toBeNull();
  });
});
