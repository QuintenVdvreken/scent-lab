'use server';

import { extractText } from 'unpdf';
import { createClient, getUser } from '@/lib/db/server';
import { aiAllowed } from '@/lib/ai/limit'; // WP-E
import { getT } from '@/lib/i18n';
import { lookupPubChem } from '@/lib/ai/pubchem';
import {
  mergeAnnexEuAllergens,
  resolveUnifiedIfra,
  searchIfra,
} from '@/lib/ifra';
import { catalogText, findCatalogMatch, findEuAllergenByCas } from '@/lib/materials/catalog';
import { SCENT_FAMILIES, scentLabel } from '@/lib/materials/families';
import {
  parseDocumentText,
  type MaterialKind,
  type ParsedConstituent,
} from '@/lib/materials/pdfParse';
import {
  aiExtractFromDescription,
  aiExtractMaterialFromPdfs,
  aiSuggestScentProfile,
} from '@/lib/materials/pdfAi';
import { extractFromDescription, inferScentProfileFromMeta } from '@/lib/materials/textExtract';
import type { Tier } from '@/lib/types/materials';

/** specification = IFRA-kwaliteitseis zonder limiet (limoneen); invalid_cas = controlecijfer klopt niet. */
export type IfraLookupStatus = 'parsed' | 'from_ifra_db' | 'from_ifra_annex' | 'no_restriction' | 'missing_cert' | 'specification' | 'invalid_cas';

export interface MaterialLookupHit {
  sources: ('catalog' | 'ifra' | 'allergen' | 'pubchem' | 'pdf' | 'ai' | 'text')[];
  kind: MaterialKind | null;
  docType?: 'ifra' | 'sds' | 'combined' | 'unknown';
  name: string | null;
  inci: string | null;
  cas: string | null;
  supplier: string | null;
  ufi: string | null;
  density: number | null;
  dilution_pct?: number | null;
  solvent?: string | null;
  family: string | null;
  note_position: Tier | null;
  strength: number | null;
  tenacity_hours: number | null;
  odor_desc: string | null;
  is_solvent: boolean;
  ifra: Record<string, number> | null;
  ifra_amendment: string | null;
  ifraStatus?: IfraLookupStatus | null;
  allergens: { name: string; cas: string; pct: number }[] | null;
  constituents?: ParsedConstituent[] | null;
  iupac: string | null;
  formula: string | null;
  molWeight: number | null;
}

/** Een stof die op je zoekwoord lijkt. Nooit vanzelf ingevuld: "mint" is geen Chenopodium oil. */
export interface NearMatch {
  name: string;
  cas: string;
}

const CAS_RE = /^\d{2,7}-\d{2}-\d$/;

/**
 * Slimme lookup op naam of CAS-nummer.
 * Combineert eigen parfumdatabank, officiële IFRA-tabel, EU-allergenenlijst en PubChem (plus optioneel AI voor geurprofiel).
 */
