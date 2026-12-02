import type { Pyramid } from '@/lib/perfumes/blend';
export interface JarvisPatch { name?: string; house?: string; profile?: number[]; projection?: number; longevity?: number; pyramid?: Pyramid }
export type JarvisAction = { t: 'mix'; mix: Record<string, number> } | { t: 'clear' } | { t: 'save'; name: string } | { t: 'edit'; id: string; patch: JarvisPatch };
const clamp = (n: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(n))));
const strs = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 8) : []);
/** Alles wat de AI teruggeeft wordt gecontroleerd: alleen bestaande parfums, maximaal 12 sprays, waarden binnen bereik. */
export function sanitizeActions(raw: unknown, ids: ReadonlySet<string>, max = 12): JarvisAction[] {
  if (!Array.isArray(raw)) return [];
  const out: JarvisAction[] = [];
  for (const a of raw.slice(0, 6)) {
    if (!a || typeof a !== 'object') continue;
    const x = a as Record<string, unknown>;
    if (x.t === 'mix' && x.mix && typeof x.mix === 'object') {
      const mix: Record<string, number> = {}; let tot = 0;
      for (const [k, v] of Object.entries(x.mix as object)) { const n = Math.round(Number(v)); if (ids.has(k) && n > 0) { mix[k] = n; tot += n; } }
      if (tot > 0 && tot <= max) out.push({ t: 'mix', mix });
    } else if (x.t === 'clear') out.push({ t: 'clear' });
    else if (x.t === 'save') out.push({ t: 'save', name: String(x.name ?? '').trim().slice(0, 120) });
    else if (x.t === 'edit' && typeof x.id === 'string' && ids.has(x.id) && x.patch && typeof x.patch === 'object') {
      const p = x.patch as Record<string, unknown>, patch: JarvisPatch = {};
      if (typeof p.name === 'string' && p.name.trim()) patch.name = p.name.trim().slice(0, 120);
      if (typeof p.house === 'string' && p.house.trim()) patch.house = p.house.trim().slice(0, 120);
      if (Array.isArray(p.profile) && p.profile.length === 6) patch.profile = p.profile.map((n) => clamp(n, 0, 5));
      if (p.projection != null) patch.projection = clamp(p.projection, 1, 5);
      if (p.longevity != null) patch.longevity = clamp(p.longevity, 1, 5);
      if (p.pyramid && typeof p.pyramid === 'object') { const q = p.pyramid as Record<string, unknown>; patch.pyramid = { top: strs(q.top), heart: strs(q.heart), base: strs(q.base) }; }
      if (Object.keys(patch).length) out.push({ t: 'edit', id: x.id, patch });
    }
  }
  return out;
}
