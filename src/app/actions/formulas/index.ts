'use server';
import { redirect } from 'next/navigation';
import { HEX_RE, NOTE_KINDS, NOTE_SOURCES, QUESTION_KEYS, cleanUrl } from '@/lib/formulas/ideaBoard';
import { PCT_RANGE, PRODUCT_KINDS, carrierKind } from '@/lib/formulas/product';
import { MAX_MEDIA_BYTES, MEDIA_BUCKET, MEDIA_TYPES, mediaPath, ownsMediaPath } from '@/lib/media/paths';
import { ideaName } from '@/lib/formulas/ideaName';
import { cleanTags, materialsHaveTags } from '@/lib/materials/tags';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { getT } from '@/lib/i18n';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import { STARTER, starterRows } from '@/lib/materials/starter';
import {
  computeMergedMaterialPatch,
  materialDupKey,
  normalizeCasKey,
} from '@/lib/materials/duplicates';
import { BATCH_MODULES, STAGES, parseIdeaConfig, parseStageModules, parseStages } from '@/lib/batches/calc';
import {
  IFRA_CATS,
  num,
  parseAllergens,
  parseCsv,
  parseIfra,
  parseIfraStandardsCsv,
  parseMaterialEntries,
  allergenFromRow,
  STARTER_ALLERGENS,
  type CsvTargetField,
  type IfraStandardRow,
} from '@/lib/materials';
import {
  loadIfraOverviewBytes,
  mergeAnnexEuAllergens,
  resolveUnifiedIfra,
} from '@/lib/ifra';
import { ifraLimitsByCas, normName, parseIfraOverview } from '@/lib/ifra/table';
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const refresh = () => revalidatePath('/app', 'layout');

export type CsvIfraPreviewStatus =
  | 'restricted'
  | 'annex_natural'
  | 'annex_schiff'
  | 'annex_fcr'
  | 'no_limit'
  | 'check_fcr'
  | 'check_natural'
  | 'check_schiff'
  | 'specification'
  | 'invalid_cas'
  | 'unknown';

export interface CsvIfraPreviewItem {
  status: CsvIfraPreviewStatus;
  cat4: number | null;
  amendment: string | null;
  isIndicative: boolean;
  matchedName: string | null;
  limitingLabel: string | null;
  annexCount: number;
  euAllergenCount: number;
}

async function enrichRowsWithIfra<
  T extends {
    name: string;
    cas?: string | null;
    is_solvent?: boolean;
    ifra?: Record<string, number> | null;
    ifra_amendment?: string | null;
    allergens?: { name: string; cas: string; pct: number }[] | null;
  },
>(rows: T[], materialTypes?: (string | null | undefined)[]): Promise<{ rows: T[]; matched: number; annexMatched: number; needsReview: number }> {
  let matched = 0;
  let annexMatched = 0;
  let needsReview = 0;
  const enriched = rows.map((r, i) => {
    const res = resolveUnifiedIfra({
      name: r.name,
      cas: r.cas,
      isSolvent: r.is_solvent,
      materialType: materialTypes?.[i],
      existingLimits: r.ifra,
      existingAmendment: r.ifra_amendment,
    });
    const nextAllergens = res.constituents.length
      ? mergeAnnexEuAllergens(r.allergens, res.constituents)
      : r.allergens ?? null;

    if (res.source === 'direct_standard' && res.limits) {
      matched += 1;
      return { ...r, cas: r.cas || res.matchedCas, ifra: res.limits, ifra_amendment: res.amendment, allergens: nextAllergens };
    }
    if ((res.source === 'annex_natural' || res.source === 'annex_schiff' || res.source === 'annex_fcr') && res.limits) {
      annexMatched += 1;
      return { ...r, cas: r.cas || res.matchedCas, ifra: res.limits, ifra_amendment: res.amendment, allergens: nextAllergens };
    }
    if (res.source === 'no_restriction') {
      return { ...r, cas: r.cas || res.matchedCas, ifra: null, ifra_amendment: 'none', allergens: nextAllergens };
    }
    if (res.source === 'check_fcr' || res.source === 'check_natural' || res.source === 'check_schiff' || res.source === 'invalid_cas' || res.source === 'unknown') {
      needsReview += 1;
      return { ...r, ifra_amendment: r.ifra_amendment ?? null, allergens: nextAllergens };
    }
    return { ...r, ifra_amendment: r.ifra_amendment ?? res.amendment ?? null, allergens: nextAllergens };
  });
  return { rows: enriched, matched, annexMatched, needsReview };
}

const PreviewIfraSchema = z.array(
  z.object({
    name: z.string().max(160),
    cas: z.string().max(32).nullable().optional(),
    isSolvent: z.boolean().optional(),
    materialType: z.string().max(80).nullable().optional(),
    cat4Override: z.number().min(0).max(100).nullable().optional(),
    existingAllergenCas: z.array(z.string().max(32)).max(60).optional(),
  }),
).max(250);

