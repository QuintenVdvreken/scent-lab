'use server';
import { createHash } from 'node:crypto';
import { createClient } from '@/lib/db/server';
import { parseMaterialPdfs } from '@/app/actions/lookup';
import { getT } from '@/lib/i18n';

export type DocUploadResult =
  | { ok: true; docId: string; duplicate: boolean; filled: string[] }
  | { ok: false; reason: 'auth' | 'empty' | 'size' | 'parse' | 'db' };

export async function uploadMaterialDocuments(
  formData: FormData,
  materialId?: string | null,
): Promise<DocUploadResult> {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return { ok: false, reason: 'auth' };

  const files = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 5);
  if (!files.length) return { ok: false, reason: 'empty' };
  if (files.some((f) => f.size > 8 * 1024 * 1024)) return { ok: false, reason: 'size' };

  const parseResult = await parseMaterialPdfs(formData);
  if (!parseResult.ok) return { ok: false, reason: parseResult.reason };

  const results: { docId: string; duplicate: boolean }[] = [];

  for (const file of files) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const hash = createHash('sha256').update(buf).digest('hex');

    const { data: existing } = await s
      .from('material_documents')
      .select('id')
      .eq('user_id', user.id)
      .eq('file_hash', hash)
      .maybeSingle();

    if (existing) {
      results.push({ docId: existing.id, duplicate: true });
      continue;
    }

    const storagePath = `${user.id}/${materialId ?? 'new'}/${hash}.pdf`;
    const { error: uploadError } = await s.storage
      .from('material-docs')
      .upload(storagePath, buf, { contentType: file.type || 'application/pdf', upsert: false });

    if (uploadError && !uploadError.message.includes('already exists')) {
      console.error('Storage upload error:', uploadError);
      return { ok: false, reason: 'db' };
    }

    const { data: doc, error: dbError } = await s
      .from('material_documents')
      .insert({
        user_id: user.id,
        material_id: materialId ?? null,
        filename: file.name,
        file_hash: hash,
        file_size: file.size,
        mime_type: file.type || 'application/pdf',
        storage_path: storagePath,
        doc_type: parseResult.hit.docType ?? 'unknown',
        extracted: parseResult.hit,
      })
      .select('id')
      .single();

    if (dbError || !doc) {
      console.error('DB insert error:', dbError);
      return { ok: false, reason: 'db' };
    }

    results.push({ docId: doc.id, duplicate: false });
  }

  const filled = Object.keys(parseResult.hit).filter((k) => {
    const v = (parseResult.hit as unknown as Record<string, unknown>)[k];
    return v != null && (Array.isArray(v) ? v.length > 0 : true);
  });

  return { ok: true, docId: results[0]?.docId ?? '', duplicate: results[0]?.duplicate ?? false, filled };
}

export async function getMaterialDocuments(materialId: string) {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return [];

  const { data } = await s
    .from('material_documents')
    .select('id, filename, file_hash, file_size, doc_type, extracted, created_at')
    .eq('material_id', materialId)
    .order('created_at', { ascending: false });

  return data ?? [];
}

export function mergeDocumentHits(hits: Record<string, unknown>[]): Record<string, unknown> {
  if (!hits.length) return {};
  if (hits.length === 1) return hits[0];

  const merged: Record<string, unknown> = { ...hits[0] };

  for (const key of ['name', 'inci', 'cas', 'supplier', 'ufi', 'family', 'odor_desc', 'solvent', 'ifra_amendment']) {
    if (!merged[key]) {
      for (const h of hits.slice(1)) {
        if (h[key]) { merged[key] = h[key]; break; }
      }
    }
  }

  for (const key of ['density', 'dilution_pct', 'strength', 'tenacity_hours', 'molWeight']) {
    if (merged[key] == null) {
      for (const h of hits.slice(1)) {
        if (h[key] != null) { merged[key] = h[key]; break; }
      }
    }
  }

  const ifraMap: Record<string, number> = {};
  for (const h of hits) {
    const ifra = h.ifra as Record<string, number> | null;
    if (ifra) Object.assign(ifraMap, ifra);
  }
  if (Object.keys(ifraMap).length) merged.ifra = ifraMap;

  const allergenMap = new Map<string, { name: string; cas: string; pct: number }>();
  for (const h of hits) {
    const allergens = h.allergens as { name: string; cas: string; pct: number }[] | null;
    if (allergens) {
      for (const a of allergens) {
        const prev = allergenMap.get(a.cas);
        if (!prev || a.pct > prev.pct) allergenMap.set(a.cas, a);
      }
    }
  }
  if (allergenMap.size) merged.allergens = [...allergenMap.values()];

  const constituentMap = new Map<string, { name: string; cas: string; pct: number; isAllergen: boolean }>();
  for (const h of hits) {
    const constituents = h.constituents as { name: string; cas: string; pct: number; isAllergen: boolean }[] | null;
    if (constituents) {
      for (const c of constituents) {
        const prev = constituentMap.get(c.cas);
        if (!prev || c.pct > prev.pct) constituentMap.set(c.cas, c);
      }
    }
  }
  if (constituentMap.size) merged.constituents = [...constituentMap.values()];

  if (!merged.note_position) {
    for (const h of hits.slice(1)) {
      if (h.note_position) { merged.note_position = h.note_position; break; }
    }
  }

  const sources = new Set<string>();
  for (const h of hits) {
    const s = h.sources as string[] | undefined;
    if (s) s.forEach((src) => sources.add(src));
  }
  merged.sources = [...sources];

  return merged;
}
