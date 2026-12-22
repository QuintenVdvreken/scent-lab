/*
 * "Voor je weegt": de controle voor een batch. Puur rekenwerk, zodat de batchdialoog (client) en createBatch
 * (server) precies hetzelfde zeggen. Teksten maakt het scherm; hier staan alleen codes en getallen.
 */
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import { cumulativeIfra, type ConstituentLimit } from '@/lib/formulas/constituents';

export type BatchPurpose = 'me' | 'gift' | 'sale';
export const PURPOSES: readonly BatchPurpose[] = ['me', 'gift', 'sale'];
export const isPurpose = (v: unknown): v is BatchPurpose => v === 'me' || v === 'gift' || v === 'sale';

export type PreflightCode =
  | 'empty'
  | 'zero_lines'
  | 'stock'
  | 'stock_untracked'
  | 'carrier_stock'
  | 'ifra_over'
  | 'ifra_prohibited'
  | 'ifra_cumulative'
  | 'ifra_unverified'
  | 'ifra_spec'
  | 'ifra_trial'
  | 'composition'
  | 'inci';

export type PreflightLevel = 'info' | 'warn' | 'block';

export interface PreflightCheck {
  code: PreflightCode;
  level: PreflightLevel;
  materialId?: string;
  name?: string;
  /** Getallen voor de tekst: need/have in gram, actual/limit in %, n = aantal. */
  need?: number;
  have?: number;
  actual?: number;
  limit?: number;
  n?: number;
  /** Waar je het oplost: anker op de bewerkpagina van de grondstof. */
  fix?: 'stock' | 'ifra' | 'allergens' | 'inci';
}

export interface PreflightLine {
  materialId: string;
  name: string;
  /** Gram in de formule (concentraat). */
  grams: number;
  dilutionPct: number;
  isSolvent: boolean;
  /** Voorraad in gram; null = niet bijgehouden. */
  stock: number | null;
  eff: EffectiveIfra | null;
  /** Effectieve samenstelling (SDS/eigen > moeder > annex); null = onbekend. */
  composition: { cas: string; pct: number; name?: string }[] | null;
}

export interface PreflightInput {
  lines: PreflightLine[];
  /** De drager van de batch (alcohol, olie). */
  carrier: { materialId: string; name: string; stock: number | null; inci: string | null } | null;
  /** Gram formule (concentraat) die je afweegt. */
  weighFormula: number;
  /** Gram drager die je afweegt. */
  weighCarrier: number;
  category: string;
  byCas: Record<string, ConstituentLimit>;
  purpose: BatchPurpose;
  /** Materiaal-id's waarvan je de IFRA-specificatie bij je leverancier bevestigde. */
  specConfirmed: string[];
  /** Een proefje van alleen het concentraat: niet voor de huid, dus geen IFRA-toets op het eindproduct. */
  trial: boolean;
  /** Alleen dit gaat nog van je voorraad af (gram per grondstof); de rest zit al in het glas. */
  stockNeed?: ReadonlyMap<string, number>;
  /** Idem voor de drager. */
  carrierStockNeed?: number;
}

/** Verlies bij overgieten en filteren: we vragen ~5% extra van de drager. */
export const LOSS = 0.05;
const EPS = 0.0005;

/** Welke controles blokkeren bij welk doel. Verboden stoffen blokkeren al bij een cadeau. */
function levelFor(code: PreflightCode, purpose: BatchPurpose): PreflightLevel {
  switch (code) {
    case 'empty':
      return 'block';
    case 'zero_lines':
    case 'stock_untracked':
    case 'ifra_trial':
      return 'info';
    case 'ifra_prohibited':
      return purpose === 'me' ? 'warn' : 'block';
    case 'ifra_over':
    case 'ifra_cumulative':
    case 'ifra_unverified':
    case 'ifra_spec':
    case 'stock':
    case 'carrier_stock':
      return purpose === 'sale' ? 'block' : 'warn';
    default:
      return 'warn';
  }
}