/** Haalt IFRA 51-status, Cat. 4-limiet (Overview + Annex) en EU-allergenen op voor een live CSV-voorbeeld. */
export async function previewCsvIfra(
  items: z.input<typeof PreviewIfraSchema>,
): Promise<CsvIfraPreviewItem[]> {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return [];
  const parsed = PreviewIfraSchema.safeParse(items);
  if (!parsed.success) return [];

  return parsed.data.map((item) => {
    const existingList = (item.existingAllergenCas ?? []).map((cas) => ({ name: cas, cas, pct: 100 }));
    if (item.cat4Override != null) {
      const res = resolveUnifiedIfra({
        name: item.name,
        cas: item.cas ?? null,
        isSolvent: Boolean(item.isSolvent),
        materialType: item.materialType,
        existingLimits: { '4': item.cat4Override },
        existingAmendment: 'CSV',
      });
      const merged = mergeAnnexEuAllergens(existingList, res.constituents);
      return {
        status: 'restricted',
        cat4: item.cat4Override,
        amendment: 'CSV',
        isIndicative: false,
        matchedName: res.matchedName,
        limitingLabel: null,
        annexCount: res.constituents.length,
        euAllergenCount: merged?.length ?? existingList.length,
      };
    }

    const res = resolveUnifiedIfra({
      name: item.name,
      cas: item.cas ?? null,
      isSolvent: Boolean(item.isSolvent),
      materialType: item.materialType,
    });
    const merged = mergeAnnexEuAllergens(existingList, res.constituents);
    const statusMap: Record<typeof res.source, CsvIfraPreviewStatus> = {
      existing: 'restricted',
      direct_standard: 'restricted',
      annex_natural: 'annex_natural',
      annex_schiff: 'annex_schiff',
      annex_fcr: 'annex_fcr',
      no_restriction: 'no_limit',
      check_fcr: 'check_fcr',
      check_schiff: 'check_schiff',
      check_natural: 'check_natural',
      specification: 'specification',
      invalid_cas: 'invalid_cas',
      unknown: 'unknown',
    };
    const limitingLabel = res.limitingCat4
      ? `${res.limitingCat4.name} ${res.limitingCat4.pct}%`
      : null;

    return {
      status: statusMap[res.source],
      cat4: res.limits?.['4'] ?? null,
      amendment: res.amendment,
      isIndicative: res.isIndicative,
      matchedName: res.matchedName,
      limitingLabel,
      annexCount: res.constituents.length,
      euAllergenCount: merged?.length ?? existingList.length,
    };
  });
}

export interface MatState {
  errors?: Record<string, string>;
  error?: string;
  duplicate?: { id: string; name: string; cas: string | null };
  /** Alleen bij then=stay of then=open: welke grondstof net bewaard is. */
  saved?: { id: string; name: string };
}

export async function saveMaterial(_: MatState, fd: FormData): Promise<MatState> {
  const { t } = await getT(); const s = await auth(); const errors: Record<string, string> = {};
  const txt = (k: string) => String(fd.get(k) ?? '').trim() || null;
  const numF = (k: string, min = 0, max = 1e9) => { const raw = String(fd.get(k) ?? '').trim(); if (!raw) return null; const n = num(raw); if (n == null || n < min || n > max) { errors[k] = t('errMatNum'); return null; } return n; };
  const name = String(fd.get('name') ?? '').trim(); if (!name) errors.name = t('errMatName');
  const dilRaw = String(fd.get('dilution_pct') ?? '100').trim(); const dil = num(dilRaw) ?? 100; if (!(dil > 0 && dil <= 100)) errors.dilution_pct = t('errMatPct');
  const price = numF('price'), pack = numF('pack_g'), density = numF('density', 0.01, 5), tenacity = numF('tenacity_hours', 0, 1000), lowStockG = numF('low_stock_g', 0, 1e9);
  if (Object.keys(errors).length) return { errors };
  const st = num(String(fd.get('strength') ?? ''));
  const pos = String(fd.get('note_position') ?? '');
  const rawRow = {
    name: name.slice(0, 160), inci: txt('inci'), cas: txt('cas'), supplier_name: txt('supplier_name'), parent_id: txt('parent_id'), dilution_pct: dil, solvent: txt('solvent'), is_solvent: fd.get('is_solvent') === 'on',
    price, pack_g: pack, density, odor_desc: txt('odor_desc'), family: txt('family'), note_position: ['top', 'heart', 'base'].includes(pos) ? pos : null, tenacity_hours: tenacity,
    strength: st && st >= 1 && st <= 4 ? Math.round(st) : null, ifra: parseIfra(String(fd.get('ifra') ?? '')), ifra_amendment: txt('ifra_amendment'), allergens: parseAllergens(String(fd.get('allergens') ?? '')),
    low_stock_g: lowStockG,
  };
  const [row] = (await enrichRowsWithIfra([rawRow])).rows;
  const uuid = z.string().uuid();
  const id = String(fd.get('id') ?? '').trim();
  const mergeInto = String(fd.get('merge_into') ?? '').trim();
  let savedName = row.name;

  if (id) {
    /* Bewerken: nooit een nieuwe rij maken. Raakt de update niets, meld dit expliciet. */
    if (!uuid.safeParse(id).success) return { error: t('errSave') };
    const { data: hit, error } = await s.from('materials').update(row).eq('id', id).select('id');
    if (error || !hit?.length) return { error: t('errSave') };
  } else if (mergeInto) {
    /* Gebruiker koos bij een dubbel-melding om de bestaande grondstof direct aan te vullen. */
    if (!uuid.safeParse(mergeInto).success) return { error: t('errSave') };
    const { data: existingRow, error: fetchErr } = await s
      .from('materials')
      .select(MATERIAL_COLS)
      .eq('id', mergeInto)
      .single();
    if (fetchErr || !existingRow) return { error: t('errSave') };
    const target = existingRow as unknown as MaterialRow;
    const patch = computeMergedMaterialPatch(target, row as Partial<MaterialRow>, { preferIncomingSafety: true });
    if (Object.keys(patch).length) {
      const { data: hit, error } = await s.from('materials').update(patch).eq('id', mergeInto).select('id');
      if (error || !hit?.length) return { error: t('errSave') };
    }
    savedName = target.name;
  } else {
    /* Nieuw: eerst checken op zelfde CAS of genormaliseerde naam, tenzij de gebruiker bewust forceert. */
    if (!row.parent_id && fd.get('force') !== '1') {
      const { data: all } = await s.from('materials').select('id,name,cas').is('parent_id', null);
      const key = materialDupKey(row.name);
      const cas = normalizeCasKey(row.cas);
      const same = (all ?? []).find(
        (m) =>
          (cas && normalizeCasKey(m.cas as string | null) === cas) ||
          (key && materialDupKey(m.name as string) === key),
      );
      if (same) {
        return {
          duplicate: {
            id: same.id as string,
            name: same.name as string,
            cas: (same.cas as string | null) ?? null,
          },
        };
      }
    }
    /* Vaste id per formuliersessie: dubbele klik of netwerk-retry schrijft nooit twee rijen. */
    const newId = String(fd.get('new_id') ?? '').trim();
    const hasNewId = uuid.safeParse(newId).success;
    const withId = hasNewId ? { ...row, id: newId } : row;
    const { error } = await s.from('materials').insert(withId);
    if (error) {
      if (error.code === '23505' && hasNewId) {
        const { data: already } = await s.from('materials').select('id').eq('id', newId).maybeSingle();
        if (!already) return { error: t('errSave') };
      } else {
        return { error: t('errSave') };
      }
    }
  }
  /* Tags apart: zo werkt bewaren ook op een database zonder de tags-kolom (migratie 0010). */
  if (fd.has('tags') && (await materialsHaveTags(s))) {
    const newId = String(fd.get('new_id') ?? '').trim();
    const target = id || mergeInto || (uuid.safeParse(newId).success ? newId : '');
    const tags = cleanTags(String(fd.get('tags')));
    if (target) {
      if (mergeInto && !id) {
        const { data: cur } = await s.from('materials').select('tags').eq('id', target).single();
        await s.from('materials').update({ tags: cleanTags([...(((cur?.tags as string[] | null) ?? [])), ...tags]) }).eq('id', target);
      } else {
        await s.from('materials').update({ tags }).eq('id', target);
      }
    }
  }
  refresh();
  /* Vanuit het paneel: geef terug wat bewaard is; het paneel beslist zelf waarheen. */
  const then = String(fd.get('then') ?? '');
  if (then === 'stay' || then === 'open') {
    const newId = String(fd.get('new_id') ?? '').trim();
    const savedId = id || mergeInto || (uuid.safeParse(newId).success ? newId : '');
    if (savedId) return { saved: { id: savedId, name: savedName } };
  }
  const returnTo = String(fd.get('return_to') ?? '').trim();
  /* Alleen paden binnen de app; '/app/' sluit '//host' al uit. */
  if (returnTo.startsWith('/app/')) {
    const sep = returnTo.includes('?') ? '&' : '?';
    redirect(`${returnTo}${sep}saved=${encodeURIComponent(savedName)}`);
  }
  redirect(`/app/materials?saved=${encodeURIComponent(savedName)}`);
}
export async function deleteMaterial(id: string) { const s = await auth(); const { error } = await s.from('materials').delete().eq('id', id); refresh(); return { ok: !error, inUse: error?.code === '23503' }; }
export async function restoreMaterial(row: MaterialRow) { const s = await auth(); const { error } = await s.from('materials').insert(row); refresh(); return { ok: !error }; }

