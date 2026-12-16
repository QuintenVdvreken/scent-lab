'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { getT } from '@/lib/i18n';
import { BATCH_MODULES, STAGES, parseBoard, parseStageModules } from '@/lib/batches/calc';
import { isLevel } from '@/lib/experience';
import { VALID_AI_MODEL_IDS } from '@/lib/ai/providers';
import type { FormState } from '@/app/actions/auth';
import { prefsFromForm } from '@/lib/prefs';
import { DASHBOARD_BLOCKS, parseDashboard } from '@/lib/dashboard';
import { MAX_FAMILIES, cleanTags, materialsHaveTags, parseFamilies } from '@/lib/materials/tags';
import { MAX_CUSTOM_QUESTIONS, QUESTION_KEYS, parseBoardQuestions } from '@/lib/formulas/ideaBoard';

const CATS = ['1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12'] as const;
const year = 60 * 60 * 24 * 365;
async function me() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return { s, user }; }

export async function setLocale(fd: FormData) {
  const l = fd.get('locale') === 'nl' ? 'nl' : 'en';
  (await cookies()).set('locale', l, { path: '/', maxAge: year });
  try { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (user) await s.from('profiles').update({ locale: l }).eq('id', user.id); } catch { /* geen sessie */ }
  revalidatePath('/', 'layout');
}

const Settings = z.object({
  display_name: z.string().max(80).optional(), locale: z.enum(['nl', 'en']), theme: z.enum(['system', 'light', 'dark']),
  weigh_mode: z.enum(['g3', 'g2', 'drops']), currency: z.string().length(3), ifra_category: z.enum(CATS), solvent: z.string().min(1).max(40),
  drops_per_ml: z.coerce.number().min(5).max(60), ml_per_spray: z.coerce.number().min(0.01).max(1),
  low_stock_g: z.coerce.number().min(0).max(100000),
  batch_format: z.string().min(3).max(60).refine((s) => /\{(NN|NNN)\}/.test(s)),
});
export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT(); const { s, user } = await me();
  const p = Settings.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: t('errSettings') };
  /* Modules leven in profiles.layout, zodat een nieuwe module geen migratie kost. */
  const { data: cur } = await s.from('profiles').select('layout').eq('id', user.id).single();
  const board: { key: string; label: string; hidden: boolean }[] = [];
  for (let i = 0; i < 12; i++) {
    const key = fd.get(`board_${i}_key`);
    if (typeof key !== 'string') continue;
    board.push({ key, label: String(fd.get(`board_${i}_label`) ?? ''), hidden: fd.get(`board_${i}_show`) !== 'on' });
  }
  const rawAiModel = String(fd.get('ai_model') ?? '').trim();
  const aiModel = VALID_AI_MODEL_IDS.has(rawAiModel) ? rawAiModel : undefined;
  const layout = {
    ...((cur?.layout as Record<string, unknown> | null) ?? {}),
    mixlab: fd.get('mixlab') === 'on',
    /* Modules: wie hier iets aan of uit zet, heeft gekozen; vanaf dan geldt die keuze. */
    app_modules: {
      nose: fd.get('module_nose') === 'on',
      collection: fd.get('module_collection') === 'on',
      mixlab: fd.get('module_collection') === 'on' && fd.get('mixlab') === 'on',
    },
    ...(aiModel ? { ai_model: aiModel } : {}),
    ...(board.length ? { board: parseBoard({ board }) } : {}),
    prefs: prefsFromForm(fd),
  };
  const { error } = await s.from('profiles').update({ ...p.data, currency: p.data.currency.toUpperCase(), ai_enabled: fd.get('ai_enabled') === 'on', ai_voice: fd.get('ai_voice') === 'on', layout }).eq('id', user.id);
  if (error) return { error: t('errSettings') };
  const experience = fd.get('experience');
  if (isLevel(experience)) await s.auth.updateUser({ data: { experience } });
  const c = await cookies();
  c.set('locale', p.data.locale, { path: '/', maxAge: year }); c.set('theme', p.data.theme, { path: '/', maxAge: year });
  /* Accent, dichtheid en uitstraling staan ook in een cookie: de root-layout zet ze zonder databasevraag op <html>. */
  c.set('accent', layout.prefs.accent, { path: '/', maxAge: year }); c.set('density', layout.prefs.density, { path: '/', maxAge: year });
  c.set('look', layout.prefs.look, { path: '/', maxAge: year });
  c.set('glass', String(layout.prefs.glass), { path: '/', maxAge: year });
  revalidatePath('/', 'layout');
  return { info: t('saved') };
}

