'use server';

import { extractText } from 'unpdf';
import { getUser } from '@/lib/db/server';
import { getT } from '@/lib/i18n';
import { lookupPubChem } from '@/lib/ai/pubchem';
import { getIfraIndex } from '@/lib/ifra';
import { findCatalogMatch, findEuAllergenByCas } from '@/lib/materials/catalog';
import { scentLabel } from '@/lib/materials/families';
import { parseDocumentText, type MaterialKind } from '@/lib/materials/pdfParse';
import { aiExtractMaterialFromPdfText, aiSuggestScentProfile } from '@/lib/materials/pdfAi';
import type { Tier } from '@/lib/types/materials';

export interface MaterialLookupHit {
  sources: ('catalog' | 'ifra' | 'allergen' | 'pubchem' | 'pdf' | 'ai')[];
  kind: MaterialKind | null;
  docType?: 'ifra' | 'sds' | 'combined' | 'unknown';
  name: string | null;
  inci: string | null;
  cas: string | null;
  supplier: string | null;
  ufi: string | null;
  density: number | null;
  family: string | null;
  note_position: Tier | null;
  strength: number | null;
  tenacity_hours: number | null;
  odor_desc: string | null;
  is_solvent: boolean;
  ifra: Record<string, number> | null;
  ifra_amendment: string | null;
  allergens: { name: string; cas: string; pct: number }[] | null;
  iupac: string | null;
  formula: string | null;
  molWeight: number | null;
}

const CAS_RE = /^\d{2,7}-\d{2}-\d$/;

/**
 * Slimme lookup op naam of CAS-nummer.
 * Combineert eigen parfumdatabank, officiële IFRA-tabel, EU-allergenenlijst en PubChem (plus optioneel AI voor geurprofiel).
 */
export async function lookupMaterial(query: string): Promise<{ ok: true; hit: MaterialLookupHit } | { ok: false }> {
  const user = await getUser();
  if (!user) return { ok: false };

  const q = String(query ?? '').trim().slice(0, 120);
  if (!q) return { ok: false };

  const { l } = await getT();
  const catalog = findCatalogMatch(q);
  const searchQuery = catalog?.cas ?? q;

  const [pubchem, ifraIndex] = await Promise.all([
    lookupPubChem(searchQuery).catch(() => null),
    getIfraIndex().catch(() => null),
  ]);

  const cas = catalog?.cas ?? (CAS_RE.test(q) ? q : pubchem?.cas ?? null);
  const sources: MaterialLookupHit['sources'] = [];

  if (catalog) sources.push('catalog');
  if (pubchem) sources.push('pubchem');

  /* IFRA-limieten ophalen uit officiële IFRA-index op CAS of genormaliseerde naam */
  let ifra: Record<string, number> | null = null;
  let ifraAmendment: string | null = null;
  if (ifraIndex) {
    const byCas = cas ? ifraIndex.byCas.get(cas) : undefined;
    const normKey = q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const byName = !byCas ? ifraIndex.byName.get(normKey) : undefined;
    const hit = byCas ?? byName;
    if (hit && Object.keys(hit.limits).length > 0) {
      ifra = hit.limits;
      ifraAmendment = hit.amendment ?? 'IFRA 51';
      sources.push('ifra');
    }
  }

  /* EU-allergeen checken op CAS */
  const euAllergen = cas ? findEuAllergenByCas(cas) : null;
  let allergens: { name: string; cas: string; pct: number }[] | null = null;
  if (euAllergen || catalog?.allergen) {
    const aName = catalog?.inci ?? euAllergen?.name ?? catalog?.name ?? q;
    if (cas) {
      allergens = [{ name: aName, cas, pct: 100 }];
      sources.push('allergen');
    }
  }

  /* Als het spul niet in onze eigen geurentabel staat, vraag evt. zachte geurkenmerken aan Gemini (nooit IFRA/allergenen!) */
  let aiScent = null;
  if (!catalog && (pubchem || cas)) {
    aiScent = await aiSuggestScentProfile(pubchem?.displayName || q, pubchem?.iupac ?? null, l).catch(() => null);
    if (aiScent && (aiScent.odorDesc || aiScent.family || aiScent.notePosition)) sources.push('ai');
  }

  if (!catalog && !pubchem && !ifra && !euAllergen) {
    return { ok: false };
  }

  const resolvedName =
    catalog?.name ??
    (!CAS_RE.test(q) ? q : pubchem?.displayName ?? euAllergen?.name ?? null);

  const rawFamily = catalog?.family ?? aiScent?.family ?? null;
  const family = rawFamily ? scentLabel(rawFamily, l) : null;

  const isNaturalOil =
    Boolean(cas && /^(?:8\d{3}|9\d{4})-\d{2}-\d$/.test(cas)) ||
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
      cas,
      supplier: null,
      ufi: null,
      density: catalog?.density ?? pubchem?.density ?? null,
      family,
      note_position: catalog?.pos ?? aiScent?.notePosition ?? null,
      strength: catalog?.strength ?? aiScent?.strength ?? null,
      tenacity_hours: catalog?.tenacity ?? null,
      odor_desc: catalog?.odor ?? aiScent?.odorDesc ?? null,
      is_solvent: Boolean(catalog?.solvent),
      ifra,
      ifra_amendment: ifraAmendment,
      allergens,
      iupac: pubchem?.iupac ?? null,
      formula: pubchem?.formula ?? null,
      molWeight: pubchem?.molWeight ?? null,
    },
  };
}

