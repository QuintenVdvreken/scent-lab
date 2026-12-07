import { type FormulaLine, totals } from '@/lib/formulas/calc';
import type { IfraStatus } from '@/lib/ifra/check';

/** Per constituent-CAS: het standaardlabel en de limieten per categorie. */
export interface ConstituentLimit { label: string; limits: Record<string, number> }
export interface ConstituentLine extends FormulaLine { name: string; composition: { cas: string; pct: number; name?: string }[] | null }
export interface ConstituentRow { cas: string; label: string; pct: number; limitPct: number; status: IfraStatus; from: { name: string; pct: number }[] }

const ORDER: Record<IfraStatus, number> = { ok: 0, none: 0, warn: 1, unknown: 2, over: 3 };
const statusOf = (pct: number, limit: number): IfraStatus => (pct > limit ? 'over' : pct >= limit * 0.9 && limit > 0 ? 'warn' : 'ok');

/**
 * Combineert expliciete SDS/allergenen van een grondstof met indicatieve IFRA 51 Annex-bestanddelen.
 * Expliciete waarden winnen altijd per CAS-nummer zodat er nooit dubbel geteld wordt.
 */
export function mergeComposition(
  explicit: { cas: string; pct: number; name?: string }[] | null | undefined,
  annex: { cas: string; pct: number; name?: string }[] | null | undefined,
): { cas: string; pct: number; name?: string }[] | null {
  if (!explicit?.length && !annex?.length) return null;
  const byCas = new Map<string, { cas: string; pct: number; name?: string }>();
  for (const item of explicit ?? []) {
    const cas = item.cas?.trim();
    if (!cas || !(item.pct > 0)) continue;
    byCas.set(cas, { cas, pct: item.pct, name: item.name });
  }
  for (const item of annex ?? []) {
    const cas = item.cas?.trim();
    if (!cas || !(item.pct > 0) || byCas.has(cas)) continue;
    byCas.set(cas, { cas, pct: item.pct, name: item.name });
  }
  return byCas.size ? [...byCas.values()] : null;
}

/**
 * Telt de gereguleerde bestanddelen van alle grondstoffen bij elkaar op en vergelijkt
 * ze met de IFRA-limiet van de gekozen categorie. Dit is wat IFRA bedoelt met
 * "contributions from other sources": een olie kan zelf geen standaard hebben, maar
 * wel een beperkt bestanddeel bevatten.
 */
export function cumulativeIfra(lines: ConstituentLine[], byCas: Record<string, ConstituentLimit>, category: string) {
  const t = totals(lines);
  const sums = new Map<string, { pct: number; from: { name: string; pct: number }[] }>();
  for (const l of lines) {
    if (l.isSolvent || !l.composition?.length || !t.totalGrams) continue;
    const pure = t.perLine.find((p) => p.id === l.id)?.pureGrams ?? 0;
    if (!pure) continue;
    for (const c of l.composition) {
      const pct = (pure * c.pct) / 100 / t.totalGrams * 100;
      if (pct <= 0) continue;
      const cur = sums.get(c.cas) ?? { pct: 0, from: [] };
      cur.pct += pct;
      cur.from.push({ name: l.name, pct });
      sums.set(c.cas, cur);
    }
  }
  const rows: ConstituentRow[] = [];
  let unchecked = 0;
  for (const [cas, s] of sums) {
    const ref = byCas[cas];
    const limit = ref?.limits[category];
    if (!ref || limit == null) { unchecked++; continue; }
    rows.push({ cas, label: ref.label, pct: s.pct, limitPct: limit, status: statusOf(s.pct, limit), from: s.from.sort((a, b) => b.pct - a.pct) });
  }
  rows.sort((a, b) => b.pct / (b.limitPct || 1) - a.pct / (a.limitPct || 1));
  /* Groepsstandaarden: meerdere CAS met hetzelfde label tellen bij elkaar op. */
  const groups = new Map<string, { pct: number; limitPct: number; cas: string[] }>();
  for (const r of rows) {
    const g = groups.get(r.label) ?? { pct: 0, limitPct: r.limitPct, cas: [] };
    g.pct += r.pct;
    g.cas.push(r.cas);
    groups.set(r.label, g);
  }
  const grouped = [...groups.entries()]
    .filter(([, g]) => g.cas.length > 1)
    .map(([label, g]) => ({ label, pct: g.pct, limitPct: g.limitPct, status: statusOf(g.pct, g.limitPct), cas: g.cas }))
    .sort((a, b) => b.pct / (b.limitPct || 1) - a.pct / (a.limitPct || 1));
  const worst = [...rows.map((r) => r.status), ...grouped.map((g) => g.status)].reduce<IfraStatus>((w, s) => (ORDER[s] > ORDER[w] ? s : w), 'ok');
  return { rows, groups: grouped, unchecked, worst };
}