export async function lookupMaterial(query: string): Promise<{ ok: true; hit: MaterialLookupHit } | { ok: false; near?: NearMatch[] }> {
  const user = await getUser();
  if (!user) return { ok: false };

  const q = String(query ?? '').trim().slice(0, 120);
  if (!q) return { ok: false };

  const { l } = await getT();
  const catalog = findCatalogMatch(q);
  const candidates = catalog ? [] : searchIfra(q, 8);
  const ifraSearchHit = candidates.find((hit) => hit.exact) ?? null;
  const searchQuery = catalog?.cas ?? ifraSearchHit?.cas ?? q;

  const pubchem = await lookupPubChem(searchQuery).catch(() => null);

  const cas = catalog?.cas ?? (CAS_RE.test(q) ? q : ifraSearchHit?.cas ?? pubchem?.cas ?? null);
  const sources: MaterialLookupHit['sources'] = [];

  if (catalog) sources.push('catalog');
  if (pubchem) sources.push('pubchem');

  /* Geünificeerde IFRA 51 lookup (directe standaarden + Natural contributions + Schiff bases) */
  const unified = resolveUnifiedIfra({
    name: catalog?.name ?? ifraSearchHit?.name ?? q,
    cas,
    isSolvent: Boolean(catalog?.solvent),
  });

  let ifra: Record<string, number> | null = unified.limits;
  let ifraAmendment: string | null = unified.amendment;
  let ifraStatus: IfraLookupStatus | null = null;
  if (unified.source === 'direct_standard' && ifra) {
    ifraStatus = 'from_ifra_db';
    ifraAmendment = unified.amendment ?? 'IFRA 51';
    sources.push('ifra');
  } else if (
    (unified.source === 'annex_natural' || unified.source === 'annex_schiff' || unified.source === 'annex_fcr') &&
    ifra
  ) {
    ifraStatus = 'from_ifra_annex';
    ifraAmendment = '51-annex';
    sources.push('ifra');
  } else if (unified.source === 'no_restriction' && cas && !catalog?.solvent) {
    ifraStatus = 'no_restriction';
    ifraAmendment = 'none';
    sources.push('ifra');
  } else if (unified.source === 'specification') {
    ifraStatus = 'specification';
    ifraAmendment = unified.amendment;
    sources.push('ifra');
  } else if (unified.source === 'invalid_cas') {
    ifraStatus = 'invalid_cas';
  }

  /* EU-allergeen checken op CAS + aanvullen met officiële Annex EU-allergenen */
  const euAllergen = cas ? findEuAllergenByCas(cas) : null;
  let baseAllergens: { name: string; cas: string; pct: number }[] | null = null;
  if (euAllergen || catalog?.allergen) {
    /* Met een catalogustreffer is er altijd een naam, anders komt hij uit de EU-lijst. */
    const aName = (catalog?.inci ?? euAllergen?.name ?? catalog?.name)!;
    if (cas) baseAllergens = [{ name: aName, cas, pct: 100 }];
  }
  const allergens = unified.constituents.length
    ? mergeAnnexEuAllergens(baseAllergens, unified.constituents)
    : baseAllergens;
  if (allergens?.length) sources.push('allergen');

  const constituents: ParsedConstituent[] | null = unified.constituents.length
    ? unified.constituents.map((c) => ({
        name: c.name,
        cas: c.cas,
        pct: c.pct,
        isAllergen: Boolean(findEuAllergenByCas(c.cas)),
      }))
    : null;

  /* Als het spul niet in onze eigen geurentabel staat, vraag evt. zachte geurkenmerken aan Gemini (nooit IFRA/allergenen!) */
  let aiScent = null;
  if (!catalog && (pubchem || cas || ifraSearchHit) && (await aiAllowed(await createClient(), user.id, 'lookup')).ok) { // WP-E
    aiScent = await aiSuggestScentProfile(
      pubchem?.displayName || ifraSearchHit?.name || q,
      pubchem?.iupac ?? unified.botanicalName ?? null,
      l,
    ).catch(() => null);
    if (aiScent && (aiScent.odorDesc || aiScent.family || aiScent.notePosition)) sources.push('ai');
  }

  if (!catalog && !ifraSearchHit && !pubchem && !ifra && !euAllergen && !constituents?.length) {
    const near = candidates.flatMap((hit) => (hit.cas ? [{ name: hit.name, cas: hit.cas }] : [])).slice(0, 4);
    return { ok: false, ...(near.length > 0 && { near }) };
  }

  const text = catalog && catalogText(catalog, l === 'nl');
  const resolvedName =
    text?.name ??
    (!CAS_RE.test(q) ? (ifraSearchHit?.name ?? q) : pubchem?.displayName ?? ifraSearchHit?.name ?? euAllergen?.name ?? null);

  const rawFamily = catalog?.family ?? aiScent?.family ?? null;
  const family = rawFamily ? scentLabel(rawFamily, l) : null;

  const isNaturalOil =
    ifraSearchHit?.kind === 'natural' ||
    Boolean(cas && /^(?:8\d{3}|9\d{3,4})-\d{2}-\d$/.test(cas)) ||
    /\b(?:olie|oil|absolue|absolute|resinoïde|resinoid|extract)\b/i.test(resolvedName ?? '');

  const kind: MaterialKind | null = catalog?.solvent
    ? 'solvent'
    : isNaturalOil
      ? 'essential'
      : 'aroma';

  return {
    ok: true,
    hit: {
      sources,
      kind,
      name: resolvedName,
      inci: catalog?.inci ?? euAllergen?.name?.toUpperCase() ?? null,
      cas: cas ?? unified.matchedCas,
      supplier: null,
      ufi: null,
      density: catalog?.density ?? pubchem?.density ?? null,
      family,
      note_position: catalog?.pos ?? aiScent?.notePosition ?? null,
      strength: catalog?.strength ?? aiScent?.strength ?? null,
      tenacity_hours: catalog?.tenacity ?? null,
      odor_desc: text?.odor ?? aiScent?.odorDesc ?? null,
      is_solvent: Boolean(catalog?.solvent),
      ifra,
      ifra_amendment: ifraAmendment,
      ifraStatus,
      allergens,
      constituents,
      iupac: pubchem?.iupac ?? unified.botanicalName ?? null,
      formula: pubchem?.formula ?? null,
      molWeight: pubchem?.molWeight ?? null,
    },
  };
}