/**
 * Leest één of meerdere geüploade IFRA-certificaten / SDS-documenten (PDF) uit.
 * Ideaal voor parfumoliën (mengsels) en etherische oliën.
 */
export async function parseMaterialPdfs(
  formData: FormData,
): Promise<{ ok: true; hit: MaterialLookupHit } | { ok: false; reason: 'empty' | 'size' | 'parse' }> {
  const user = await getUser();
  if (!user) return { ok: false, reason: 'parse' };

  const rawFiles = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 3);
  if (!rawFiles.length) return { ok: false, reason: 'empty' };
  if (rawFiles.some((f) => f.size > 8 * 1024 * 1024)) return { ok: false, reason: 'size' };

  const texts: string[] = [];
  for (const file of rawFiles) {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await extractText(buf, { mergePages: true });
      const text = Array.isArray(res.text) ? res.text.join('\n') : String(res.text ?? '');
      if (text.trim()) texts.push(`--- ${file.name} ---\n${text}`);
    } catch {
      /* negeer onleesbaar PDF-deel en ga door met andere bestanden */
    }
  }

  const combinedText = texts.join('\n\n').trim();
  if (!combinedText) return { ok: false, reason: 'parse' };

  const det = parseDocumentText(combinedText);
  const aiDoc = await aiExtractMaterialFromPdfText(combinedText).catch(() => null);

  /* Combineer deterministische parser met AI-extractie (expliciete IFRA/CAS-matches blijven leidend). */
  const mergedIfra: Record<string, number> = {
    ...(aiDoc?.ifra ?? {}),
    ...det.ifra,
  };

  const allergenMap = new Map<string, { name: string; cas: string; pct: number }>();
  for (const a of [...(aiDoc?.allergens ?? []), ...det.allergens]) {
    const prev = allergenMap.get(a.cas);
    if (!prev || a.pct > prev.pct) allergenMap.set(a.cas, a);
  }
  const mergedAllergens = [...allergenMap.values()].sort((a, b) => b.pct - a.pct);

  const name = det.name ?? aiDoc?.name ?? rawFiles[0].name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  const kind = det.kind ?? aiDoc?.kind ?? (Object.keys(mergedIfra).length || mergedAllergens.length ? 'fragrance_oil' : null);

  const sources: MaterialLookupHit['sources'] = ['pdf'];
  if (Object.keys(mergedIfra).length) sources.push('ifra');
  if (mergedAllergens.length) sources.push('allergen');
  if (aiDoc) sources.push('ai');

  return {
    ok: true,
    hit: {
      sources,
      kind,
      docType: det.docType,
      name: name || null,
      inci: det.inci ?? aiDoc?.inci ?? (kind === 'fragrance_oil' ? 'PARFUM' : null),
      cas: det.cas ?? null,
      supplier: det.supplier ?? aiDoc?.supplier ?? null,
      ufi: det.ufi ?? aiDoc?.ufi ?? null,
      density: det.density ?? aiDoc?.density ?? null,
      family: null,
      note_position: null,
      strength: null,
      tenacity_hours: null,
      odor_desc: det.ufi ? `UFI: ${det.ufi}` : null,
      is_solvent: kind === 'solvent',
      ifra: Object.keys(mergedIfra).length ? mergedIfra : null,
      ifra_amendment: Object.keys(mergedIfra).length ? 'PDF' : null,
      allergens: mergedAllergens.length ? mergedAllergens : null,
      iupac: null,
      formula: null,
      molWeight: null,
    },
  };
}