/**
 * Voegt een dubbele grondstof samen in `keepId`:
 * - vult lege velden aan en kiest de sterkste IFRA-bron (direct/PDF > 51-annex > none > leeg)
 * - voegt allergenen per CAS samen zonder verlies
 * - verplaatst voorraadloten, formuleregels, batchregels, documenten en verdunningen
 * - verwijdert pas daarna `dropId`
 */
export async function mergeMaterials(keepId: string, dropId: string): Promise<{ ok: boolean; error?: string }> {
  const s = await auth();
  const uuid = z.string().uuid();
  if (!uuid.safeParse(keepId).success || !uuid.safeParse(dropId).success || keepId === dropId) {
    return { ok: false, error: 'invalid' };
  }
  const { data: rows } = await s.from('materials').select(MATERIAL_COLS).in('id', [keepId, dropId]);
  const keep = rows?.find((r) => r.id === keepId) as unknown as MaterialRow | undefined;
  const drop = rows?.find((r) => r.id === dropId) as unknown as MaterialRow | undefined;
  if (!keep || !drop) return { ok: false, error: 'missing' };
  if (keep.parent_id === drop.id) return { ok: false, error: 'parent' };

  const patch = computeMergedMaterialPatch(keep, drop);
  if (Object.keys(patch).length) {
    const { data: hit, error } = await s.from('materials').update(patch).eq('id', keepId).select('id');
    if (error || !hit?.length) return { ok: false, error: 'fill' };
  }

  for (const tableName of ['material_lots', 'formula_items', 'batch_items'] as const) {
    const { error } = await s.from(tableName).update({ material_id: keepId }).eq('material_id', dropId);
    if (error) return { ok: false, error: tableName };
  }

  /* Documenten veilig verplaatsen: tabel kan ontbreken op oudere DB's, en zonder UPDATE-policy mogen docs niet via cascade verdwijnen. */
  const { data: docs, error: docCheckErr } = await s
    .from('material_documents')
    .select('id')
    .eq('material_id', dropId);
  const docsMissingTable = docCheckErr && (docCheckErr.code === '42P01' || docCheckErr.code === 'PGRST205');
  if (docCheckErr && !docsMissingTable) {
    return { ok: false, error: 'material_documents' };
  }
  if (!docsMissingTable && docs && docs.length > 0) {
    const { data: movedDocs, error: docMoveErr } = await s
      .from('material_documents')
      .update({ material_id: keepId })
      .eq('material_id', dropId)
      .select('id');
    if (docMoveErr || (movedDocs?.length ?? 0) < docs.length) {
      return { ok: false, error: 'material_documents_rls' };
    }
  }

  const { error: childErr } = await s.from('materials').update({ parent_id: keepId }).eq('parent_id', dropId);
  if (childErr) return { ok: false, error: 'children' };

  const { error: delErr } = await s.from('materials').delete().eq('id', dropId);
  if (delErr) return { ok: false, error: 'delete' };

  refresh();
  return { ok: true };
}
export async function makeDilution(id: string, pct: number): Promise<{ ok: boolean; name?: string }> {
  const s = await auth(); if (!(pct > 0 && pct < 100)) return { ok: false };
  const { data } = await s.from('materials').select(MATERIAL_COLS).eq('id', id).single();
  const m = data as unknown as MaterialRow | null; if (!m || m.parent_id) return { ok: false };
  const solvent = m.solvent || 'ethanol', name = `${m.name} ${pct}% in ${solvent}`.slice(0, 160);
  const { error } = await s.from('materials').insert({ name, parent_id: m.id, dilution_pct: pct, solvent, supplier_name: m.supplier_name });
  refresh(); return { ok: !error, name };
}
export async function importMaterials(
  text: string,
  options?: { mapping?: CsvTargetField[]; skipDuplicates?: boolean; autoEnrich?: boolean },
): Promise<
  | { n: number; s: number; lots: number; ifraMatched: number; annexMatched: number; catalogMatched: number; needsReview: number }
  | { error: true }