/**
 * Leest één of meerdere geüploade IFRA-certificaten / SDS-documenten (PDF) uit.
 * Combineert deterministische parsing + multimodale Gemini PDF-extractie + automatische verrijking via eigen parfumdatabank, IFRA 51 en PubChem.
 */
export async function parseMaterialPdfs(
  formData: FormData,
): Promise<{ ok: true; hit: MaterialLookupHit } | { ok: false; reason: 'empty' | 'size' | 'parse' }> {
  const user = await getUser();
  if (!user) return { ok: false, reason: 'parse' };

  const rawFiles = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3);
  if (!rawFiles.length) return { ok: false, reason: 'empty' };
  if (rawFiles.some((f) => f.size > 8 * 1024 * 1024)) return { ok: false, reason: 'size' };

  const pdfParts: { name: string; bytes: Uint8Array }[] = [];
  const texts: string[] = [];
  for (const file of rawFiles) {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      pdfParts.push({ name: file.name, bytes: buf });
      const res = await extractText(buf, { mergePages: true }).catch(() => null);
      const text = res ? (Array.isArray(res.text) ? res.text.join('\n') : String(res.text ?? '')) : '';
      if (text.trim()) texts.push(`--- ${file.name} ---\n${text}`);
    } catch {
      /* negeer onleesbaar PDF-deel en ga door met andere bestanden */
    }
  }

  const combinedText = texts.join('\n\n').trim();
  const det = combinedText ? parseDocumentText(combinedText) : null;
  const aiGate = await aiAllowed(await createClient(), user.id, 'lookup'); // WP-E: Lumen uit of limiet bereikt = alleen eigen parser
  const aiDoc = aiGate.ok ? await aiExtractMaterialFromPdfs(pdfParts, combinedText).catch(() => null) : null; // WP-E

  if (!det && !aiDoc) return { ok: false, reason: 'parse' };

  /* Combineer deterministische parser met AI-extractie (expliciete IFRA/CAS-matches blijven leidend). */
  const mergedIfra: Record<string, number> = {
    ...(aiDoc?.ifra ?? {}),
    ...(det?.ifra ?? {}),
  };

  const docCas = det?.cas ?? aiDoc?.cas ?? null;

  /* Wat letterlijk in het document staat (deterministische parser) wint; AI vult alleen ontbrekende stoffen aan. */
  const constituentMap = new Map<string, ParsedConstituent>();
  for (const row of det?.constituents ?? []) constituentMap.set(row.cas, row);
  for (const row of aiDoc?.constituents ?? []) {
    if (constituentMap.has(row.cas) || row.cas === docCas || row.pct >= 100) continue;
    const knownAllergen = findEuAllergenByCas(row.cas);
    constituentMap.set(row.cas, {
      name: knownAllergen?.name ?? row.name,
      cas: row.cas,
      pct: row.pct,
      isAllergen: row.isAllergen || Boolean(knownAllergen),
    });
  }
  const mergedConstituents = [...constituentMap.values()].sort((a, b) => b.pct - a.pct);

  let mergedAllergens: { name: string; cas: string; pct: number }[];
  if (det?.allergenSource === 'declared' && det.allergens.length) {
    mergedAllergens = [...det.allergens];
  } else {
    const allergenMap = new Map<string, { name: string; cas: string; pct: number }>();
    for (const a of det?.allergens ?? []) allergenMap.set(a.cas, a);
    for (const a of aiDoc?.allergens ?? []) {
      if (!allergenMap.has(a.cas) && a.cas !== docCas && a.pct < 100) allergenMap.set(a.cas, a);
    }
    for (const c of mergedConstituents) {
      if (c.isAllergen && !allergenMap.has(c.cas)) allergenMap.set(c.cas, { name: c.name, cas: c.cas, pct: c.pct });
    }
    mergedAllergens = [...allergenMap.values()].sort((a, b) => b.pct - a.pct);
  }

  const docType = det?.docType && det.docType !== 'unknown' ? det.docType : aiDoc?.docType ?? 'unknown';
  const cas = docCas;
  const ufi = det?.ufi ?? aiDoc?.ufi ?? null;
  const supplier = det?.supplier ?? aiDoc?.supplier ?? null;
  const name = det?.name ?? aiDoc?.name ?? rawFiles[0].name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();

  let kind: MaterialKind | null = det?.kind ?? aiDoc?.kind ?? null;
  if (!kind) {
    if (ufi || (!cas && (Object.keys(mergedIfra).length || mergedAllergens.length))) kind = 'fragrance_oil';
    else if (cas) kind = /^(?:8\d{3}|9\d{3,4})-\d{2}-\d$/.test(cas) ? 'essential' : 'aroma';
  }

  const { l } = await getT();
  const sources: MaterialLookupHit['sources'] = ['pdf'];
  if (aiDoc) sources.push('ai');

  /* Automatische verrijking via eigen catalogus, officiële IFRA 51-databank en PubChem zodra CAS of stofnaam bekend is */
  const shouldCrossEnrich = Boolean(cas) || kind !== 'fragrance_oil';
  const catalog = shouldCrossEnrich ? findCatalogMatch(cas ?? name) : undefined;
  if (catalog) sources.push('catalog');

  if (!kind && catalog) {
    kind = catalog.solvent
      ? 'solvent'
      : /^(?:8\d{3}|9\d{3,4})-\d{2}-\d$/.test(catalog.cas)
        ? 'essential'
        : 'aroma';
  }

  const resolvedCas = cas ?? (kind !== 'fragrance_oil' ? catalog?.cas ?? null : null);

  let ifra: Record<string, number> | null = Object.keys(mergedIfra).length ? mergedIfra : null;
  let ifraAmendment: string | null = ifra ? det?.ifraAmendment ?? 'PDF' : null;
  let ifraStatus: IfraLookupStatus | null = ifra ? 'parsed' : null;

  const pubchem =
    shouldCrossEnrich && (resolvedCas || name)
      ? await lookupPubChem(resolvedCas ?? name).catch(() => null)
      : null;

  if (!ifra && kind !== 'fragrance_oil' && (resolvedCas || name)) {
    const unified = resolveUnifiedIfra({
      name,
      cas: resolvedCas,
      isSolvent: kind === 'solvent' || Boolean(catalog?.solvent),
      materialType: kind === 'essential' ? 'essential oil' : null,
    });
    if (unified.source === 'direct_standard' && unified.limits) {
      ifra = unified.limits;
      ifraAmendment = unified.amendment ?? 'IFRA 51';
      ifraStatus = 'from_ifra_db';
      sources.push('ifra');
    } else if (
      (unified.source === 'annex_natural' || unified.source === 'annex_schiff' || unified.source === 'annex_fcr') &&
      unified.limits
    ) {
      ifra = unified.limits;
      ifraAmendment = '51-annex';
      ifraStatus = 'from_ifra_annex';
      sources.push('ifra');
    } else if (unified.source === 'no_restriction' && resolvedCas && kind !== 'solvent') {
      ifraAmendment = 'none';
      ifraStatus = 'no_restriction';
      sources.push('ifra');
    } else if (unified.source === 'specification') {
      ifraStatus = 'specification';
      ifraAmendment = unified.amendment;
      sources.push('ifra');
    } else if (unified.source === 'invalid_cas') {
      ifraStatus = 'invalid_cas';
    }
  } else if (ifra) {
    sources.push('ifra');
  }

  if (!ifraStatus && kind === 'fragrance_oil' && docType === 'sds') {
    ifraStatus = 'missing_cert';
  }

  /* Als enkelvoudige stof zelf EU-allergeen is (bijv. pure Linalool SDS), voeg ook toe als nog leeg */
  if (mergedAllergens.length === 0 && resolvedCas && kind !== 'fragrance_oil') {
    const selfAllergen = findEuAllergenByCas(resolvedCas);
    if (selfAllergen) {
      mergedAllergens.push({ name: catalog?.inci ?? selfAllergen.name, cas: resolvedCas, pct: 100 });
    }
  }
  if (mergedAllergens.length) sources.push('allergen');
  if (pubchem) sources.push('pubchem');

  let aiScent = null;
  const inferred = inferScentProfileFromMeta(name || catalog?.name || null, mergedConstituents, l);
  if (aiGate.ok && !catalog && (resolvedCas || pubchem || (name && mergedConstituents.length > 0))) { // WP-E
    const scentQuery = mergedConstituents.length
      ? `${name || ''} (contains: ${mergedConstituents.slice(0, 6).map((c) => c.name).join(', ')})`
      : name || pubchem?.displayName || '';
    aiScent = await aiSuggestScentProfile(scentQuery, det?.iupac ?? pubchem?.iupac ?? null, l).catch(() => null);
    if (aiScent && (aiScent.odorDesc || aiScent.family || aiScent.notePosition) && !sources.includes('ai')) {
      sources.push('ai');
    }
  }

  const odorFamily =
    det?.odor
      ?.split(/[,;/]+/)
      .map((w) => w.trim().toLowerCase())
      .map((w) => SCENT_FAMILIES.find((f) => f.en.toLowerCase() === w || f.nl.toLowerCase() === w || f.key === w)?.key)
      .find(Boolean) ?? null;
  const rawFamily = catalog?.family ?? odorFamily ?? aiScent?.family ?? inferred.family ?? null;
  const family = rawFamily ? scentLabel(rawFamily, l) : null;

  return {
    ok: true,
    hit: {
      sources,
      kind,
      docType,
      name: name || catalog?.name || null,
      inci:
        det?.inci ??
        aiDoc?.inci ??
        catalog?.inci ??
        (kind === 'fragrance_oil' ? 'PARFUM' : resolvedCas ? findEuAllergenByCas(resolvedCas)?.name?.toUpperCase() ?? null : null),
      cas: resolvedCas,
      supplier,
      ufi,
      density: det?.density ?? aiDoc?.density ?? catalog?.density ?? pubchem?.density ?? null,
      family,
      note_position: catalog?.pos ?? aiScent?.notePosition ?? inferred.note_position ?? null,
      strength: catalog?.strength ?? aiScent?.strength ?? inferred.strength ?? null,
      tenacity_hours: catalog?.tenacity ?? null,
      odor_desc: det?.odor ?? catalog?.odor ?? aiScent?.odorDesc ?? inferred.odor_desc ?? null,
      is_solvent: kind === 'solvent' || Boolean(catalog?.solvent),
      ifra,
      ifra_amendment: ifraAmendment,
      ifraStatus,
      allergens: mergedAllergens.length ? mergedAllergens : null,
      constituents: mergedConstituents.length ? mergedConstituents : null,
      iupac: det?.iupac ?? aiDoc?.iupac ?? pubchem?.iupac ?? null,
      formula: det?.formula ?? aiDoc?.formula ?? pubchem?.formula ?? null,
      molWeight: pubchem?.molWeight ?? null,
    },
  };
}

