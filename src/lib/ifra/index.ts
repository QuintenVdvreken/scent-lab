import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IfraStandardRow } from '@/lib/materials';
import { IFRA_OVERVIEW_URL, ifraLimitsByCas, normName } from '@/lib/ifra/table';
import type {
  IfraConstituent,
  IfraDataset,
  IfraExtractForm,
  IfraLimitingConstituent,
  NormalizedIfraSource,
  NormalizedIfraStandard,
} from '@/lib/ifra/types';
import {
  findEuAllergenByCas,
  isComplexNaturalOrSpecialty,
  isFurocoumarinFreeName,
  isSchiffBase,
  stripSupplierTags,
} from '@/lib/materials/catalog';
import { isValidCas } from '@/lib/materials/starter';
import rawDataset from '@/lib/ifra/data.json';

export type {
  IfraConstituent,
  IfraDataset,
  IfraExtractForm,
  IfraLimitingConstituent,
  NormalizedIfraSource,
  NormalizedIfraStandard,
};

export interface IfraIndex {
  byCas: Map<string, IfraStandardRow>;
  byName: Map<string, IfraStandardRow>;
  sourcesByCas: Map<string, NormalizedIfraSource[]>;
  sourcesByName: Map<string, NormalizedIfraSource[]>;
  at: number;
}

export type UnifiedIfraSourceKind =
  | 'existing'
  | 'direct_standard'
  | 'annex_schiff'
  | 'annex_natural'
  | 'annex_fcr'
  | 'no_restriction'
  | 'check_fcr'
  | 'check_schiff'
  | 'check_natural'
  | 'specification'
  | 'invalid_cas'
  | 'unknown';

export interface UnifiedIfraResolution {
  source: UnifiedIfraSourceKind;
  limits: Record<string, number> | null;
  amendment: string | null;
  matchedName: string | null;
  botanicalName: string | null;
  matchedCas: string | null;
  isIndicative: boolean;
  constituents: IfraConstituent[];
  limitingCat4: IfraLimitingConstituent | null;
  /** Type van de directe IFRA-standaard (bv. RESTRICTION, PROHIBITION_SPECIFICATION), als die er is. */
  standardType?: string | null;
}

/**
 * Inerte dragers zonder IFRA-standaard. Dit is de enige route naar "geen standaard" zonder opzoeking:
 * de oplosmiddelvlag alleen is niet genoeg (benzylbenzoaat is een drager én heeft een IFRA-standaard).
 */