> {
  const s = await auth();
  const autoEnrich = options?.autoEnrich !== false;
  const parsed = parseMaterialEntries(
    String(text).slice(0, 2_000_000),
    options?.mapping,
    { autoEnrich },
  ).slice(0, 2000);
  if (!parsed.length) return { error: true };

  let candidates = parsed;
  let skipped = 0;

  if (options?.skipDuplicates !== false) {
    const { data: existing } = await s.from('materials').select('cas,name').is('parent_id', null);
    const haveCas = new Set((existing ?? []).map((r) => normalizeCasKey(r.cas as string | null)).filter(Boolean));
    const haveName = new Set((existing ?? []).map((r) => materialDupKey(r.name as string)).filter(Boolean));
    const filtered: typeof parsed = [];
    for (const item of parsed) {
      const cas = normalizeCasKey(item.material.cas);
      const nameKey = materialDupKey(item.material.name);
      if ((cas && haveCas.has(cas)) || (nameKey && haveName.has(nameKey))) {
        skipped += 1;
        continue;
      }
      if (cas) haveCas.add(cas);
      if (nameKey) haveName.add(nameKey);
      filtered.push(item);
    }
    candidates = filtered;
  }

  if (!candidates.length) {
    return { n: 0, s: skipped, lots: 0, ifraMatched: 0, annexMatched: 0, catalogMatched: 0, needsReview: 0 };
  }

  const catalogMatched = candidates.filter((c) => c.catalogMatched).length;
  let enrichedMaterials = candidates.map((item) => item.material);
  let ifraMatched = 0;
  let annexMatched = 0;
  let needsReview = 0;

  if (autoEnrich) {
    const res = await enrichRowsWithIfra(
      enrichedMaterials,
      candidates.map((item) => item.materialType),
    );
    enrichedMaterials = res.rows;
    ifraMatched = res.matched;
    annexMatched = res.annexMatched;
    needsReview = res.needsReview;
  }

  let insertedCount = 0;
  let lotsCount = 0;
  for (let i = 0; i < enrichedMaterials.length; i += 200) {
    const chunkMaterials = enrichedMaterials.slice(i, i + 200);
    const chunkCandidates = candidates.slice(i, i + 200);
    const { data: insertedRows, error } = await s.from('materials').insert(chunkMaterials).select('id');
    if (error) return { error: true };
    insertedCount += insertedRows?.length ?? chunkMaterials.length;

    if (insertedRows?.length) {
      const lotsToInsert = insertedRows
        .map((row, idx) => {
          const entry = chunkCandidates[idx];
          if (!entry?.stockG || entry.stockG <= 0) return null;
          return {
            material_id: row.id as string,
            qty_g: Math.round(entry.stockG * 1000) / 1000,
            lot_code: entry.lotCode || null,
          };
        })
        .filter((lot): lot is NonNullable<typeof lot> => lot !== null);

      if (lotsToInsert.length) {
        const { error: lotErr } = await s.from('material_lots').insert(lotsToInsert);
        if (!lotErr) lotsCount += lotsToInsert.length;
      }
    }
  }

  refresh();
  return { n: insertedCount, s: skipped, lots: lotsCount, ifraMatched, annexMatched, catalogMatched, needsReview };
}
export async function loadStarterAllergens(): Promise<{ n: number }> {
  const s = await auth(); await s.from('allergen_refs').upsert(STARTER_ALLERGENS.map(([inci, cas]) => ({ inci, cas })), { onConflict: 'user_id,cas' }); refresh(); return { n: STARTER_ALLERGENS.length };
}
export async function importAllergens(text: string): Promise<{ n: number } | { error: true }> {
  const s = await auth(); const rows = parseCsv(String(text).slice(0, 500_000)).map(allergenFromRow).filter((x): x is NonNullable<typeof x> => !!x).slice(0, 500);
  if (!rows.length) return { error: true };
  const { error } = await s.from('allergen_refs').upsert(rows, { onConflict: 'user_id,cas' }); if (error) return { error: true };
  refresh(); return { n: rows.length };
}

