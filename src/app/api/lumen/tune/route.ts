import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { limitResponse, takeAi } from '@/lib/ai/limit';
import { AiServiceError, geminiStructured } from '@/lib/ai/gemini';
import { getProviderStatuses, readPreferredAiModel } from '@/lib/ai/providers';
import { MAX_WISH, readRest, readTune, restPrompt, tuneChoices, tunePrompt, type TuneGlass } from '@/lib/ai/tune';
import { addText, readAdds } from '@/lib/batches/add';
import { round3, spread } from '@/lib/batches/mix';
import { glassChecks, loadMixBatch } from '@/lib/batches/mixServer';
import { batchSchema } from '@/lib/batches/schema';
import { loadMaterialContext } from '@/lib/batches/snapshotServer';

/** Lumen bij een gemengde batch: wat er nog bij kan, of hoelang ze moet rusten. Schrijft nooit iets. */
const Body = z.object({
  batchId: z.string().uuid(),
  locale: z.enum(['en', 'nl']),
  ask: z.discriminatedUnion('kind', [
    /** `g`: alleen dit deel uit het glas, voor een variant die je nog moet maken. */
    z.object({ kind: z.literal('adjust'), wish: z.string().trim().min(1).max(MAX_WISH), g: z.number().min(0.001).max(100_000).optional() }),
    z.object({ kind: z.literal('rest') }),
  ]),
});
/** Hier gaat een optie over een limiet; de rest (voorraad niet bijgehouden, INCI) toont het paneel zelf. */
const OVER = ['ifra_over', 'ifra_prohibited', 'ifra_cumulative'];

const err = (status: number, error: string, extra?: Record<string, unknown>) => NextResponse.json({ error, ...extra }, { status });

export async function POST(req: Request) {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return err(401, 'unauthorized');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err(400, 'bad-request');
  const { batchId, ask, locale } = parsed.data;

  const { data: prof } = await s.from('profiles').select('ai_enabled,layout,weigh_mode').eq('id', user.id).single();
  if (prof?.ai_enabled === false) return err(403, 'ai-off');
  if (!getProviderStatuses().some((p) => p.configured)) return err(503, 'no-key');
  const batch = await loadMixBatch(s, batchId, await batchSchema(s));
  if (!batch || !batch.weighed || batch.glass.oil <= 0) return err(404, 'not-found');
  const take = await takeAi(s, 'lumen_page');
  if (!take.ok) return limitResponse(take);

  const [ctx, { data: evals }] = await Promise.all([
    loadMaterialContext(s, null),
    s.from('evaluations').select('notes').eq('batch_id', batchId).order('created_at', { ascending: false }).limit(6),
  ]);
  const nameOf = (id: string) => ctx.rows.get(id)!.name;
  const all = batch.glass.lines;
  const part = ask.kind === 'adjust' && ask.g ? spread(Math.min(ask.g, batch.glass.total), all.map((line) => line.grams)) : all.map((line) => line.grams);
  const lines = all.map((line, i) => ({ material_id: line.material_id, name: nameOf(line.material_id), grams: part[i], carrier: line.carrier }));
  const sum = (carrier: boolean) => round3(lines.reduce((total, line) => total + (line.carrier === carrier ? line.grams : 0), 0));
  const rowOf = new Map(batch.rows.map((row) => [row.id, row]));
  const glass: TuneGlass = {
    oil: sum(false),
    carrier: sum(true),
    lines,
    adds: readAdds(batch.snapshot).map((add) => addText(add, rowOf, nameOf, locale)),
    smelled: ((evals ?? []) as { notes: string | null }[]).flatMap((row) => row.notes || []).reverse(),
  };

  const lang = locale === 'nl' ? 'Dutch' : 'English';
  const step = prof?.weigh_mode === 'g2' ? 0.01 : 0.001;
  const choices = tuneChoices([...ctx.rows.values()].map((m) => ({ id: m.id, name: m.name, dilutionPct: Number(m.dilution_pct ?? 100), isSolvent: Boolean(m.is_solvent), position: ctx.mats.get(m.id)?.notePosition ?? null, odor: m.odor_desc ?? null, stock: ctx.stock.get(m.id) ?? null })));
  const { system, prompt } = ask.kind === 'adjust' ? tunePrompt(lang, glass, choices, ask.wish, step) : restPrompt(lang, glass);
  const carrierId = lines.find((line) => line.carrier)?.material_id ?? null;
  const limitsOver = (added: { material_id: string; grams: number; carrier: boolean }[]) =>
    glassChecks(ctx, batch, { lines: [...lines, ...added], added, carrierId, specConfirmed: [] }).filter((check) => OVER.includes(check.code));

  try {
    const { data } = await geminiStructured<unknown>({ systemInstruction: system, prompt, temperature: 0.5, preferredModel: readPreferredAiModel(prof?.layout) });
    if (ask.kind === 'rest') return NextResponse.json(readRest(data));
    /* Was het glas al over een limiet, dan telt alleen wat de toevoeging erger maakt. */
    const before = limitsOver([]).length;
    const over = (added: { materialId: string; g: number }[]) => {
      const checks = limitsOver(added.map((line) => ({ material_id: line.materialId, grams: line.g, carrier: false })));
      return checks.length > before || checks.some((check) => added.some((line) => line.materialId === check.materialId));
    };
    return NextResponse.json(readTune(data, choices, glass.oil, step, over));
  } catch (e) {
    if (e instanceof AiServiceError) {
      if (e.kind === 'no-provider') return err(503, 'no-key');
      if (e.kind === 'quota') return err(503, 'provider-quota', { tried: e.tried });
      if (e.kind === 'auth') return err(502, 'provider-auth', { tried: e.tried });
    }
    return err(502, 'unavailable');
  }
}
