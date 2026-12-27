import type { SupabaseClient } from '@supabase/supabase-js';
import { addText, readAdds } from '@/lib/batches/add';
import { fitLines } from '@/lib/ai/pageSnapshot';
import { versionItems } from '@/lib/formulas/versionItems';
import type { RefKind, Refs } from '@/lib/ai/offers';

/**
 * De bewaarde gegevens achter een pagina, als tekst voor Lumen. Alles loopt met de client van de gebruiker,
 * dus RLS bepaalt wat er mag. Het model ziet korte namen (m1, b1, f1), nooit echte id's.
 */
export interface PageFacts {
  kind: 'atelier' | 'batch' | 'material' | 'round' | 'list' | 'dashboard';
  label: string;
  refs: Refs;
  text: string;
  /** Er stond meer op de pagina dan er meegaat. */
  trimmed: boolean;
}

export const MAX_FACTS = 6000;
const MAX_ROWS = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown>;
const text = (v: unknown, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const g = (v: unknown) => (v == null ? '?' : `${Math.round(Number(v) * 1000) / 1000} g`);
const rowsOf = (result: { data: unknown }) => (result.data ?? []) as Row[];

function makeRefs() {
  const refs: Refs = new Map();
  const seen = new Map<string, string>();
  const count: Record<RefKind, number> = { material: 0, batch: 0, formula: 0 };
  /** Korte naam voor een id; hetzelfde id krijgt altijd dezelfde naam. */
  const ref = (kind: RefKind, id: unknown) => {
    const key = String(id);
    const known = seen.get(key);
    if (known) return known;
    const alias = `${kind[0]}${++count[kind]}`;
    seen.set(key, alias);
    refs.set(alias, { kind, id: key });
    return alias;
  };
  return { refs, ref };
}
type Ref = ReturnType<typeof makeRefs>['ref'];

async function stockMap(s: SupabaseClient, ids?: string[]) {
  const query = s.from('material_lots').select('material_id,qty_g');
  const lots = rowsOf(await (ids ? query.in('material_id', ids) : query));
  const stock = new Map<string, number>();
  for (const lot of lots) stock.set(String(lot.material_id), (stock.get(String(lot.material_id)) ?? 0) + Number(lot.qty_g ?? 0));
  return stock;
}

const materialLine = (m: Row, ref: Ref, stock: Map<string, number>) => {
  const have = stock.get(String(m.id));
  return [
    `[${ref('material', m.id)}] ${text(m.name, 80)}`,
    m.note_position,
    Number(m.dilution_pct ?? 100) < 100 ? `${m.dilution_pct}% dilution` : null,
    m.is_solvent ? 'solvent' : null,
    have == null ? null : `stock ${g(have)}`,
  ]
    .filter(Boolean)
    .join(', ');
};

/** Je eigen grondstoffen, zodat een voorstel alleen iets gebruikt wat je hebt. */
async function collection(s: SupabaseClient, ref: Ref) {
  const [materials, stock] = await Promise.all([s.from('materials').select('id,name,note_position,dilution_pct,is_solvent').order('name').limit(80), stockMap(s)]);
  return rowsOf(materials).map((m) => materialLine(m, ref, stock));
}

const lineText = (row: Row, total: number, ref: Ref) => {
  const m = (row.materials ?? {}) as Row;
  const share = total > 0 ? `${Math.round((Number(row.grams) / total) * 1000) / 10}%` : '?';
  const ifra = (m.ifra as Record<string, number> | null)?.['4'];
  return [
    `[${ref('material', row.material_id)}] ${text(m.name, 80)}: ${g(row.grams)} (${share})`,
    row.layer ?? m.note_position,
    Number(m.dilution_pct ?? 100) < 100 ? `${m.dilution_pct}% dilution` : null,
    ifra != null ? `IFRA cat. 4 max ${ifra}%` : null,
    row.flag ? `marked ${row.flag}` : null,
  ]
    .filter(Boolean)
    .join(', ');
};

type Loaded = { kind: PageFacts['kind']; label: string; lines: string[]; trimmed?: boolean } | null;

async function atelier(s: SupabaseClient, id: string, version: string | null, ref: Ref): Promise<Loaded> {
  const { data: f } = await s.from('formulas').select('id,code,name,status').eq('id', id).single();
  if (!f) return null;
  const versions = rowsOf(await s.from('formula_versions').select('id,version,notes,ifra_category,target_concentrate_pct').eq('formula_id', id).order('version', { ascending: false }));
  const open = versions.find((v) => String(v.version) === version) ?? versions[0];
  const versionIds = versions.map((v) => v.id);
  const [items, batches, own] = await Promise.all([
    open ? versionItems(s, String(open.id), 'material_id,grams,flag,materials(name,note_position,dilution_pct,ifra)') : { data: [] },
    s.from('batches').select('id,number,status,target_g').in('formula_version_id', versionIds).order('created_at', { ascending: false }).limit(10),
    collection(s, ref),
  ]);
  const lines = rowsOf(items);
  const total = lines.reduce((sum, l) => sum + Number(l.grams), 0);
  return {
    kind: 'atelier',
    label: text(f.name, 80),
    lines: [
      `Idea [${ref('formula', f.id)}] "${text(f.name, 120)}", status ${f.status}, ${versions.length} versions`,
      `Notes: ${text(open?.notes, 1200) || '(none)'}`,
      `Open version v${open?.version ?? '?'}, IFRA category ${open?.ifra_category ?? '?'}, planned strength ${open?.target_concentrate_pct ?? 'not set'}%, oil total ${g(total)}`,
      'Formula lines (grams of oil, without alcohol):',
      ...lines.map((l) => lineText(l, total, ref)),
      `Batches: ${rowsOf(batches).map((b) => `[${ref('batch', b.id)}] ${b.number} ${b.status} ${g(b.target_g)}`).join('; ') || 'none'}`,
      'Materials you own:',
      ...own,
    ],
  };
}

const STEP: Record<string, string> = {
  planned: 'weigh the open lines',
  weighed: 'smell it and adjust it by adding something, divide it into variants that each get their own change, or let it macerate (bottling can come later)',
  bottled: 'let it mature',
  maturing: 'let it mature, then smell and evaluate',
  released: 'done; smell again when you like',
  rejected: 'rejected; nothing to do',
};

async function batch(s: SupabaseClient, id: string, ref: Ref): Promise<Loaded> {
  const { data: b } = await s.from('batches').select('*').eq('id', id).single();
  if (!b) return null;
  const [items, evals, parts, own] = await Promise.all([
    s.from('batch_items').select('id,material_id,planned_g,actual_g,materials(name,note_position,is_solvent)').eq('batch_id', id).order('position'),
    /* Alleen je eigen notities. Namen en teksten van testers van buiten staan in een andere tabel en gaan nooit mee. */
    s.from('evaluations').select('timepoint_min,intensity,notes').eq('batch_id', id).order('timepoint_min'),
    s.from('batches').select('id,number,status').contains('snapshot', { base: { batch_id: id } }),
    collection(s, ref),
  ]);
  const snap = (b.snapshot ?? {}) as { product?: { pct?: number; kind?: string }; base?: { number?: string; taken_g?: number } };
  const rows = rowsOf(items);
  const open = rows.filter((r) => r.actual_g == null).length;
  const nameOf = new Map(rows.map((r) => [String(r.material_id), ((r.materials ?? {}) as Row).name]));
  const lineOf = new Map(rows.map((r) => [String(r.id), { material_id: String(r.material_id), planned_g: Number(r.planned_g), actual_g: r.actual_g == null ? null : Number(r.actual_g) }]));
  return {
    kind: 'batch',
    label: `Batch ${b.number}`,
    lines: [
      `Batch [${ref('batch', b.id)}] ${b.number} "${text(b.product_name, 120)}", status ${b.status}${b.locked ? ', locked' : ''}, made ${text(b.created_at).slice(0, 10)}`,
      `Next step: ${STEP[String(b.status)] ?? 'unknown'}${b.status === 'planned' ? ` (${open} of ${rows.length} open)` : ''}`,
      snap.product?.pct ? `Product: ${snap.product.kind}, ${snap.product.pct}% oil` : 'Only oil mixed, no alcohol yet',
      b.maturation_until ? `Matures until ${b.maturation_until}` : '',
      b.bottles ? `Bottles: ${b.bottles} x ${b.bottle_ml} ml` : '',
      snap.base ? `Poured from batch ${text(snap.base.number, 40)}: ${g(snap.base.taken_g)}` : '',
      'Lines (planned / weighed):',
      ...rows.map((r) => {
        const m = (r.materials ?? {}) as Row;
        return `[${ref('material', r.material_id)}] ${text(m.name, 80)}: ${g(r.planned_g)} / ${r.actual_g == null ? 'open' : g(r.actual_g)}${m.is_solvent ? ', solvent' : ''}`;
      }),
      ...readAdds(b.snapshot).map((add) => `Added later: ${text(addText(add, lineOf, (id) => String(nameOf.get(id)), 'en'), 200)}`),
      `Notes: ${text(b.notes, 1000) || '(none)'}`,
      ...rowsOf(evals).map((e) => `Smelled after ${Math.round(Number(e.timepoint_min) / 60)} h, intensity ${e.intensity ?? '?'}: ${text(e.notes)}`),
      ...rowsOf(parts).map((p) => `Variant made from this batch: [${ref('batch', p.id)}] ${p.number}, ${p.status}`),
      'Materials you own:',
      ...own,
    ].filter(Boolean),
  };
}

async function material(s: SupabaseClient, id: string, ref: Ref): Promise<Loaded> {
  const { data: m } = await s
    .from('materials')
    .select('id,name,inci,cas,parent_id,family,note_position,strength,dilution_pct,solvent,is_solvent,odor_desc,ifra,ifra_amendment,allergens,price,pack_g,tenacity_hours')
    .eq('id', id)
    .single();
  if (!m) return null;
  const [kids, used] = await Promise.all([
    s.from('materials').select('id,name,dilution_pct,note_position,is_solvent').eq('parent_id', id),
    s.from('formula_items').select('grams,formula_versions(version,formulas(id,name))').eq('material_id', id).limit(20),
  ]);
  const stock = await stockMap(s, [id, ...rowsOf(kids).map((k) => String(k.id))]);
  return {
    kind: 'material',
    label: text(m.name, 80),
    lines: [
      `Material ${materialLine(m, ref, stock)}`,
      `CAS ${m.cas ?? '?'}, INCI ${text(m.inci, 120) || '?'}, family ${text(m.family, 60) || '?'}, odour strength ${m.strength ?? '?'}/4, lasts ${m.tenacity_hours ?? '?'} h`,
      `Smells like: ${text(m.odor_desc) || '?'}`,
      `IFRA (${text(m.ifra_amendment, 40) || 'own'}): ${text(JSON.stringify(m.ifra ?? 'not filled in'), 400)}`,
      `Allergens: ${text(JSON.stringify(m.allergens ?? 'not filled in'), 600)}`,
      `Price: ${m.price ?? '?'} per ${m.pack_g ?? '?'} g`,
      'Dilutions:',
      ...rowsOf(kids).map((k) => materialLine(k, ref, stock)),
      'Used in:',
      ...rowsOf(used).map((u) => {
        const v = (u.formula_versions ?? {}) as Row;
        const f = (v.formulas ?? {}) as Row;
        return `[${ref('formula', f.id)}] ${text(f.name, 80)} v${v.version}: ${g(u.grams)}`;
      }),
    ],
  };
}

async function round(s: SupabaseClient, id: string, ref: Ref): Promise<Loaded> {
  const batches = rowsOf(await s.from('batches').select('id,number,status,snapshot').contains('snapshot', { round: { id } }));
  if (!batches.length) return null;
  const evals = rowsOf(await s.from('evaluations').select('batch_id,timepoint_min,intensity,notes').in('batch_id', batches.map((b) => b.id)).order('timepoint_min'));
  const info = (b: Row) => (b.snapshot as { round: { mod: string; change?: string; winner?: string | null } }).round;
  return {
    kind: 'round',
    label: 'Trial round',
    lines: [
      'Trial round, variants next to each other:',
      ...batches.flatMap((b) => [
        `Variant ${info(b).mod} [${ref('batch', b.id)}] ${b.number}, ${b.status}: ${text(info(b).change, 100) || 'unchanged'}${info(b).winner === b.id ? ', chosen as winner' : ''}`,
        ...evals.filter((e) => e.batch_id === b.id).map((e) => `  after ${e.timepoint_min} min, intensity ${e.intensity ?? '?'}: ${text(e.notes)}`),
      ]),
    ],
  };
}

const headed = (title: string, rows: string[], total: number): string[] => [
  `${title}: ${total}`,
  ...rows.slice(0, MAX_ROWS),
  ...(total > MAX_ROWS ? [`(${total - MAX_ROWS} more rows not shown)`] : []),
];

async function list(s: SupabaseClient, page: string, ref: Ref): Promise<Loaded> {
  if (page === 'materials' || page === 'stock') {
    const [materials, stock] = await Promise.all([s.from('materials').select('id,name,note_position,dilution_pct,is_solvent').order('name').limit(500), stockMap(s)]);
    const rows = rowsOf(materials);
    return { kind: 'list', label: page === 'stock' ? 'Stock' : 'Materials', lines: headed('Materials', rows.map((m) => materialLine(m, ref, stock)), rows.length), trimmed: rows.length > MAX_ROWS };
  }
  if (page === 'batches') {
    const rows = rowsOf(await s.from('batches').select('id,number,status,product_name,target_g,created_at').order('created_at', { ascending: false }).limit(200));
    return {
      kind: 'list',
      label: 'Batches',
      lines: headed('Batches', rows.map((b) => `[${ref('batch', b.id)}] ${b.number} ${text(b.product_name, 60)}, ${b.status}, ${g(b.target_g)}, ${text(b.created_at).slice(0, 10)}`), rows.length),
      trimmed: rows.length > MAX_ROWS,
    };
  }
  const rows = rowsOf(await s.from('formulas').select('id,name,code,status').order('updated_at', { ascending: false }).limit(200));
  return { kind: 'list', label: 'Atelier', lines: headed('Ideas', rows.map((f) => `[${ref('formula', f.id)}] ${text(f.name, 80)}, ${f.status}`), rows.length), trimmed: rows.length > MAX_ROWS };
}

async function dashboard(s: SupabaseClient, ref: Ref): Promise<Loaded> {
  const [batches, formulas, materials, stock] = await Promise.all([
    s.from('batches').select('id,number,status,product_name,maturation_until').in('status', ['planned', 'weighed', 'bottled', 'maturing']).order('created_at', { ascending: false }).limit(20),
    s.from('formulas').select('id,name,status').order('updated_at', { ascending: false }).limit(10),
    s.from('materials').select('id,name,note_position,dilution_pct,is_solvent,low_stock_g').gt('low_stock_g', 0).limit(100),
    stockMap(s),
  ]);
  const low = rowsOf(materials).filter((m) => (stock.get(String(m.id)) ?? 0) < Number(m.low_stock_g));
  return {
    kind: 'dashboard',
    label: 'Dashboard',
    lines: [
      'Open batches:',
      ...rowsOf(batches).map((b) => `[${ref('batch', b.id)}] ${b.number} ${text(b.product_name, 60)}, ${b.status}: ${STEP[String(b.status)]}${b.maturation_until ? ` (until ${b.maturation_until})` : ''}`),
      'Latest ideas:',
      ...rowsOf(formulas).map((f) => `[${ref('formula', f.id)}] ${text(f.name, 80)}, ${f.status}`),
      'Low stock:',
      ...low.map((m) => materialLine(m, ref, stock)),
    ],
  };
}

/** Soort en id komen uit het pad. Instellingen en onbekende pagina's geven niets. */
export async function pageFacts(s: SupabaseClient, path: string): Promise<PageFacts | null> {
  const url = new URL(path, 'http://app.local');
  const [app, page = '', second = '', third = ''] = url.pathname.split('/').filter(Boolean);
  if (app !== 'app') return null;
  const { refs, ref } = makeRefs();
  const load = (): Promise<Loaded> => {
    if (!page) return dashboard(s, ref);
    if (page === 'atelier' && UUID.test(second)) return atelier(s, second, url.searchParams.get('v'), ref);
    if (page === 'batches' && UUID.test(second)) return batch(s, second, ref);
    if (page === 'materials' && second === 'edit' && UUID.test(third)) return material(s, third, ref);
    if (page === 'rounds' && UUID.test(second)) return round(s, second, ref);
    if (['atelier', 'batches', 'materials', 'stock'].includes(page) && !second) return list(s, page, ref);
    return Promise.resolve(null);
  };
  const loaded = await load();
  if (!loaded) return null;
  const full = loaded.lines.join('\n');
  return { kind: loaded.kind, label: loaded.label, refs, text: fitLines(full, MAX_FACTS), trimmed: Boolean(loaded.trimmed) || full.length > MAX_FACTS };
}