export type FormulaState = { ok: true; id: string } | { ok?: false; errors?: { code?: string; name?: string }; error?: string };
/** Korte code uit de naam, zodat je er zelf geen hoeft te verzinnen. */
const autoCode = (name: string) => {
  const s = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (s.slice(0, 5) || 'FORM').padEnd(2, 'X');
};
export async function createFormula(_: FormulaState, fd: FormData): Promise<FormulaState> {
  const { t } = await getT(); const s = await auth();
  const rawCode = String(fd.get('code') ?? '').trim().toUpperCase();
  const scent = String(fd.get('scent') ?? '').trim();
  const inspiration = String(fd.get('inspiration') ?? '').trim().slice(0, 2000);
  /* Zonder naam nemen we de eerste woorden van je tekst: een idee mag nooit stranden op een titel. */
  const name = String(fd.get('name') ?? '').trim() || scent || ideaName(inspiration);
  const errors: { code?: string; name?: string } = {};
  if (rawCode && !/^[A-Z0-9]{2,8}$/.test(rawCode)) errors.code = t('errFCode'); if (!name) errors.name = t('kIdeaEmpty');
  if (errors.code || errors.name) return { errors };
  const { data: prof } = await s.from('profiles').select('ifra_category,solvent').single();
  const base = rawCode || autoCode(name);
  /* Zonder eigen code zoeken we zelf een vrije; met eigen code blijft een botsing een fout. */
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = attempt === 0 ? base : `${base.slice(0, 6)}${attempt + 1}`.slice(0, 8);
    const { data: f, error } = await s.from('formulas').insert({ code, name: name.slice(0, 120) }).select('id').single();
    if (error?.code === '23505') { if (rawCode) return { errors: { code: t('errFExists') } }; continue; }
    if (error || !f) return { error: t('kIdeaError') };
    const { error: e2 } = await s.from('formula_versions').insert({ formula_id: f.id, version: 1, ifra_category: prof?.ifra_category ?? '4', solvent: prof?.solvent ?? null, notes: inspiration || null });
    if (e2) {
      /* Geen half idee laten staan: anders krijg je er bij opnieuw proberen twee. */
      await s.from('formulas').delete().eq('id', f.id);
      return { error: t('kIdeaError') };
    }
    refresh();
    /* Het scherm navigeert zelf: zo weet het wanneer het venster dicht mag. */
    return { ok: true, id: String(f.id) };
  }
  return { errors: { code: t('errFExists') } };
}
const Product = z.object({ kind: z.enum(PRODUCT_KINDS), pct: z.number().min(PCT_RANGE[0]).max(PCT_RANGE[1]), carrierId: z.string().uuid().nullable() });
const Save = z.object({ notes: z.string().max(2000), ifra_category: z.enum(IFRA_CATS as [string, ...string[]]), items: z.array(z.object({ material_id: z.string().uuid(), grams: z.number().min(0).max(1_000_000), flag: z.enum(['strong', 'weak']).nullable() })).max(80), product: Product.optional() });
/** Bewaart het concentraat van een versie, en wat het wordt: soort, concentratie en drager. */
export async function saveVersion(versionId: string, payload: z.input<typeof Save>): Promise<{ ok: boolean; locked?: boolean }> {
  const s = await auth(); const p = Save.safeParse(payload); if (!p.success || !z.string().uuid().safeParse(versionId).success) return { ok: false };
  /* Een goedgekeurde of gewogen versie ligt vast: maak een nieuwe versie om te wijzigen. */
  if ((await versionLock(s, versionId)).lockedAt) return { ok: false, locked: true };
  const items = p.data.items.map((i, position) => ({ ...i, grams: Math.round(i.grams * 1000) / 1000, position, flag: i.flag ?? '' }));
  const { error } = await s.rpc('replace_formula_items', { p_version: versionId, p_notes: p.data.notes, p_ifra: p.data.ifra_category, p_items: items });
  if (error) return { ok: false };
  if (p.data.product) {
    const { kind, pct, carrierId } = p.data.product;
    const { error: e2 } = await s.from('formula_versions').update({ target_concentrate_pct: Math.round(pct * 10) / 10, product_kind: kind, solvent: carrierId }).eq('id', versionId);
    if (e2) return { ok: false };
  }
  refresh(); return { ok: true };
}

/** Zet parfumalcohol in je grondstoffen als je die nog niet had, zodat een spray een drager heeft. */
export async function ensureAlcohol(): Promise<{ ok: boolean; id?: string; name?: string }> {
  const s = await auth();
  const { data: have } = await s.from('materials').select('id,name,is_solvent').eq('is_solvent', true);
  const hit = (have ?? []).find((m) => carrierKind(String(m.name)) === 'spray');
  if (hit) return { ok: true, id: String(hit.id), name: String(hit.name) };
  const row = starterRows().find((r) => r.cas === '64-17-5');
  /* v8 ignore next -- data: the starter library always contains ethanol (64-17-5) today */
  if (!row) return { ok: false };
  const { data, error } = await s.from('materials').insert(row).select('id,name').single();
  if (error || !data) return { ok: false };
  refresh(); return { ok: true, id: String(data.id), name: String(data.name) };
}
/** Slot van een versie (migratie 0017). Zonder die kolom is niets vergrendeld. */
async function versionLock(s: Awaited<ReturnType<typeof auth>>, versionId: string): Promise<{ lockedAt: string | null; reason: 'approved' | 'batch' | null }> {
  const { data, error } = await s.from('formula_versions').select('locked_at,locked_reason').eq('id', versionId).maybeSingle();
  if (error || !data) return { lockedAt: null, reason: null };
  const row = data as { locked_at: string | null; locked_reason: string | null };
  return { lockedAt: row.locked_at, reason: row.locked_reason === 'approved' || row.locked_reason === 'batch' ? row.locked_reason : null };
}

/** Voor de editor: is deze versie vergrendeld, en is dit de eerste batch van het idee? */
export async function labVersionState(versionId: string): Promise<{ lockedAt: string | null; reason: 'approved' | 'batch' | null; firstBatch: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(versionId).success) return { lockedAt: null, reason: null, firstBatch: false };
  const lock = await versionLock(s, versionId);
  const { data: v } = await s.from('formula_versions').select('formula_id').eq('id', versionId).maybeSingle();
  let firstBatch = false;
  if (v?.formula_id) {
    const { data: vers } = await s.from('formula_versions').select('id').eq('formula_id', v.formula_id);
    const ids = (vers ?? []).map((x) => String(x.id));
    const { count } = ids.length
      ? await s.from('batches').select('id', { count: 'exact', head: true }).in('formula_version_id', ids).neq('status', 'rejected')
      : { count: 0 };
    firstBatch = (count ?? 0) === 0;
  }
  return { ...lock, firstBatch };
}

