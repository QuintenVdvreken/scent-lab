import { expect, test } from 'vitest';
import { SCENT_GROUPS, byPhoto, knownScents, motifNames, picksFor, readMotifs, type OwnScent } from '@/lib/materials/gallery';
import { MOTIFS } from '@/lib/materials/photos';

const own = (id: string, name: string, over: Partial<OwnScent> = {}): OwnScent => ({ id, name, ...over });

test('every photo sits in exactly one group', () => {
  expect(SCENT_GROUPS.flatMap((group) => group.motifs).sort()).toEqual(Object.keys(MOTIFS).sort());
});

test('known scents come from the starter set, in the app language; otherwise the photo itself', () => {
  expect(knownScents('orange', false).map((s) => s.name)).toContain('Limonene');
  expect(knownScents('orange', true).map((s) => s.name)).toContain('Limoneen');
  expect(knownScents('rosemary', false)).toEqual([{ name: 'Rosemary', position: 'top', family: 'groen' }]);
});

test('every known scent has a layer', () => {
  for (const { motifs } of SCENT_GROUPS) for (const motif of motifs) for (const scent of knownScents(motif, false)) expect(scent.position, scent.name).toMatch(/^(top|heart|base)$/);
});

test('a dilution without words of its own borrows the photo of its parent', () => {
  const rows = [own('p', 'Stock A', { odor_desc: 'rose' }), own('d', 'Stock A 10%', { parent_id: 'p' }), own('x', 'Unknown')];
  const map = byPhoto(rows, new Map(rows.map((r) => [r.id, r])));
  expect([...map.keys()]).toEqual(['rose']);
  expect(map.get('rose')!.map((r) => r.id)).toEqual(['p', 'd']);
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
    { name: 'Rosemary', position: 'top', family: 'groen' },
  ]);
  expect(picksFor(['rose'], [rows[5], rows[0]], false)[0].name).toBe('Citronellol');
});

test('the same scent never lands in the pyramid twice', () => {
  const twice = [own('a', 'Mix', { odor_desc: 'rose' }), own('b', 'mix', { odor_desc: 'vanilla' })];
  expect(picksFor(['rose', 'vanilla'], twice, false)).toHaveLength(1);
});

test('reads only known keys, once each, and names an idea after them', () => {
  expect(readMotifs('rose,rose,nope,,sea')).toEqual(['rose', 'sea']);
  expect(readMotifs(null)).toEqual([]);
  expect(motifNames(['rose', 'sea', 'hay', 'mint'], false)).toBe('Rose, the sea, hay');
  expect(motifNames(['rose'], true)).toBe('Roos');
});
