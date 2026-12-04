import { STARTER_ALLERGENS } from '@/lib/materials/catalog';
import {
  IFRA_CATS,
  numFlex,
  parseFlexibleTable,
  parseAllergensFlexible,
  parseMaterialEntries,
  suggestColumnMapping,
  buildMaterialEntryFromCells,
  type CsvDelimiter,
  type CsvTargetField,
  type MaterialInsert,
  type ParsedCsvTable,
  type ParsedMaterialEntry,
} from '@/lib/materials/csv';

export {
  IFRA_CATS,
  STARTER_ALLERGENS,
  parseFlexibleTable,
  parseMaterialEntries,
  suggestColumnMapping,
  buildMaterialEntryFromCells,
  type CsvDelimiter,
  type CsvTargetField,
  type MaterialInsert,
  type ParsedCsvTable,
  type ParsedMaterialEntry,
};

export const num = (s?: string | null) => numFlex(s);

export function parseCsv(text: string): Record<string, string>[] {
  return parseFlexibleTable(text).records;
}

/** "4=0.5, 1=0.1" naar { "4": 0.5, "1": 0.1 }. Leeg of ongeldig geeft null (onbekend). */
export function parseIfra(text: string): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const part of text.split(/[,;\n]/)) {
    const [k, v] = part.split('=');
    const cat = (k ?? '').trim().toUpperCase();
    const n = num(v);
    if (IFRA_CATS.includes(cat) && n != null && n >= 0) out[cat] = n;
  }
  return Object.keys(out).length ? out : null;
}

export const ifraToText = (i: Record<string, number> | null) =>
  i ? Object.entries(i).map(([k, v]) => `${k}=${v}`).join(', ') : '';

/** IFRA-referentietabel in lang formaat: cas, name, amendment, category, limit. Alles per CAS samengevoegd. */
export interface IfraStandardRow {
  cas: string;
  name?: string;
  amendment?: string;
  limits: Record<string, number>;
}

export function parseIfraStandardsCsv(text: string): IfraStandardRow[] {
  const out = new Map<string, IfraStandardRow>();
  for (const r of parseCsv(text).slice(0, 20000)) {
    const cas = (r.cas ?? '').trim();
    const cat = (r.category || r.categorie || (r as Record<string, string>).ifra_category || '').trim().toUpperCase();
    const limit = num(r.limit ?? r.limiet ?? r.max_pct ?? r.max);
    if (!cas || !IFRA_CATS.includes(cat) || limit == null || limit < 0) continue;
    const cur = out.get(cas) ?? { cas, limits: {} };
    const name = (r.name || r.naam || '').trim();
    const amendment = (r.amendment || r.editie || r.editie_jaar || '').trim();
    if (name && !cur.name) cur.name = name;
    if (amendment && !cur.amendment) cur.amendment = amendment;
    cur.limits[cat] = limit;
    out.set(cas, cur);
  }
  return [...out.values()];
}

/** Per regel: naam|CAS|percentage of vrije vorm. */
export function parseAllergens(text: string) {
  return parseAllergensFlexible(text);
}

export const allergensToText = (a: { name: string; cas: string; pct: number }[] | null) =>
  a ? a.map((x) => `${x.name}|${x.cas}|${x.pct}`).join('\n') : '';

export function materialFromRow(r: Record<string, string>): MaterialInsert | null {
  const keys = Object.keys(r);
  if (!keys.length) return null;
  const mapping = suggestColumnMapping(keys, [keys.map((k) => r[k] ?? '')]);
  const entry = buildMaterialEntryFromCells(keys.map((k) => r[k] ?? ''), keys, mapping);
  return entry?.material ?? null;
}

export function allergenFromRow(r: Record<string, string>) {
  const inci = (r.inci || r.name || r.naam || '').trim();
  const cas = (r.cas || '').trim();
  if (!inci || !cas) return null;
  return {
    inci,
    cas,
    threshold_leave_on: num(r.leave_on ?? r.threshold_leave_on) ?? 0.001,
    threshold_rinse_off: num(r.rinse_off ?? r.threshold_rinse_off) ?? 0.01,
  };
}