export async function newVersion(fromVersionId: string): Promise<{ ok: boolean; id?: string; version?: number }> {
  const s = await auth(); if (!z.string().uuid().safeParse(fromVersionId).success) return { ok: false };
  const { data, error } = await s.rpc('clone_formula_version', { p_from: fromVersionId }); if (error || !data) return { ok: false };
  const { data: v } = await s.from('formula_versions').select('version').eq('id', data as string).single();
  refresh(); return { ok: true, id: data as string, version: (v?.version as number) ?? undefined };
}
export async function setFormulaStatus(formulaId: string, status: string): Promise<{ ok: boolean }> {
  const s = await auth(); if (!['draft', 'testing', 'approved', 'archived'].includes(status)) return { ok: false };
  const { error } = await s.from('formulas').update({ status }).eq('id', formulaId); refresh(); return { ok: !error };
}

/** Voegt de startbibliotheek toe voor deze gebruiker. Wat al bestaat (zelfde CAS of naam) wordt overgeslagen. */
export async function loadStarterMaterials(): Promise<{ n: number; s: number; ok: boolean }> {
  const s = await auth(); const { data } = await s.from('materials').select('cas,name');
  const have = new Set((data ?? []).flatMap((r) => [String(r.cas ?? ''), String(r.name).toLowerCase()]));
  const { l } = await getT();
  /* v8 ignore next -- data: every starter row has a CAS today, the '-' fallback is for future rows without one */
  const rawRows = starterRows(l === 'nl' ? 'nl' : 'en').filter((r) => !have.has(r.cas ?? '-') && !have.has(r.name.toLowerCase()));
  /* IFRA komt uit de ingebouwde referentie (effectiveIfra), dus niet naar de rij kopiëren: alleen annex-allergenen aanvullen. */
  const { rows: enriched } = await enrichRowsWithIfra(rawRows);
  const rows = enriched.map((r, i) => ({ ...r, ifra: rawRows[i].ifra, ifra_amendment: rawRows[i].ifra_amendment ?? null }));
  for (let i = 0; i < rows.length; i += 50) { const { error } = await s.from('materials').insert(rows.slice(i, i + 50)); if (error) return { n: i, s: STARTER.length - rows.length, ok: false }; }
  refresh(); return { n: rows.length, s: STARTER.length - rows.length, ok: true };
}
/** Ideeënbord per formule: vrije kaartjes en vraagkaartjes, plus een reden per noot. */
const Note = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(600),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  color: z.enum(['sun', 'rose', 'mint', 'sky', 'lilac']),
  /** Een vraagkaartje: de tekst is dan het antwoord op die vraag. */
  q: z.enum(QUESTION_KEYS).optional(),
  /** Een eigen vraag op het kaartje; de tekst is het antwoord. */
  ask: z.string().max(160).optional(),
  cq: z.string().max(40).optional(),
  src: z.enum(NOTE_SOURCES).optional(),
  kind: z.enum(NOTE_KINDS).optional(),
  img: z.string().max(300).optional(),
  hex: z.string().regex(HEX_RE).optional(),
  url: z.string().max(500).refine((value) => value === '' || cleanUrl(value) === value).optional(),
});
const Board = z.object({
  notes: z.array(Note).max(50).default([]),
  answers: z.record(z.enum(QUESTION_KEYS), z.string().max(600)).optional(),
  why: z
    .record(z.string().max(100), z.string().max(240))
    .refine((value) => Object.keys(value).length <= 60)
    .optional(),
});
export async function saveBoard(formulaId: string, board: z.input<typeof Board>): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false };
  const parsed = Board.safeParse(board);
  if (!parsed.success) return { ok: false };
  // Een foto op het bord moet uit je eigen map komen.
  const images = parsed.data.notes.map((note) => note.img).filter(Boolean) as string[];
  if (images.length) {
    const { data: { user } } = await s.auth.getUser();
    if (!user || images.some((path) => !ownsMediaPath(user.id, path) || !path.startsWith(`${user.id}/board/`))) return { ok: false };
  }
  const { error } = await s.from('formulas').update({ board: parsed.data }).eq('id', formulaId);
  return { ok: !error };
}

/** Een foto voor het moodboard van een idee, in je privé mediamap. */
export async function uploadBoardImage(fd: FormData): Promise<{ ok: boolean; path?: string; url?: string }> {
  const s = await auth();
  const { data: { user } } = await s.auth.getUser();
  const file = fd.get('photo');
  if (!user || !(file instanceof File)) return { ok: false };
  if (!(MEDIA_TYPES as readonly string[]).includes(file.type) || file.size > MAX_MEDIA_BYTES) return { ok: false };
  const path = mediaPath(user.id, 'board', file.type);
  const { error } = await s.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { ok: false };
  const { data } = await s.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  return { ok: true, path, url: data?.signedUrl };
}

/** Tijdelijke links om je eigen moodboardfoto's te tonen (een uur geldig). */
export async function signBoardImages(paths: string[]): Promise<Record<string, string>> {
  const s = await auth();
  const { data: { user } } = await s.auth.getUser();
  const own = [...new Set(paths)].filter((path) => user && ownsMediaPath(user.id, path)).slice(0, 60);
  if (!own.length) return {};
  const { data } = await s.storage.from(MEDIA_BUCKET).createSignedUrls(own, 3600);
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  return out;
}

/** Een foto van het bord ook uit je mediamap halen. */
export async function removeBoardImage(path: string): Promise<{ ok: boolean }> {
  const s = await auth();
  const { data: { user } } = await s.auth.getUser();
  if (!user || !ownsMediaPath(user.id, path) || !path.startsWith(`${user.id}/board/`)) return { ok: false };
  const { error } = await s.storage.from(MEDIA_BUCKET).remove([path]);
  return { ok: !error };
}