export const IFRA_CARRIER_CAS: ReadonlySet<string> = new Set(['64-17-5', '25265-71-8', '110-98-5', '110-27-0', '77-93-0', '7732-18-5']);
/** Dragers zonder CAS herkennen we alleen aan een eenduidige naam, en alleen als de grondstof als oplosmiddel gemarkeerd is. */
const CARRIER_NAME_RE = /^(?:ethanol|alcohol|parfumalcohol|perfumer'?s alcohol|dpg|dipropyle(?:ne|en) ?glycol|ipm|isopropyl ?myrist\w*|tec|triethyl ?citra\w*|water|aqua|demiwater)\b/i;

export interface IfraSearchHit {
  kind: 'standard' | 'natural' | 'schiff';
  name: string;
  cas: string | null;
  botanicalName: string | null;
  extractForm: IfraExtractForm | null;
  amendment: string;
  cat4: number | null;
  limits: Record<string, number>;
  constituents: IfraConstituent[];
  limitingCat4: IfraLimitingConstituent | null;
  /** Precies deze stof (CAS, naam, synoniem of botanische naam), geen naam die je zoekwoord alleen bevat. */
  exact: boolean;
}

const dataset = rawDataset as unknown as IfraDataset;

let cachedIndex: IfraIndex | null = null;
let cachedTypes: { byCas: Map<string, NormalizedIfraStandard>; byName: Map<string, NormalizedIfraStandard> } | null = null;

/** Alle standaarden op CAS en naam, ook die zonder getallen (zuivere SPECIFICATION-standaarden zoals limoneen). */
function standardTypes() {
  if (cachedTypes) return cachedTypes;
  const byCas = new Map<string, NormalizedIfraStandard>();
  const byName = new Map<string, NormalizedIfraStandard>();
  for (const st of dataset.standards) {
    for (const cas of st.cas) if (!byCas.has(cas)) byCas.set(cas, st);
    for (const n of [st.name, ...st.synonyms]) {
      const k = normName(n);
      if (k.length >= 4 && !byName.has(k)) byName.set(k, st);
    }
  }
  cachedTypes = { byCas, byName };
  return cachedTypes;
}

/** Het IFRA-standaardtype voor een CAS-nummer (bv. "RESTRICTION_SPECIFICATION"), of null. */
export function ifraStandardType(cas: string | null | undefined): string | null {
  const c = (cas ?? '').trim();
  return c ? standardTypes().byCas.get(c)?.type ?? null : null;
}

/** Geeft de vooraf opgeschoonde, genormaliseerde IFRA 51-databank terug (direct gebundeld, geen fs/xlsx nodig). */
export function getIfraDataset(): IfraDataset {
  return dataset;
}

function addToMapList<T>(map: Map<string, T[]>, key: string, item: T) {
  if (!key) return;
  const list = map.get(key);
  if (!list) {
    map.set(key, [item]);
  } else if (!list.includes(item)) {
    list.push(item);
  }
}

/** Bouwt één keer de snelle in-memory lookup-index op uit de genormaliseerde IFRA 51 JSON. */
export function getIfraIndexSync(): IfraIndex {
  if (cachedIndex) return cachedIndex;
  const { rows, byName } = ifraLimitsByCas(dataset.standards);
  const byCas = new Map<string, IfraStandardRow>(rows.map((r) => [r.cas, r]));
  const sourcesByCas = new Map<string, NormalizedIfraSource[]>();
  const sourcesByName = new Map<string, NormalizedIfraSource[]>();

  for (const src of dataset.contributions) {
    for (const cas of src.cas) {
      addToMapList(sourcesByCas, cas.trim(), src);
    }
    const keys = [src.name, src.botanicalName ?? '', ...src.aliases]
      .map((v) => normName(v))
      .filter((k) => k.length >= 3);
    for (const key of keys) {
      addToMapList(sourcesByName, key, src);
    }
  }

  cachedIndex = { byCas, byName, sourcesByCas, sourcesByName, at: Date.now() };
  return cachedIndex;
}

/** Async wrapper (behoudt compatibiliteit met bestaande callers). */
export async function getIfraIndex(): Promise<IfraIndex> {
  return getIfraIndexSync();
}

/** Laadt de ruwe Excel-bytes alleen nog wanneer een gebruiker expliciet een volledige her-import start. */
export async function loadIfraOverviewBytes(): Promise<Uint8Array | null> {
  try {
    const localPath = join(process.cwd(), 'IFRA/ifra-51st-amendment-ifra-standards-overview.xlsx');
    const buf = await readFile(localPath);
    if (buf.byteLength > 0 && buf.byteLength <= 10_000_000) return new Uint8Array(buf);
  } catch {
    /* ga door naar remote download als lokaal bestand niet beschikbaar is */
  }
  try {
    const res = await fetch(IFRA_OVERVIEW_URL, { headers: { 'user-agent': 'Geurlab/1.0' }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 10_000_000) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function desiredExtractForm(name: string, materialType: string): IfraExtractForm | null {
  const combined = `${name} ${materialType}`.toLowerCase();
  if (/\bterpene/.test(combined)) return 'terpenes';
  if (/\babsolu(?:e|te)\b/.test(combined)) return 'absolute';
  if (/\bconcr[eè]te\b/.test(combined)) return 'concrete';
  if (/\bco2\b|supercritical/.test(combined)) return 'co2';
  if (/\btinctu(?:ur|re)\b/.test(combined)) return 'tincture';
  if (/\b(?:resino[iï]de?|oleoresin|hars|resin|gum|balsam|balsem)\b/.test(combined)) return 'resinoid';
  if (/\b(?:etherische\s*olie|essential\s*oil|olie|oil|essence|cp|fcr|fcf)\b/.test(combined)) return 'oil';
  return null;
}

const DEFAULT_FORM_PRIORITY: Record<IfraExtractForm, number> = {
  schiff: 80,
  oil: 60,
  absolute: 45,
  resinoid: 40,
  co2: 35,
  extract: 30,
  tincture: 20,
  concrete: 15,
  terpenes: -50,
};

function scoreContributionCandidate(
  src: NormalizedIfraSource,
  name: string,
  materialType: string,
  wantedForm: IfraExtractForm | null,
): number {
  let score = 0;
  const lowName = `${name} ${materialType}`.toLowerCase();
  const srcLow = src.name.toLowerCase();

  if (wantedForm) {
    if (src.extractForm === wantedForm) score += 120;
    else if (wantedForm === 'resinoid' && src.extractForm === 'absolute') score += 20;
    else if (wantedForm === 'oil' && src.extractForm !== 'oil') score -= 40;
  } else {
    score += DEFAULT_FORM_PRIORITY[src.extractForm] ?? 0;
  }

  // Vermijd terpenen / nevenfracties tenzij expliciet gevraagd
  if (src.extractForm === 'terpenes' && !/\bterpene/.test(lowName)) score -= 120;
  if (/\bdistilled\b/.test(srcLow) && /\b(?:cp|expressed|koudgeperst|cold)\b/.test(lowName)) score -= 25;
  if (/\bexpressed\b/.test(srcLow) && /\b(?:cp|expressed|koudgeperst|cold)\b/.test(lowName)) score += 25;

  // Plantdeel-hints (NL + EN): kruidnagel nagel (bud) vs blad (leaf) vs steel (stem)
  if (/\b(?:nagel|knop|bud)\b/.test(lowName)) {
    if (/\bbud\b/.test(srcLow)) score += 60;
    if (/\b(?:leaf|stem)\b/.test(srcLow)) score -= 50;
  }
  if (/\b(?:blad|leaf)\b/.test(lowName)) {
    if (/\bleaf\b/.test(srcLow)) score += 60;
    if (/\bbud\b/.test(srcLow)) score -= 50;
  }
  if (/\b(?:schors|bark)\b/.test(lowName) && /\bbark\b/.test(srcLow)) score += 50;
  if (/\b(?:wortel|root)\b/.test(lowName) && /\broot\b/.test(srcLow)) score += 50;

  // Token-overlap op naam/herkomst (bv. virginia/virginian, sweet, atlas, bourbon, african)
  const qTokens = normName(stripSupplierTags(name)).split(' ').filter((t) => t.length >= 3);
  const sTokens = normName(`${src.name} ${src.botanicalName ?? ''}`).split(' ');
  for (const qt of qTokens) {
    if (sTokens.some((st) => st === qt || (qt.length >= 5 && (st.startsWith(qt) || qt.startsWith(st))))) {
      score += 20;
    }
  }
  // NL -> EN sleutelwoorden voor extra precisie bij meerdere NCS onder hetzelfde CAS
  if (/\bzoet/.test(lowName) && /\bsweet\b/.test(srcLow)) score += 30;
  if (/\bbitter/.test(lowName) && /\bbitter\b/.test(srcLow)) score += 30;
  if (/\begypt/.test(lowName) && /\b(?:egypt|african)\b/.test(srcLow)) score += 15;
  if (/\b(?:geranium|lavendel|lavender)\b/.test(lowName) && sTokens.length <= 2) score += 12;

  // Bij gelijke stand: voorkeur voor de generiekste/kortste naam met rijkere bestanddeelinfo
  score += Math.min(8, src.constituents.length);
  score -= src.name.length * 0.1;
  return score;
}

/**
 * Zoekt de best passende natuurlijke grondstof (NCS) of Schiff-base uit de IFRA 51 Annex.
 * Houdt rekening met extractvorm (olie vs absolue vs concrete vs hars vs terpenen) en plantdeel (nagel/blad).
 */
export function findIfraContribution(input: {
  name?: string | null;
  cas?: string | null;
  materialType?: string | null;
}): NormalizedIfraSource | null {
  const index = getIfraIndexSync();
  const cas = (input.cas ?? '').trim();
  const name = (input.name ?? '').trim();
  const materialType = (input.materialType ?? '').trim();
  const wantedForm = desiredExtractForm(name, materialType);

  let candidates: NormalizedIfraSource[] = [];
  if (cas) {
    const byCas = index.sourcesByCas.get(cas);
    if (byCas?.length) candidates = [...byCas];
  }

  if (!candidates.length && name) {
    const clean = stripSupplierTags(name);
    for (const q of [normName(name), normName(clean)]) {
      if (!q) continue;
      const exact = index.sourcesByName.get(q);
      if (exact?.length) {
        candidates = [...exact];
        break;
      }
    }
  }

  if (!candidates.length) return null;
  if (candidates.length === 1) {
    // Voorkom dat een losse olie per ongeluk alleen een terpenenfractie matcht als het geen terpenen is
    if (candidates[0].extractForm === 'terpenes' && wantedForm && wantedForm !== 'terpenes') {
      return null;
    }
    return candidates[0];
  }

  const ranked = candidates
    .map((src) => ({
      src,
      score: scoreContributionCandidate(src, name, materialType, wantedForm),
    }))
    .sort((a, b) => b.score - a.score);

  return ranked[0].src;
}

function mergeStrictestLimits(
  a: Record<string, number>,
  b: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const [cat, val] of Object.entries(b)) {
    out[cat] = out[cat] == null ? val : Math.min(out[cat], val);
  }
  return out;
}

/**
 * Geünificeerde IFRA 51-oplossing voor elke grondstof:
 * combineert directe IFRA-standaarden (Overview) met Natural contributions & Schiff bases (Annex).
 * Handmatige of PDF-limieten (`existingLimits`) winnen altijd.
 */
export function resolveUnifiedIfra(input: {
  name: string;
  cas?: string | null;
  isSolvent?: boolean;
  materialType?: string | null;
  existingLimits?: Record<string, number> | null;
  existingAmendment?: string | null;
}): UnifiedIfraResolution {
  const index = getIfraIndexSync();
  const name = String(input.name ?? '').trim();
  const cas = String(input.cas ?? '').trim();
  const contribution = findIfraContribution({
    name,
    cas: cas || null,
    materialType: input.materialType,
  });

  if (input.existingLimits && Object.keys(input.existingLimits).length > 0) {
    return {
      source: 'existing',
      limits: input.existingLimits,
      amendment: input.existingAmendment ?? null,
      matchedName: contribution?.name ?? null,
      botanicalName: contribution?.botanicalName ?? null,
      matchedCas: cas || contribution?.principalCas || null,
      isIndicative: false,
      constituents: contribution?.constituents ?? [],
      limitingCat4: contribution?.limitingCat4 ?? null,
    };
  }

  const none = (source: UnifiedIfraSourceKind, amendment: string | null = null): UnifiedIfraResolution => ({
    source,
    limits: null,
    amendment,
    matchedName: null,
    botanicalName: null,
    matchedCas: cas || null,
    isIndicative: false,
    constituents: [],
    limitingCat4: null,
  });

  /* Alleen inerte dragers krijgen zonder opzoeking "geen standaard". De oplosmiddelvlag slaat de opzoeking niet meer over. */
  if (cas ? IFRA_CARRIER_CAS.has(cas) : input.isSolvent && CARRIER_NAME_RE.test(name)) {
    return none('no_restriction', 'none');
  }

  /* Een CAS-nummer met een fout controlecijfer is een typefout: nooit verder zoeken op naam, nooit "geen standaard". */
  if (cas && !isValidCas(cas)) return none('invalid_cas');

  const isFcr = isFurocoumarinFreeName(name);
  const stripped = stripSupplierTags(name);
  const direct = !isFcr
    ? (cas ? index.byCas.get(cas) : undefined)
      ?? index.byName.get(normName(name))
      ?? (stripped !== name ? index.byName.get(normName(stripped)) : undefined)
    : undefined;

  if (direct && Object.keys(direct.limits).length > 0) {
    const limits =
      contribution && Object.keys(contribution.derivedLimits).length > 0
        ? mergeStrictestLimits(direct.limits, contribution.derivedLimits)
        : direct.limits;
    return {
      source: 'direct_standard',
      limits,
      amendment: direct.amendment ?? '51',
      matchedName: direct.name!, // rows built from the dataset always carry the standard's name
      botanicalName: contribution?.botanicalName ?? null,
      matchedCas: cas || direct.cas,
      isIndicative: false,
      constituents: contribution?.constituents ?? [],
      limitingCat4: contribution?.limitingCat4 ?? null,
      standardType: ifraStandardType(cas) ?? ifraStandardType(direct.cas),
    };
  }

  /* Zuivere specificatie (limoneen, linalool, sclareol, ...): een kwaliteitseis zoals een peroxidewaarde, geen getal. */
  if (!isFcr) {
    const types = standardTypes();
    const spec =
      (cas ? types.byCas.get(cas) : undefined) ??
      types.byName.get(normName(name)) ??
      (stripped !== name ? types.byName.get(normName(stripped)) : undefined);
    if (spec && spec.type.includes('SPECIFICATION') && !Object.keys(spec.limits).length) {
      return {
        ...none('specification', spec.amendment || '51'),
        matchedName: spec.name,
        matchedCas: cas || spec.cas[0] || null,
        standardType: spec.type,
      };
    }
  }

  if (contribution && Object.keys(contribution.derivedLimits).length > 0) {
    const source: UnifiedIfraSourceKind =
      contribution.kind === 'schiff'
        ? 'annex_schiff'
        : isFcr
          ? 'annex_fcr'
          : 'annex_natural';
    return {
      source,
      limits: contribution.derivedLimits,
      amendment: '51-annex',
      matchedName: contribution.name,
      botanicalName: contribution.botanicalName,
      matchedCas: cas || contribution.principalCas || null,
      isIndicative: true,
      constituents: contribution.constituents,
      limitingCat4: contribution.limitingCat4,
    };
  }

  if (isFcr) {
    return {
      source: 'check_fcr',
      limits: null,
      amendment: null,
      matchedName: null,
      botanicalName: null,
      matchedCas: cas || null,
      isIndicative: false,
      constituents: [],
      limitingCat4: null,
    };
  }

  if (isSchiffBase(name, cas || null)) {
    return {
      source: 'check_schiff',
      limits: null,
      amendment: null,
      matchedName: null,
      botanicalName: null,
      matchedCas: cas || null,
      isIndicative: false,
      constituents: [],
      limitingCat4: null,
    };
  }

  if (isComplexNaturalOrSpecialty(name, cas || null, input.materialType)) {
    return {
      source: 'check_natural',
      limits: null,
      amendment: null,
      matchedName: contribution?.name ?? null,
      botanicalName: contribution?.botanicalName ?? null,
      matchedCas: cas || contribution?.principalCas || null,
      isIndicative: false,
      constituents: contribution?.constituents ?? [],
      limitingCat4: null,
    };
  }

  if (cas) {
    return {
      source: 'no_restriction',
      limits: null,
      amendment: 'none',
      matchedName: null,
      botanicalName: null,
      matchedCas: cas,
      isIndicative: false,
      constituents: [],
      limitingCat4: null,
    };
  }

  return {
    source: 'unknown',
    limits: null,
    amendment: input.existingAmendment ?? null,
    matchedName: null,
    botanicalName: null,
    matchedCas: null,
    isIndicative: false,
    constituents: [],
    limitingCat4: null,
  };
}

/**
 * Voegt EU-allergenen uit de IFRA Annex toe aan een bestaande allergenenlijst (zonder handmatige/SDS-waarden te overschrijven).
 * Niet-EU-allergenen (zoals alpha-cedreen of 2-hexenal) blijven uit de etiketlijst maar tellen wel mee in cumulatieve IFRA.
 */
export function mergeAnnexEuAllergens(
  existing: { name: string; cas: string; pct: number }[] | null | undefined,
  constituents: IfraConstituent[],
): { name: string; cas: string; pct: number }[] | null {
  const map = new Map<string, { name: string; cas: string; pct: number }>();
  for (const a of existing ?? []) {
    map.set(a.cas.trim(), a);
  }
  for (const c of constituents) {
    if (map.has(c.cas)) continue;
    const eu = findEuAllergenByCas(c.cas);
    if (eu) {
      map.set(c.cas, { name: eu.name, cas: eu.cas, pct: c.pct });
    }
  }
  const merged = [...map.values()];
  return merged.length ? merged : null;
}

/**
 * Bouwt voor de formule-editors de cumulatieve IFRA-kaarten voor een materialenlijst:
 * - `constituents`: IFRA-limieten per constituent-CAS
 * - `annexByMaterial`: fallback-samenstelling per material.id (gecombineerd met eigen SDS/allergenen)
 */
export function buildFormulaIfraMaps(
  materials: {
    id: string;
    name: string;
    cas?: string | null;
    allergens?: { cas: string; name?: string; pct: number }[] | null;
  }[],
): {
  constituents: Record<string, { label: string; limits: Record<string, number> }>;
  annexByMaterial: Record<string, IfraConstituent[]>;
} {
  const index = getIfraIndexSync();
  const casNeeded = new Set<string>();
  const annexByMaterial: Record<string, IfraConstituent[]> = {};

  for (const m of materials) {
    for (const a of m.allergens ?? []) {
      if (a.cas) casNeeded.add(a.cas.trim());
    }
    const contrib = findIfraContribution({ name: m.name, cas: m.cas ?? null });
    if (contrib?.constituents.length) {
      annexByMaterial[m.id] = contrib.constituents;
      for (const c of contrib.constituents) casNeeded.add(c.cas);
    }
  }

  const constituents: Record<string, { label: string; limits: Record<string, number> }> = {};
  for (const cas of casNeeded) {
    const std = index.byCas.get(cas);
    if (std && Object.keys(std.limits).length) {
      constituents[cas] = { label: std.name!, limits: std.limits }; // dataset rows always carry a name
    }
  }

  return { constituents, annexByMaterial };
}

/**
 * Doorzoekt de volledige genormaliseerde IFRA 51-databank (263 standaarden + 303 naturals + 16 Schiff-basen)
 * op naam, synoniem, botanische naam of CAS-nummer.
 */
export function searchIfra(query: string, limit = 10): IfraSearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const nq = normName(stripSupplierTags(q));
  const out: { score: number; hit: IfraSearchHit }[] = [];

  for (const st of dataset.standards) {
    const casHit = st.cas.includes(q);
    const nameN = normName(st.name);
    const synHit = st.synonyms.some((s) => normName(s) === nq);
    const partial = nq.length >= 3 && (nameN.includes(nq) || st.synonyms.some((s) => normName(s).includes(nq)));
    if (!casHit && nameN !== nq && !synHit && !partial) continue;
    const score = casHit ? 200 : nameN === nq ? 180 : synHit ? 160 : 80;
    out.push({
      score,
      hit: {
        kind: 'standard',
        name: st.name,
        cas: st.cas[0] ?? null,
        botanicalName: null,
        extractForm: null,
        amendment: st.amendment,
        cat4: st.limits['4'] ?? null,
        limits: st.limits,
        constituents: [],
        limitingCat4: null,
        exact: score > 80,
      },
    });
  }

  for (const src of dataset.contributions) {
    const casHit = src.cas.includes(q);
    const nameN = normName(src.name);
    const botN = normName(src.botanicalName ?? '');
    const aliasExact = src.aliases.some((a) => normName(a) === nq);
    const partial =
      nq.length >= 3 &&
      (nameN.includes(nq) ||
        (botN && botN.includes(nq)) ||
        src.aliases.some((a) => normName(a).includes(nq)));
    if (!casHit && nameN !== nq && botN !== nq && !aliasExact && !partial) continue;
    const score = casHit ? 190 : nameN === nq || aliasExact ? 175 : botN === nq ? 150 : 75;
    out.push({
      score,
      hit: {
        kind: src.kind,
        name: src.name,
        cas: src.principalCas,
        botanicalName: src.botanicalName,
        extractForm: src.extractForm,
        amendment: src.amendment,
        cat4: src.derivedLimits['4'] ?? null,
        limits: src.derivedLimits,
        constituents: src.constituents,
        limitingCat4: src.limitingCat4,
        exact: score > 80,
      },
    });
  }

  return out
    .sort((a, b) => b.score - a.score || a.hit.name.localeCompare(b.hit.name))
    .slice(0, limit)
    .map((x) => x.hit);
}