const WorkflowSchema = z.object({
  stages: z.array(z.object({
    key: z.enum(STAGES),
    label: z.string().max(24).optional(),
    hidden: z.boolean().optional(),
  })).min(1).max(STAGES.length),
  modules: z.record(z.enum(STAGES), z.array(z.enum(BATCH_MODULES))),
});

export async function saveBatchWorkflow(payload: z.input<typeof WorkflowSchema>): Promise<{ ok: boolean }> {
  const { s, user } = await me();
  const parsed = WorkflowSchema.safeParse(payload);
  if (!parsed.success) return { ok: false };
  const { data: cur } = await s.from('profiles').select('layout').eq('id', user.id).single();
  const cleanBoard = parseBoard({ board: parsed.data.stages });
  const cleanModules = parseStageModules({ batch_modules: parsed.data.modules });
  const layout = {
    ...((cur?.layout as Record<string, unknown> | null) ?? {}),
    board: cleanBoard,
    batch_modules: cleanModules,
  };
  const { error } = await s.from('profiles').update({ layout }).eq('id', user.id);
  revalidatePath('/app', 'layout');
  return { ok: !error };
}

export async function updatePassword(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT(); const { s } = await me();
  const pw = z.string().min(8).max(72).safeParse(fd.get('password'));
  if (!pw.success) return { error: t('errPassword') };
  const { error } = await s.auth.updateUser({ password: pw.data });
  return error ? { error: t('errGeneric') } : { info: t('passwordDone') };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
const Legacy = z.object({
  p: z.array(z.object({
    id: z.string(), name: z.string().min(1).max(200), house: z.string().max(200).optional(), color: z.string().max(20).optional(),
    tester: z.union([z.number(), z.boolean()]).optional(), v: z.array(z.number()).length(6), proj: z.number(), lon: z.number(),
    pyr: z.object({ top: z.array(z.string()), heart: z.array(z.string()), base: z.array(z.string()) }).nullish(), pyrSrc: z.string().optional(), chk: z.union([z.number(), z.boolean()]).optional(),
  })).max(500),
  log: z.array(z.object({ name: z.string(), mix: z.record(z.number()), dom: z.string().optional() })).max(1000).default([]),
});
export async function importLegacy(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT(); const { s } = await me();
  const raw = String(fd.get('json') ?? '').trim();
  if (!raw || raw.length > 1_000_000) return { error: t('errImport') };
  let data; try { data = Legacy.parse(JSON.parse(raw)); } catch { return { error: t('errImport') }; }
  const { count } = await s.from('perfumes').select('id', { count: 'exact', head: true });
  if (count) return { error: t('errImportExists') };
  const ids = new Map<string, string>();
  const rows = data.p.map((p) => { const id = crypto.randomUUID(); ids.set(p.id, id);
    return { id, name: p.name, house: p.house ?? '', color: p.color ?? '#62E0F0', is_tester: !!p.tester, profile: p.v.map((x) => clamp(x, 0, 5)), projection: clamp(p.proj, 1, 5), longevity: clamp(p.lon, 1, 5), pyramid: p.pyr ?? null, pyramid_src: p.pyrSrc ?? null, note_check: !!p.chk }; });
  if (rows.length) { const { error } = await s.from('perfumes').insert(rows); if (error) return { error: t('errImport') }; }
  const mixes = data.log.map((l) => ({ name: l.name, dominant: l.dom ?? null, items: Object.entries(l.mix).filter(([k]) => ids.has(k)).map(([k, n]) => ({ perfume_id: ids.get(k), sprays: n })) }));
  if (mixes.length) await s.from('mixes').insert(mixes);
  revalidatePath('/app');
  return { info: t('importDone').replace('{n}', String(rows.length)) };
}
export async function deleteAccount(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT(); const { s, user } = await me();
  if (String(fd.get('confirm') ?? '').trim() !== t('deleteWord')) return { error: t('errDelete') };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { error: t('errGeneric') };
  const { error } = await createAdmin(url, key, { auth: { persistSession: false } }).auth.admin.deleteUser(user.id);
  if (error) return { error: t('errGeneric') };
  await s.auth.signOut();
  redirect('/');
}

/* ---------- Lijsten in profiles.layout: elk met een eigen sleutel, zodat het automatisch bewaren van de instellingen ze niet overschrijft. ---------- */

async function patchLayout(key: string, value: unknown): Promise<boolean> {
  const { s, user } = await me();
  const { data: cur } = await s.from('profiles').select('layout').eq('id', user.id).single();
  const layout = { ...((cur?.layout as Record<string, unknown> | null) ?? {}), [key]: value };
  const { error } = await s.from('profiles').update({ layout }).eq('id', user.id);
  return !error;
}

const QuestionsSchema = z.object({
  hidden: z.array(z.enum(QUESTION_KEYS)).max(QUESTION_KEYS.length),
  custom: z
    .array(z.object({ id: z.string().min(1).max(40), label: z.string().max(30), question: z.string().min(1).max(160) }))
    .max(MAX_CUSTOM_QUESTIONS),
});

/** Ingebouwde vragen verbergen en eigen vragen bewaren, voor elk ideeënbord. */
export async function saveBoardQuestions(payload: z.input<typeof QuestionsSchema>): Promise<{ ok: boolean }> {
  const parsed = QuestionsSchema.safeParse(payload);
  if (!parsed.success) return { ok: false };
  const ok = await patchLayout('questions', parseBoardQuestions({ questions: parsed.data }));
  revalidatePath('/app', 'layout');
  return { ok };
}

const FamiliesSchema = z
  .array(z.object({ label: z.string().min(1).max(30), color: z.string().regex(/^#[0-9a-f]{6}$/i) }))
  .max(MAX_FAMILIES);

/** Eigen geurfamilies naast de ingebouwde: kiesbaar bij een grondstof en in de filters. */
export async function saveFamilies(payload: z.input<typeof FamiliesSchema>): Promise<{ ok: boolean }> {
  const parsed = FamiliesSchema.safeParse(payload);
  if (!parsed.success) return { ok: false };
  const ok = await patchLayout('families', parseFamilies({ families: parsed.data }));
  revalidatePath('/app', 'layout');
  return { ok };
}

/** Hernoemt of verwijdert een tag op al je grondstoffen. Een lege `to` verwijdert. */
export async function renameTag(from: string, to: string): Promise<{ ok: boolean; changed: number }> {
  const { s } = await me();
  const source = cleanTags([from])[0];
  const target = to.trim() ? cleanTags([to])[0] : null;
  if (!source || !(await materialsHaveTags(s))) return { ok: false, changed: 0 };
  const { data: rows, error } = await s.from('materials').select('id,tags').contains('tags', [source]);
  if (error) return { ok: false, changed: 0 };
  let changed = 0;
  for (const row of rows ?? []) {
    const current = (row.tags as string[] | null) ?? [];
    const next = cleanTags(current.flatMap((tag) => (tag.toLowerCase() === source.toLowerCase() ? (target ? [target] : []) : [tag])));
    const { error: e } = await s.from('materials').update({ tags: next }).eq('id', row.id);
    if (!e) changed += 1;
  }
  revalidatePath('/app', 'layout');
  return { ok: true, changed };
}

const DashboardSchema = z
  .array(z.object({ key: z.enum(DASHBOARD_BLOCKS), col: z.enum(['top', 'main', 'side']), hidden: z.boolean() }))
  .max(DASHBOARD_BLOCKS.length);

/** Je dashboard: welke blokken, in welke kolom en volgorde. */
export async function saveDashboard(payload: z.input<typeof DashboardSchema>): Promise<{ ok: boolean }> {
  const parsed = DashboardSchema.safeParse(payload);
  if (!parsed.success) return { ok: false };
  const ok = await patchLayout('dashboard', parseDashboard({ dashboard: parsed.data }));
  return { ok };
}

/* ---------- WP-E: eenmalige AI-melding ---------- */

/** De AI-melding is gezien: komt niet meer terug. */
export async function markAiNoticeSeen(): Promise<{ ok: boolean }> {
  return { ok: await patchLayout('ai_notice_seen', true) };
}

/** "Lumen uitzetten" vanuit de AI-melding: zet ai_enabled uit en markeert de melding als gezien. */
export async function turnOffLumenFromNotice(): Promise<{ ok: boolean }> {
  const { s, user } = await me();
  const { data: cur } = await s.from('profiles').select('layout').eq('id', user.id).single();
  const layout = { ...((cur?.layout as Record<string, unknown> | null) ?? {}), ai_notice_seen: true };
  const { error } = await s.from('profiles').update({ ai_enabled: false, layout }).eq('id', user.id);
  if (!error) revalidatePath('/app', 'layout');
  return { ok: !error };
}