/** Het productiebord per idee: volgorde, eigen labels en tonen/verbergen. */
const StageSpec = z.object({
  key: z.enum(STAGES),
  label: z.string().trim().max(24).optional(),
  hidden: z.boolean().optional(),
});
const IdeaStages = z.array(StageSpec).min(1).max(STAGES.length);
export async function saveIdeaBoard(formulaId: string, stages: z.input<typeof IdeaStages> | null): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false };
  const { data: cur } = await s.from('formulas').select('board_stages').eq('id', formulaId).single();
  const prev = parseIdeaConfig(cur?.board_stages);
  if (stages == null) {
    const nextConfig = {
      inheritWorkflow: true,
      stages: null,
      modules: null,
      prefs: prev.prefs,
    };
    const { error } = await s.from('formulas').update({ board_stages: nextConfig }).eq('id', formulaId);
    refresh(); return { ok: !error };
  }
  const parsed = IdeaStages.safeParse(stages);
  if (!parsed.success) return { ok: false };
  if (new Set(parsed.data.map((stage) => stage.key)).size !== parsed.data.length) return { ok: false };
  const nextConfig = {
    inheritWorkflow: false,
    stages: parseStages(parsed.data),
    modules: prev.modules,
    prefs: prev.prefs,
  };
  const { error } = await s.from('formulas').update({ board_stages: nextConfig }).eq('id', formulaId);
  refresh(); return { ok: !error };
}

const IdeaSettingsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  status: z.enum(['draft', 'testing', 'approved', 'archived']),
  inheritWorkflow: z.boolean(),
  stages: IdeaStages,
  modules: z.record(z.enum(STAGES), z.array(z.enum(BATCH_MODULES))),
  prefs: z.object({
    defaultTargetG: z.number().min(0.5).max(1_000_000).nullable().optional(),
    targetConcentratePct: z.number().min(0.5).max(100).nullable().optional(),
    defaultMaturationDays: z.number().int().min(1).max(365).nullable().optional(),
    defaultBottleMl: z.number().min(0.5).max(10_000).nullable().optional(),
    tolerancePct: z.number().min(0.1).max(25).nullable().optional(),
  }),
});

export async function saveIdeaSettings(
  formulaId: string,
  payload: z.input<typeof IdeaSettingsSchema>,
): Promise<{ ok: boolean; reason?: 'code_taken' | 'invalid' | 'db' }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false, reason: 'invalid' };
  const parsed = IdeaSettingsSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, reason: 'invalid' };

  const cleanConfig = {
    inheritWorkflow: parsed.data.inheritWorkflow,
    stages: parsed.data.inheritWorkflow ? null : parseStages(parsed.data.stages),
    modules: parsed.data.inheritWorkflow ? null : parseStageModules({ batch_modules: parsed.data.modules }),
    prefs: {
      defaultTargetG: parsed.data.prefs.defaultTargetG ?? null,
      targetConcentratePct: parsed.data.prefs.targetConcentratePct ?? null,
      defaultMaturationDays: parsed.data.prefs.defaultMaturationDays ?? null,
      defaultBottleMl: parsed.data.prefs.defaultBottleMl ?? null,
      tolerancePct: parsed.data.prefs.tolerancePct ?? null,
    },
  };

  const { error } = await s
    .from('formulas')
    .update({
      name: parsed.data.name,
      code: parsed.data.code,
      status: parsed.data.status,
      board_stages: cleanConfig,
    })
    .eq('id', formulaId);

  if (error) {
    if (error.code === '23505') return { ok: false, reason: 'code_taken' };
    return { ok: false, reason: 'db' };
  }

  refresh();
  return { ok: true };
}

/** Geuren die je bij een idee wilt gebruiken, per notenpositie. Nog geen recept, wel richting. */
const ScentIdea = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  position: z.enum(['top', 'heart', 'base']),
  family: z.string().trim().max(40).nullable().optional(),
});
const ScentIdeas = z.object({ items: z.array(ScentIdea).max(60) });
export async function saveScentIdeas(formulaId: string, data: z.input<typeof ScentIdeas>): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false };
  const parsed = ScentIdeas.safeParse(data);
  if (!parsed.success) return { ok: false };
  const { error } = await s.from('formulas').update({ scent_ideas: parsed.data }).eq('id', formulaId);
  return { ok: !error };
}

/** Alleen de idee-tekst van een versie bewaren, zodat het atelier-overzicht een werkplek is en niet alleen een samenvatting. */
export async function saveVersionNotes(versionId: string, notes: string): Promise<{ ok: boolean }> {
  const s = await auth(); if (!z.string().uuid().safeParse(versionId).success) return { ok: false };
  const { error } = await s.from('formula_versions').update({ notes: String(notes).slice(0, 2000) }).eq('id', versionId);
  refresh(); return { ok: !error };
}

/* Voorraad: loten per grondstof. De som is wat de editor als beschikbaar ziet. */
const Lot = z.object({
  qty_g: z.number().positive().max(10_000_000),
  lot_code: z.string().trim().max(60).optional(),
  received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  opened_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});
export async function addLot(materialId: string, payload: z.input<typeof Lot>): Promise<{ ok: boolean }> {
  const s = await auth(); const p = Lot.safeParse(payload);
  if (!p.success || !z.string().uuid().safeParse(materialId).success) return { ok: false };
  const { error } = await s.from('material_lots').insert({
    material_id: materialId, qty_g: Math.round(p.data.qty_g * 1000) / 1000, lot_code: p.data.lot_code || null,
    received_on: p.data.received_on, opened_on: p.data.opened_on, expires_on: p.data.expires_on,
  });
  refresh(); return { ok: !error };
}
export async function deleteLot(id: string): Promise<{ ok: boolean }> {
  const s = await auth(); if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { error } = await s.from('material_lots').delete().eq('id', id);
  refresh(); return { ok: !error };
}

