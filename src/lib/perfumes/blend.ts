export const AXES = ['fris', 'fruitig', 'zoet', 'houtig', 'kruidig', 'muskus'] as const;
export type Pyramid = { top: string[]; heart: string[]; base: string[] };
export interface Perfume { id: string; name: string; house: string; color: string; profile: number[]; projection: number; longevity: number; pyramid?: Pyramid | null }
export interface MixLine { perfume: Perfume; sprays: number }
export interface NoteWeight { note: string; weight: number; perfumeIds: string[] }
export interface Blend {
  total: number; profile: number[]; projection: number; longevity: number;
  lines: { perfume: Perfume; sprays: number; share: number; dominance: number }[];
  topAxes: [number, number]; notes: Record<keyof Pyramid, NoteWeight[]>;
}
/** Combineer parfums naar een mix. Gewogen op sprays. Dominantie weegt ook de projectie mee. */
export function blendMix(input: MixLine[]): Blend | null {
  const lines = input.filter((l) => l.sprays > 0);
  const total = lines.reduce((a, l) => a + l.sprays, 0);
  if (!total) return null;
  const profile = AXES.map((_, k) => lines.reduce((a, l) => a + l.sprays * (l.perfume.profile[k] ?? 0), 0) / total);
  const weight = lines.reduce((a, l) => a + l.sprays * l.perfume.projection, 0);
  const out = lines.map((l) => ({ ...l, share: l.sprays / total, dominance: (l.sprays * l.perfume.projection) / weight }));
  const ranked = profile.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]);
  const notes = { top: [], heart: [], base: [] } as Blend['notes'];
  for (const tier of ['top', 'heart', 'base'] as const) {
    const map = new Map<string, NoteWeight>();
    for (const l of out) for (const n of l.perfume.pyramid?.[tier] ?? []) {
      const key = n.toLowerCase();
      const cur = map.get(key) ?? { note: n, weight: 0, perfumeIds: [] };
      cur.weight += l.dominance; cur.perfumeIds.push(l.perfume.id); map.set(key, cur);
    }
    notes[tier] = [...map.values()].sort((a, b) => b.weight - a.weight);
  }
  return {
    total, profile, projection: weight / total, longevity: lines.reduce((a, l) => a + l.sprays * l.perfume.longevity, 0) / total,
    lines: out, topAxes: [ranked[0][1], ranked[1][1]], notes,
  };
}
