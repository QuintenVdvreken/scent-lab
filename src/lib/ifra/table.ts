import { strFromU8, unzipSync } from 'fflate';
import { IFRA_CATS, type IfraStandardRow } from '@/lib/materials';

/**
 * Leest de officiële "IFRA Standards Overview" (xlsx) van ifrafragrance.org.
 * Per standaard staan de limieten in 18 categoriekolommen; een lege cel betekent
 * bij een prohibitie "verboden" en bij een restrictie "geen limiet in deze categorie"
 * (in de praktijk vult IFRA restricties altijd volledig in).
 */
export const IFRA_OVERVIEW_URL = 'https://d3t14p1xronwr0.cloudfront.net/docs/Standards-Documentation/ifra-51st-amendment-ifra-standards-overview.xlsx';

export interface IfraStandard {
  key: string;
  name: string;
  amendment: string;
  type: string;
  cas: string[];
  synonyms: string[];
  limits: Record<string, number>;
  /** Categorieën waarvan de limiet alleen in de notabox staat; die vullen we niet automatisch in. */
  unsure: string[];
}

const CAS_RE = /^\d{2,7}-\d{2}-\d$/;
const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');

/** Leest de gedeelde strings uit sharedStrings.xml. */
function sharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
  );
}

/** Zet een werkblad om naar rijen met kolomletter → waarde. */
function sheetRows(xml: string, shared: string[]): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: Record<string, string> = {};
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = c[1];
      const attrs = c[2]; // the attribute group always matches, possibly empty
      const body = c[3] ?? '';
      const isShared = /t="s"/.test(attrs);
      const inline = /t="inlineStr"/.test(attrs);
      if (inline) {
        cells[col] = decode([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''));
        continue;
      }
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      if (v == null) continue;
      cells[col] = isShared ? (shared[Number(v)] ?? '') : decode(v);
    }
    out.push(cells);
  }
  return out;
}

/** "0,10" → 0.1, "0.0015 (5-MOP)" → 0.0015, "No Restriction" → 100, "See Notebox" → onbekend. */
export function parseLimit(raw: string): { value?: number; unsure?: boolean } {
  const t = raw.trim();
  if (!t) return {};
  const low = t.toLowerCase();
  if (low.startsWith('no restriction')) return { value: 100 };
  if (low.includes('notebox') || low.includes('note box')) return { unsure: true };
  const m = t.replace(/,(?=\d)/g, '.').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) return {};
  const n = Number(m[0]);
  return Number.isFinite(n) && n >= 0 ? { value: n } : {};
}

/** Kolomkoppen → categorienummers, zodat een nieuwe editie met andere kolomvolgorde blijft werken. */
function categoryCols(header: Record<string, string>): { cat: string; col: string }[] {
  const out: { cat: string; col: string }[] = [];
  for (const [col, text] of Object.entries(header)) {
    const m = text.match(/^category\s+([0-9]{1,2}[a-d]?)\s*\(%\)$/i);
    if (!m) continue;
    const cat = m[1].toUpperCase();
    if (IFRA_CATS.includes(cat)) out.push({ cat, col });
  }
  return out;
}

function findCol(header: Record<string, string>, re: RegExp): string | undefined {
  return Object.entries(header).find(([, text]) => re.test(text.trim()))?.[0];
}