/** Zet IFRA-limieten op je grondstoffen, op CAS. Bestaande limieten blijven staan tenzij je overschrijft. */
async function applyIfraRows(s: Awaited<ReturnType<typeof createClient>>, rows: IfraStandardRow[], overwrite: boolean, byName?: Map<string, IfraStandardRow>) {
  const byCas = new Map(rows.map((r) => [r.cas.trim(), r]));
  const { data } = await s.from('materials').select('id,name,cas,ifra,ifra_amendment');
  let matched = 0, none = 0;
  for (const m of data ?? []) {
    const cas = String(m.cas ?? '').trim();
    const ref = byCas.get(cas) ?? byName?.get(normName(String(m.name ?? '')));
    if (!ref || !Object.keys(ref.limits).length) {
      /* Geen standaard voor deze stof: vastleggen dat we gekeken hebben, zodat de check neutraal blijft. */
      if (cas && !m.ifra && m.ifra_amendment !== 'none') {
        const { error } = await s.from('materials').update({ ifra_amendment: 'none' }).eq('id', m.id);
        if (!error) none++;
      }
      continue;
    }
    const existing = (m.ifra as Record<string, number> | null) ?? null;
    const limits = overwrite || !existing ? ref.limits : { ...ref.limits, ...existing };
    const { error } = await s.from('materials').update({ ifra: limits, ifra_amendment: ref.amendment ?? (m.ifra_amendment as string | null) ?? null }).eq('id', m.id);
    if (!error) matched++;
  }
  refresh();
  return { n: rows.length, matched, none };
}

/** Past een zelf aangeleverde IFRA-tabel toe (CSV, lang formaat). */
export async function applyIfraStandards(text: string, overwrite: boolean): Promise<{ n: number; matched: number; none: number } | { error: true }> {
  const s = await auth();
  const rows = parseIfraStandardsCsv(String(text).slice(0, 2_000_000)).slice(0, 5000);
  if (!rows.length) return { error: true };
  return applyIfraRows(s, rows, overwrite);
}

/**
 * Haalt de officiële IFRA Standards Overview rechtstreeks bij IFRA en past hem toe.
 * Zo hoeft niemand limieten over te typen; de data wordt niet meegeleverd in de app.
 */
export async function loadIfraTable(overwrite: boolean): Promise<{ standards: number; n: number; matched: number; none: number; unsure: number; groups: number } | { error: true }> {
  const s = await auth();
  const bytes = await loadIfraOverviewBytes();
  if (!bytes) return { error: true };
  let standards;
  try { standards = parseIfraOverview(bytes); } catch { return { error: true }; }
  if (!standards.length) return { error: true };
  const { rows, unsure, groups, byName } = ifraLimitsByCas(standards);
  if (!rows.length) return { error: true };
  const r = await applyIfraRows(s, rows, overwrite, byName);
  return { standards: standards.length, n: r.n, matched: r.matched, none: r.none, unsure, groups };
}

const SavedAccordSchema = z.array(
  z.object({
    id: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(80),
    items: z
      .array(
        z.object({
          material_id: z.string().uuid(),
          grams: z.number().positive().max(100_000),
        }),
      )
      .min(1)
      .max(40),
    created_at: z.string().max(40),
  }),
).max(40);

/** Slaat herbruikbare basis-akkoorden op in het eigen profiel (profiles.layout.accords). */
export async function saveUserAccords(
  accords: z.input<typeof SavedAccordSchema>,
): Promise<{ ok: boolean }> {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return { ok: false };
  const parsed = SavedAccordSchema.safeParse(accords);
  if (!parsed.success) return { ok: false };
  const { data: prof } = await s.from('profiles').select('layout').eq('id', user.id).single();
  const prev = (prof?.layout as Record<string, unknown> | null) ?? {};
  const { error } = await s
    .from('profiles')
    .update({ layout: { ...prev, accords: parsed.data } })
    .eq('id', user.id);
  if (!error) refresh();
  return { ok: !error };
}

const MaterialMetaPatchSchema = z.object({
  note_position: z.enum(['top', 'heart', 'base']).nullable().optional(),
  family: z.string().trim().max(40).nullable().optional(),
  odor_desc: z.string().trim().max(180).nullable().optional(),
  strength: z.number().int().min(1).max(4).nullable().optional(),
  tenacity_hours: z.number().positive().max(1000).nullable().optional(),
});

export type MaterialMetaSnapshot = z.infer<typeof MaterialMetaPatchSchema>;

/** Werkt geur-metadata van één eigen grondstof bij (met before-snapshot zodat JARVIS-wijzigingen terugdraaibaar zijn). */
export async function patchMaterialMeta(
  materialId: string,
  patch: MaterialMetaSnapshot,
): Promise<{ ok: boolean; before?: MaterialMetaSnapshot }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(materialId).success) return { ok: false };
  const parsed = MaterialMetaPatchSchema.safeParse(patch);
  if (!parsed.success) return { ok: false };
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) clean[k] = v;
  }
  if (!Object.keys(clean).length) return { ok: true };
  const { data: current } = await s
    .from('materials')
    .select('note_position,family,odor_desc,strength,tenacity_hours')
    .eq('id', materialId)
    .single();
  if (!current) return { ok: false };
  const { error } = await s.from('materials').update(clean).eq('id', materialId);
  if (error) return { ok: false };
  refresh();
  return {
    ok: true,
    before: {
      note_position: (current.note_position as 'top' | 'heart' | 'base' | null) ?? null,
      family: (current.family as string | null) ?? null,
      odor_desc: (current.odor_desc as string | null) ?? null,
      strength: current.strength == null ? null : Number(current.strength),
      tenacity_hours: current.tenacity_hours == null ? null : Number(current.tenacity_hours),
    },
  };
}