/**
 * Haalt snel geurprofiel, dichtheid, verdunning, leverancier en evt. IFRA/allergenen uit een productomschrijving.
 * Werkt eerst met een lichte deterministische tekstparser en vult optioneel aan via Gemini.
 */
export async function analyzeMaterialDescription(
  description: string,
  contextName?: string | null,
): Promise<{ ok: true; hit: MaterialLookupHit } | { ok: false }> {
  const user = await getUser();
  if (!user) return { ok: false };

  const text = String(description ?? '').trim().slice(0, 8000);
  if (text.length < 4) return { ok: false };

  const { l } = await getT();
  const det = extractFromDescription(text, l);
  const aiGate = await aiAllowed(await createClient(), user.id, 'lookup'); // WP-E
  const ai = aiGate.ok ? await aiExtractFromDescription(text, contextName?.trim() || det.name, l).catch(() => null) : null; // WP-E

  const sources: MaterialLookupHit['sources'] = ['text'];
  if (ai) sources.push('ai');

  const mergedIfra: Record<string, number> = {
    ...(ai?.ifra ?? {}),
    ...det.ifra,
  };
  const cas = det.cas ?? ai?.cas ?? null;
  const catalog = cas ? findCatalogMatch(cas) : undefined;
  if (catalog) sources.push('catalog');

  let ifra: Record<string, number> | null = Object.keys(mergedIfra).length ? mergedIfra : null;
  let ifraAmendment: string | null = ifra ? 'Tekst' : null;
  let ifraStatus: IfraLookupStatus | null = ifra ? 'parsed' : null;

  if (!ifra && (cas || contextName || det.name)) {
    const unified = resolveUnifiedIfra({
      name: contextName?.trim() || det.name || catalog?.name || '',
      cas,
      isSolvent: det.kind === 'solvent' || ai?.kind === 'solvent',
      materialType: det.kind === 'essential' || ai?.kind === 'essential' ? 'essential oil' : null,
    });
    if (unified.source === 'direct_standard' && unified.limits) {
      ifra = unified.limits;
      ifraAmendment = unified.amendment ?? 'IFRA 51';
      ifraStatus = 'from_ifra_db';
      sources.push('ifra');
    } else if (
      (unified.source === 'annex_natural' || unified.source === 'annex_schiff' || unified.source === 'annex_fcr') &&
      unified.limits
    ) {
      ifra = unified.limits;
      ifraAmendment = '51-annex';
      ifraStatus = 'from_ifra_annex';
      sources.push('ifra');
    } else if (unified.source === 'no_restriction' && cas) {
      ifraAmendment = 'none';
      ifraStatus = 'no_restriction';
      sources.push('ifra');
    } else if (unified.source === 'specification') {
      ifraStatus = 'specification';
      ifraAmendment = unified.amendment;
      sources.push('ifra');
    } else if (unified.source === 'invalid_cas') {
      ifraStatus = 'invalid_cas';
    }
  } else if (ifra) {
    sources.push('ifra');
  }

  const rawFamily = ai?.family ?? det.family ?? catalog?.family ?? null;
  const family = rawFamily ? scentLabel(rawFamily, l) : null;
  const kind = det.kind ?? ai?.kind ?? null;

  return {
    ok: true,
    hit: {
      sources,
      kind,
      name: det.name ?? ai?.name ?? null,
      inci: det.inci ?? catalog?.inci ?? null,
      cas,
      supplier: det.supplier ?? ai?.supplier ?? null,
      ufi: null,
      density: det.density ?? ai?.density ?? catalog?.density ?? null,
      dilution_pct: det.dilution_pct ?? null,
      solvent: det.solvent ?? null,
      family,
      note_position: ai?.notePosition ?? det.note_position ?? catalog?.pos ?? null,
      strength: ai?.strength ?? det.strength ?? catalog?.strength ?? null,
      tenacity_hours: det.tenacity_hours ?? ai?.tenacityHours ?? catalog?.tenacity ?? null,
      odor_desc: ai?.odorDesc ?? det.odor_desc ?? catalog?.odor ?? null,
      is_solvent: kind === 'solvent',
      ifra,
      ifra_amendment: ifraAmendment,
      ifraStatus,
      allergens: det.allergens.length ? det.allergens : null,
      constituents: null,
      iupac: null,
      formula: null,
      molWeight: null,
    },
  };
}