export function parseIfraOverview(bytes: Uint8Array): IfraStandard[] {
  const files = unzipSync(bytes);
  const sheetName = Object.keys(files).find((n) => /^xl\/worksheets\/sheet1\.xml$/.test(n))
    ?? Object.keys(files).find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  if (!sheetName) throw new Error('geen werkblad');
  const shared = files['xl/sharedStrings.xml'] ? sharedStrings(strFromU8(files['xl/sharedStrings.xml'])) : [];
  const rows = sheetRows(strFromU8(files[sheetName]), shared);
  const headerIdx = rows.findIndex((r) => Object.values(r).some((v) => /cas numbers/i.test(v)) && Object.values(r).some((v) => /name of the ifra standard/i.test(v)));
  if (headerIdx < 0) return [];
  const header = rows[headerIdx];
  const cats = categoryCols(header);
  const nameCol = findCol(header, /^name of the ifra standard$/i);
  const casCol = findCol(header, /^cas numbers$/i);
  const typeCol = findCol(header, /^ifra standard type$/i);
  const amendCol = findCol(header, /^amendment number$/i);
  const keyCol = findCol(header, /^key$/i);
  const synCol = findCol(header, /^synonyms$/i);
  if (!cats.length || !nameCol || !casCol) return [];

  const out: IfraStandard[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    const name = (r[nameCol] ?? '').trim();
    const type = (r[typeCol ?? ''] ?? '').trim().toUpperCase();
    if (!name) continue;
    const cas = (r[casCol] ?? '').split(/[\s,;]+/).map((c) => c.trim()).filter((c) => CAS_RE.test(c));
    /* Groepsstandaarden (bv. citrusoliën, allylesters) hebben geen CAS; die melden we apart. */
    const limits: Record<string, number> = {};
    const unsure: string[] = [];
    for (const { cat, col } of cats) {
      const raw = (r[col] ?? '').trim();
      if (!raw) { if (type.includes('PROHIBITION')) limits[cat] = 0; continue; }
      const p = parseLimit(raw);
      if (p.value != null) limits[cat] = p.value;
      else if (p.unsure) unsure.push(cat);
    }
    const synonyms = (r[synCol ?? ''] ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    out.push({ key: (r[keyCol ?? ''] ?? '').trim(), name, amendment: (r[amendCol ?? ''] ?? '').trim(), type, cas, synonyms, limits, unsure });
  }
  return out;
}

/**
 * Voegt standaarden samen per CAS-nummer. Meerdere standaarden op hetzelfde CAS:
 * per categorie geldt de strengste limiet. Zo kan één grondstof nooit een te ruime limiet krijgen.
 */
/** Nederlandse namen die in de praktijk anders heten dan in de IFRA-tabel. */
const NL_ALIASES: Record<string, string> = {
  limoneen: 'limonene', coumarine: 'coumarin', vanilline: 'vanillin', kaneelaldehyde: 'cinnamal', kaneelalcohol: 'cinnamyl alcohol',
  fenylethylalcohol: 'phenylethyl alcohol', fenylethanol: 'phenylethyl alcohol', benzylbenzoaat: 'benzyl benzoate', benzylacetaat: 'benzyl acetate',
  amylcinnamaldehyde: 'amyl cinnamal', hexylcinnamaldehyde: 'hexyl cinnamal', methylionon: 'methyl ionone', ionon: 'ionone',
  heliotropine: 'heliotropin', piperonal: 'heliotropin', salicylzuur: 'salicylic acid', eugenol: 'eugenol', isoeugenol: 'isoeugenol',
};

/** Naamvergelijking: accenten, haakjes en leestekens mogen verschillen. */
export const normName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

export function ifraLimitsByCas(standards: IfraStandard[]): { rows: IfraStandardRow[]; unsure: number; groups: number; byName: Map<string, IfraStandardRow> } {
  const byCas = new Map<string, IfraStandardRow>();
  let unsure = 0;
  for (const st of standards) {
    if (!st.cas.length) continue;
    if (st.unsure.length) unsure++;
    for (const cas of st.cas) {
      const cur = byCas.get(cas) ?? { cas, limits: {} };
      if (!cur.name) cur.name = st.name;
      if (st.amendment && Number(st.amendment) > Number(cur.amendment ?? 0)) cur.amendment = st.amendment;
      for (const [cat, v] of Object.entries(st.limits)) {
        const prev = cur.limits[cat];
        cur.limits[cat] = prev == null ? v : Math.min(prev, v);
      }
      byCas.set(cas, cur);
    }
  }
  const rows = [...byCas.values()].filter((r) => Object.keys(r.limits).length > 0);
  /* Handmatig ingevoerde grondstoffen hebben vaak geen CAS; dan proberen we de naam of synoniem. */
  const byName = new Map<string, IfraStandardRow>();
  for (const st of standards) {
    if (!st.cas.length || !Object.keys(st.limits).length) continue;
    const target = byCas.get(st.cas[0])!; // filled for every CAS in the loop above
    for (const n of [st.name, ...st.synonyms]) {
      const k = normName(n);
      if (k.length >= 4 && !byName.has(k)) byName.set(k, target);
    }
  }
  for (const [nl, en] of Object.entries(NL_ALIASES)) {
    const target = byName.get(normName(en));
    const key = normName(nl);
    if (target && !byName.has(key)) byName.set(key, target);
  }
  return { rows, unsure, groups: standards.filter((s) => !s.cas.length).length, byName };
}
