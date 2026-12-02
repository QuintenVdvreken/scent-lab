import type { MaterialRow } from '@/lib/types/materials';
import type { Tier } from '@/lib/types/formulas';
import type { Mat } from '@/lib/types/materials';
export const IFRA_CATS = ['1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12'];
export const num = (s?: string | null) => { if (s == null || s.trim() === '') return null; const n = Number(s.trim().replace(',', '.')); return Number.isFinite(n) ? n : null; };
export function parseCsv(text: string): Record<string, string>[] {
  const t = text.replace(/^\uFEFF/, ''); const first = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let cur: string[] = [], f = '', q = false;
  const end = () => { cur.push(f); f = ''; if (cur.some((x) => x.trim() !== '')) rows.push(cur); cur = []; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === sep) { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; end(); } else f += c;
  }
  end();
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
/** "4=0.5, 1=0.1" naar { "4": 0.5, "1": 0.1 }. Leeg of ongeldig geeft null (onbekend). */
export function parseIfra(text: string): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const part of text.split(/[,;\n]/)) { const [k, v] = part.split('='); const cat = (k ?? '').trim().toUpperCase(); const n = num(v); if (IFRA_CATS.includes(cat) && n != null && n >= 0) out[cat] = n; }
  return Object.keys(out).length ? out : null;
}
export const ifraToText = (i: Record<string, number> | null) => (i ? Object.entries(i).map(([k, v]) => `${k}=${v}`).join(', ') : '');
/** IFRA-referentietabel in lang formaat: cas, name, amendment, category, limit. Alles per CAS samengevoegd. */
export interface IfraStandardRow { cas: string; name?: string; amendment?: string; limits: Record<string, number> }
export function parseIfraStandardsCsv(text: string): IfraStandardRow[] {
  const out = new Map<string, IfraStandardRow>();
  for (const r of parseCsv(text).slice(0, 20000)) {
    const cas = (r.cas ?? '').trim();
    const cat = (r.category || r.categorie || (r as Record<string, string>).ifra_category || '').trim().toUpperCase();
    const limit = num(r.limit ?? r.limiet ?? r.max_pct ?? r.max);
    if (!cas || !IFRA_CATS.includes(cat) || limit == null || limit < 0) continue;
    const cur = out.get(cas) ?? { cas, limits: {} };
    const name = (r.name || r.naam || '').trim(), amendment = (r.amendment || r.editie || r.editie_jaar || '').trim();
    if (name && !cur.name) cur.name = name;
    if (amendment && !cur.amendment) cur.amendment = amendment;
    cur.limits[cat] = limit;
    out.set(cas, cur);
  }
  return [...out.values()];
}
/** Per regel: naam|CAS|percentage. */
export function parseAllergens(text: string) {
  const out: { name: string; cas: string; pct: number }[] = [];
  for (const line of text.split(/[\n;]/)) { const [name, cas, pct] = line.split('|').map((x) => x.trim()); const n = num(pct); if (name && cas && n != null && n >= 0 && n <= 100) out.push({ name, cas, pct: n }); }
  return out.length ? out : null;
}
export const allergensToText = (a: { name: string; cas: string; pct: number }[] | null) => (a ? a.map((x) => `${x.name}|${x.cas}|${x.pct}`).join('\n') : '');
const POS: Record<string, Tier> = { top: 'top', heart: 'heart', hart: 'heart', base: 'base', basis: 'base' };
const yes = (s?: string) => ['1', 'true', 'ja', 'yes', 'x', 'y'].includes((s ?? '').trim().toLowerCase());
export type MaterialInsert = Omit<MaterialRow, 'id' | 'parent_id'>;
export function materialFromRow(r: Record<string, string>): MaterialInsert | null {
  const name = (r.name || r.naam || '').trim(); if (!name) return null;
  const s = num(r.strength); const ifra: Record<string, number> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith('ifra_')) { const cat = k.slice(5).toUpperCase(); const n = num(v); if (IFRA_CATS.includes(cat) && n != null && n >= 0) ifra[cat] = n; }
  const dil = num(r.dilution_pct);
  return {
    name: name.slice(0, 160), inci: r.inci || null, cas: r.cas || null, supplier_name: r.supplier || r.leverancier || null, dilution_pct: dil && dil > 0 && dil <= 100 ? dil : 100, solvent: r.solvent || null, is_solvent: yes(r.is_solvent),
    price: num(r.price), pack_g: num(r.pack_g), density: num(r.density), odor_desc: r.odor_desc || null, family: r.family || null, note_position: POS[(r.note_position ?? '').toLowerCase()] ?? null,
    tenacity_hours: num(r.tenacity_hours), strength: s != null && s >= 1 && s <= 4 ? Math.round(s) : null, ifra: Object.keys(ifra).length ? ifra : null, allergens: r.allergens ? parseAllergens(r.allergens) : null,
  };
}
export function allergenFromRow(r: Record<string, string>) {
  const inci = (r.inci || r.name || '').trim(), cas = (r.cas || '').trim(); if (!inci || !cas) return null;
  return { inci, cas, threshold_leave_on: num(r.leave_on) ?? 0.001, threshold_rinse_off: num(r.rinse_off) ?? 0.01 };
}
/** Klassieke lijst van 26 geurallergenen. Controleer tegen de officiele bijlage; de uitbreiding van Verordening (EU) 2023/1545 laad je via CSV. */
export const STARTER_ALLERGENS: [string, string][] = [
  ['Amyl cinnamal', '122-40-7'], ['Amylcinnamyl alcohol', '101-85-9'], ['Anise alcohol', '105-13-5'], ['Benzyl alcohol', '100-51-6'], ['Benzyl benzoate', '120-51-4'], ['Benzyl cinnamate', '103-41-3'],
  ['Benzyl salicylate', '118-58-1'], ['Butylphenyl methylpropional', '80-54-6'], ['Cinnamal', '104-55-2'], ['Cinnamyl alcohol', '104-54-1'], ['Citral', '5392-40-5'], ['Citronellol', '106-22-9'],
  ['Coumarin', '91-64-5'], ['Eugenol', '97-53-0'], ['Evernia furfuracea extract', '90028-67-4'], ['Evernia prunastri extract', '90028-68-5'], ['Farnesol', '4602-84-0'], ['Geraniol', '106-24-1'],
  ['Hexyl cinnamal', '101-86-0'], ['Hydroxycitronellal', '107-75-5'], ['Hydroxyisohexyl 3-cyclohexene carboxaldehyde', '31906-04-4'], ['Isoeugenol', '97-54-1'], ['Limonene', '138-86-3'],
  ['Linalool', '78-70-6'], ['Methyl 2-octynoate', '111-12-6'], ['Alpha-isomethyl ionone', '127-51-5'],
];