export function buildPreflight(input: PreflightInput): PreflightCheck[] {
  const out: PreflightCheck[] = [];
  const push = (c: Omit<PreflightCheck, 'level'>) => out.push({ ...c, level: levelFor(c.code, input.purpose) });
  const real = input.lines.filter((l) => l.grams > 0);
  const formulaG = real.reduce((a, l) => a + l.grams, 0);

  if (!real.length || formulaG <= 0) {
    push({ code: 'empty' });
    return out;
  }
  const zero = input.lines.length - real.length;
  if (zero > 0) push({ code: 'zero_lines', n: zero });

  const factor = input.weighFormula > 0 ? input.weighFormula / formulaG : 0;
  const totalG = input.weighFormula + (input.trial ? 0 : input.weighCarrier);

  /* Voorraad: wat je afweegt, per grondstof opgeteld (dezelfde stof kan twee keer in de formule staan). */
  const needBy = new Map<string, { line: PreflightLine; need: number }>();
  for (const l of real) {
    const cur = needBy.get(l.materialId);
    needBy.set(l.materialId, { line: l, need: (cur?.need ?? 0) + l.grams * factor });
  }
  let untracked = 0;
  for (const { line, need: planned } of needBy.values()) {
    const need = input.stockNeed ? (input.stockNeed.get(line.materialId) ?? 0) : planned;
    if (need <= 0) continue;
    if (line.stock == null) {
      untracked++;
      continue;
    }
    if (need > line.stock + EPS) push({ code: 'stock', materialId: line.materialId, name: line.name, need, have: line.stock, fix: 'stock' });
  }
  const pour = input.carrierStockNeed ?? input.weighCarrier;
  if (input.carrier && !input.trial && pour > 0) {
    const need = pour * (1 + LOSS);
    if (input.carrier.stock == null) untracked++;
    else if (need > input.carrier.stock + EPS)
      push({ code: 'carrier_stock', materialId: input.carrier.materialId, name: input.carrier.name, need, have: input.carrier.stock, fix: 'stock' });
  }
  if (untracked) push({ code: 'stock_untracked', n: untracked });

  /* IFRA op het eindproduct, in de categorie van de batch. */
  if (input.trial) {
    /* Een concentraat toetst geen %-limiet, maar verboden en niet-gecontroleerde stoffen blijven tellen. */
    push({ code: 'ifra_trial' });
    for (const { line } of needBy.values()) {
      const eff = line.eff;
      if (eff?.prohibited) push({ code: 'ifra_prohibited', materialId: line.materialId, name: line.name, actual: 0, limit: 0, fix: 'ifra' });
      else if (!line.isSolvent && (!eff || eff.basis === 'not_verified')) push({ code: 'ifra_unverified', materialId: line.materialId, name: line.name, fix: 'ifra' });
    }
  } else if (totalG > 0) {
    for (const { line, need } of needBy.values()) {
      const eff = line.eff;
      const actual = ((need * (line.isSolvent ? 100 : line.dilutionPct)) / 100 / totalG) * 100;
      const limit = eff?.limits?.[input.category];
      if (eff?.prohibited || (limit === 0 && actual > 0)) {
        push({ code: 'ifra_prohibited', materialId: line.materialId, name: line.name, actual, limit: 0, fix: 'ifra' });
        continue;
      }
      if (limit != null && !eff?.indicative && actual > limit + 1e-9) {
        push({ code: 'ifra_over', materialId: line.materialId, name: line.name, actual, limit, fix: 'ifra' });
        continue;
      }
      if (line.isSolvent) continue;
      if (!eff || eff.basis === 'not_verified') {
        push({ code: 'ifra_unverified', materialId: line.materialId, name: line.name, fix: 'ifra' });
        continue;
      }
      if (eff.specification && !input.specConfirmed.includes(line.materialId)) {
        push({ code: 'ifra_spec', materialId: line.materialId, name: line.name, fix: 'ifra' });
      }
    }
    /* Bestanddelen uit meerdere grondstoffen samen (ook annex-schattingen). */
    const cumLines = [
      ...real.map((l, n) => ({ id: `l${n}`, name: l.name, grams: l.grams * factor, dilutionPct: l.dilutionPct, isSolvent: l.isSolvent, composition: l.composition })),
      ...(input.carrier && input.weighCarrier > 0 ? [{ id: 'carrier', name: input.carrier.name, grams: input.weighCarrier, dilutionPct: 100, isSolvent: true, composition: null }] : []),
    ];
    const cum = cumulativeIfra(cumLines, input.byCas, input.category);
    for (const row of cum.rows) {
      if (row.status !== 'over') continue;
      /* Eén grondstof die zelf al boven de limiet zit, staat er al. */
      if (row.from.length === 1 && out.some((c) => c.code === 'ifra_over' && c.name === row.from[0].name)) continue;
      push({ code: 'ifra_cumulative', name: row.label, actual: row.pct, limit: row.limitPct, fix: 'ifra' });
    }
    for (const g of cum.groups) {
      if (g.status === 'over') push({ code: 'ifra_cumulative', name: g.label, actual: g.pct, limit: g.limitPct, fix: 'ifra' });
    }
  }

  /* Samenstelling (allergenen) per geurstof, en INCI van de drager. */
  const seen = new Set<string>();
  for (const l of real) {
    if (l.isSolvent || seen.has(l.materialId)) continue;
    seen.add(l.materialId);
    if (l.composition == null) push({ code: 'composition', materialId: l.materialId, name: l.name, fix: 'allergens' });
  }
  if (input.carrier && !input.trial && input.weighCarrier > 0 && !input.carrier.inci?.trim()) {
    push({ code: 'inci', materialId: input.carrier.materialId, name: input.carrier.name, fix: 'inci' });
  }
  return out;
}

