'use server';
import { createHash } from 'node:crypto';
import { createClient } from '@/lib/db/server';
import { parseMaterialPdfs } from '@/app/actions/lookup';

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

  /* There is at least one file (checked above), so there is a first result. */
  return { ok: true, docId: results[0].docId, duplicate: results[0].duplicate, filled };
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
