import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { limitResponse, takeAi } from '@/lib/ai/limit';
import { AiServiceError, geminiJson } from '@/lib/ai/gemini';
import { getProviderStatuses, readPreferredAiModel, VALID_AI_MODEL_IDS } from '@/lib/ai/providers';
import { sanitizeActions } from '@/lib/ai/jarvis';

const Body = z.object({
  message: z.string().trim().min(1).max(600),
  mix: z.record(z.number()).default({}),
  model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1000) })).max(10).default([]),
});

const err = (status: number, error: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error, ...extra }, { status });

export async function POST(req: Request) {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return err(401, 'unauthorized');
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return err(400, 'bad-request');

  const { data: prof } = await s.from('profiles').select('locale,ai_enabled,layout').eq('id', user.id).single();
  if (prof && prof.ai_enabled === false) return err(403, 'ai-off');

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await s.from('chat_messages').select('id', { count: 'exact', head: true }).eq('role', 'user').gte('created_at', since);
  if ((count ?? 0) >= 24) return err(429, 'local-rate-limit');

  const take = await takeAi(s, 'jarvis');
  if (!take.ok) return limitResponse(take);

  if (!getProviderStatuses().some((p) => p.configured)) return err(503, 'no-key');

  const preferredModel = body.data.model ?? readPreferredAiModel(prof?.layout);
  const { data: perfumes } = await s.from('perfumes').select('id,name,house,profile,projection,longevity,pyramid');
  const list = perfumes ?? [];
  const ids = new Set(list.map((p) => p.id as string));

  const nl = prof?.locale !== 'en';
  const hist = body.data.history.map((m) => `${m.role === 'user' ? 'Gebruiker' : 'Lumen'}: ${m.content}`).join('\n');
  const prompt = `Je bent Lumen, de assistent in een parfumlab-app. Antwoord in het ${nl ? 'Nederlands' : 'Engels'}, informeel, maximaal 3 korte zinnen. Je werkt samen met de gebruiker en past dingen zelf aan via "actions". De gebruiker kan alles terugdraaien, dus vraag niet om bevestiging bij kleine aanpassingen. Zeg nooit dat iets veilig of conform is.
Collectie (profiel = [fris, fruitig, zoet, houtig, kruidig, muskus] van 0 tot 5): ${JSON.stringify(list)}
Huidige mix (id: sprays): ${JSON.stringify(body.data.mix)}
Gesprek:\n${hist}\nGebruiker: ${body.data.message}
Acties (alleen als nodig):
{"t":"mix","mix":{"<id>":sprays}} zet de hele mix (alleen bestaande id's, 2 tot 3 parfums, totaal maximaal 12 sprays)
{"t":"edit","id":"<id>","patch":{"name":"","house":"","profile":[6 getallen 0-5],"projection":1-5,"longevity":1-5,"pyramid":{"top":[],"heart":[],"base":[]}}} past een parfum aan (alle velden optioneel)
{"t":"save","name":""} bewaart de huidige mix in het logboek
{"t":"clear"} maakt de beaker leeg
Antwoord alleen als JSON: {"say":"...","actions":[...]}. Alleen praten betekent een lege actions-lijst.`;

  try {
    const { data, model } = await geminiJson(prompt, preferredModel);
    const raw = (data ?? {}) as { say?: unknown; actions?: unknown };
    const say = String(raw.say ?? '').slice(0, 600) || '...';
    const actions = sanitizeActions(raw.actions, ids);
    await s.from('chat_messages').insert([
      { role: 'user', content: body.data.message },
      { role: 'assistant', content: say, actions },
    ]);
    return NextResponse.json({ say, actions, model });
  } catch (e) {
    if (e instanceof AiServiceError) {
      if (e.kind === 'no-provider') return err(503, 'no-key');
      if (e.kind === 'quota') return err(503, 'provider-quota', { tried: e.tried });
      if (e.kind === 'auth') return err(502, 'provider-auth', { tried: e.tried });
    }
    return err(502, 'unavailable');
  }
}