export interface GlassInput {
  /** Alles wat straks in het glas zit, per regel. */
  lines: { material_id: string; grams: number; carrier: boolean }[];
  carrierId: string | null;
  /** Wat er nog van je voorraad af gaat, per regel; de rest is al gemengd. */
  added: { material_id: string; grams: number; carrier: boolean }[];
  category: string;
  byCas: Record<string, ConstituentLimit>;
  purpose: BatchPurpose;
  specConfirmed: string[];
}
/** Hoe een grondstof opgezocht wordt: op de server uit de databank, in de browser uit wat het paneel kreeg. */
export interface MaterialLookup {
  line: (materialId: string, grams: number) => PreflightLine;
  carrier: (materialId: string | null) => PreflightInput['carrier'];
}

/**
 * De controle op een glas dat al gemengd is: IFRA en samenstelling over alles wat erin zit, voorraad alleen over
 * wat erbij komt. Zonder drager is het een proefje van de olie.
 */
export function checkGlass(input: GlassInput, look: MaterialLookup): PreflightCheck[] {
  const sum = (list: GlassInput['lines'], carrier: boolean) => list.reduce((a, line) => a + (line.carrier === carrier ? line.grams : 0), 0);
  const stockNeed = new Map<string, number>();
  for (const line of input.added) if (!line.carrier) stockNeed.set(line.material_id, (stockNeed.get(line.material_id) ?? 0) + line.grams);
  const weighCarrier = sum(input.lines, true);
  return buildPreflight({
    lines: input.lines.filter((line) => !line.carrier).map((line) => look.line(line.material_id, line.grams)),
    carrier: look.carrier(input.carrierId),
    weighFormula: sum(input.lines, false),
    weighCarrier,
    category: input.category,
    byCas: input.byCas,
    purpose: input.purpose,
    specConfirmed: input.specConfirmed,
    trial: weighCarrier <= 0,
    stockNeed,
    carrierStockNeed: sum(input.added, true),
  });
}

/** Open controles: alles wat geen info is. */
export const openChecks = (checks: PreflightCheck[]) => checks.filter((c) => c.level !== 'info');
export const blockingChecks = (checks: PreflightCheck[]) => checks.filter((c) => c.level === 'block');

/** Anker op de bewerkpagina van een grondstof. */
export const fixHref = (c: PreflightCheck) => (c.materialId && c.fix ? `/app/materials/edit/${c.materialId}#m-${c.fix}` : null);
