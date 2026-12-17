'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { parseDesign, type LabelDesign } from '@/lib/batches/labelDesign';

async function me() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  return { s, user };
}

const uuid = z.string().uuid();
const MAX_LOGO = 1_500_000;

export interface LabelStudioData {
  design: LabelDesign | null;
  template: LabelDesign | null;
  logo: string | null;
  mode: 'sheet' | 'roll' | null;
  /** False als de tabellen er (nog) niet zijn: de studio valt dan terug op de browser. */
  synced: boolean;
}

/** Je etiketontwerpen en logo, bewaard in je account: zo zie je ze op elk toestel. */
export async function loadLabelStudio(batchId: string): Promise<LabelStudioData> {
  const { s, user } = await me();
  const empty: LabelStudioData = { design: null, template: null, logo: null, mode: null, synced: false };
  if (!uuid.safeParse(batchId).success) return empty;
  const [own, studio] = await Promise.all([
    s.from('batch_label_designs').select('design').eq('batch_id', batchId).maybeSingle(),
    s.from('label_studio').select('template,logo,print_mode').eq('user_id', user.id).maybeSingle(),
  ]);
  if (own.error || studio.error) return empty;
  const mode = studio.data?.print_mode;
  return {
    design: parseDesign(own.data?.design),
    template: parseDesign(studio.data?.template),
    logo: typeof studio.data?.logo === 'string' && studio.data.logo.startsWith('data:image/') ? studio.data.logo : null,
    mode: mode === 'sheet' || mode === 'roll' ? mode : null,
    synced: true,
  };
}

export async function saveBatchLabelDesign(batchId: string, design: unknown): Promise<{ ok: boolean }> {
  const { s, user } = await me();
  const parsed = parseDesign(design);
  if (!uuid.safeParse(batchId).success || !parsed) return { ok: false };
  /* parseDesign caps a design at 40 elements of 200 characters, so its size is bounded. */
  const { error } = await s
    .from('batch_label_designs')
    .upsert({ batch_id: batchId, user_id: user.id, design: parsed, updated_at: new Date().toISOString() }, { onConflict: 'batch_id' });
  return { ok: !error };
}

/** Standaardontwerp, logo en/of printvoorkeur; wat je niet meegeeft blijft staan. Logo `null` wist het. */
export async function saveLabelStudio(patch: { template?: unknown; logo?: string | null; mode?: 'sheet' | 'roll' }): Promise<{ ok: boolean }> {
  const { s, user } = await me();
  const row: Record<string, unknown> = { user_id: user.id, updated_at: new Date().toISOString() };
  if (patch.template !== undefined) {
    const template = parseDesign(patch.template);
    if (!template) return { ok: false };
    row.template = template;
  }
  if (patch.logo !== undefined) {
    if (patch.logo !== null && (!patch.logo.startsWith('data:image/') || patch.logo.length > MAX_LOGO)) return { ok: false };
    row.logo = patch.logo;
  }
  if (patch.mode !== undefined) {
    if (patch.mode !== 'sheet' && patch.mode !== 'roll') return { ok: false };
    row.print_mode = patch.mode;
  }
  const { error } = await s.from('label_studio').upsert(row, { onConflict: 'user_id' });
  return { ok: !error };
}
