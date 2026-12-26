import { expect, test } from 'vitest';
import { SCENT_GROUPS, byPhoto, motifNames, readMotifs, type OwnScent } from '@/lib/materials/gallery';
import { MOTIFS } from '@/lib/materials/photos';

const own = (id: string, name: string, over: Partial<OwnScent> = {}): OwnScent => ({ id, name, ...over });

test('every photo sits in exactly one group', () => {
  expect(SCENT_GROUPS.flatMap((group) => group.motifs).sort()).toEqual(Object.keys(MOTIFS).sort());
});

test('a dilution without words of its own borrows the photo of its parent', () => {
  const rows = [own('p', 'Stock A', { odor_desc: 'rose' }), own('d', 'Stock A 10%', { parent_id: 'p' }), own('x', 'Unknown')];
  const map = byPhoto(rows, new Map(rows.map((r) => [r.id, r])));
  expect([...map.keys()]).toEqual(['rose']);
  expect(map.get('rose')!.map((r) => r.id)).toEqual(['p', 'd']);
});

test('reads only known keys, once each, and names an idea after them', () => {
  expect(readMotifs('rose,rose,nope,,sea')).toEqual(['rose', 'sea']);
  expect(readMotifs(null)).toEqual([]);
  expect(motifNames(['rose', 'sea', 'hay', 'mint'], false)).toBe('Rose, the sea, hay');
  expect(motifNames(['rose'], true)).toBe('Roos');
});
