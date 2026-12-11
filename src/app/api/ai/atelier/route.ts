import { NextResponse } from 'next/server';
import { lumenStyleRule, parseAccountPrefs } from '@/lib/prefs';
import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { AiServiceError, geminiStructured } from '@/lib/ai/gemini';
import {
  getProviderStatuses,
  readPreferredAiModel,
  VALID_AI_MODEL_IDS,
} from '@/lib/ai/providers';
import { round } from '@/lib/formulas/calc';
import { SCENT_FAMILIES, scentKey } from '@/lib/materials/families';
import type { Tier } from '@/lib/types/materials';

const VALID_FAMILIES = new Set<string>(SCENT_FAMILIES.map((f) => f.key));
const QUESTION_KEYS = ['goal', 'moment', 'feeling', 'wearer', 'reference', 'avoid'] as const;

const TreeItemInput = z.object({
  name: z.string().max(100),
  position: z.enum(['top', 'heart', 'base']),
  family: z.string().max(40).nullable().optional(),
});

const BodySchema = z.discriminatedUnion('task', [
  z.object({
    task: z.literal('scent_tree'),
    mode: z.enum(['build', 'suggest']).default('build'),
    formulaId: z.string().uuid().optional(),
    formulaName: z.string().max(120).default(''),
    brief: z.string().max(2500).default(''),
    moodboardNotes: z.array(z.string().max(300)).max(30).default([]),
    currentTree: z.array(TreeItemInput).max(60).default([]),
    instruction: z.string().max(400).optional(),
    model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  }),
  z.object({
    task: z.literal('brief'),
    formulaName: z.string().max(120).default(''),
    brief: z.string().max(2500).default(''),
    moodboardNotes: z.array(z.string().max(300)).max(30).default([]),
    currentTree: z.array(TreeItemInput).max(60).default([]),
    instruction: z.string().max(400).optional(),
    model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  }),
  z.object({
    task: z.literal('questions'),
    formulaName: z.string().max(120).default(''),
    brief: z.string().max(2500).default(''),
    currentTree: z.array(TreeItemInput).max(60).default([]),
    answers: z.record(z.enum(QUESTION_KEYS), z.string().max(600)).default({}),
    why: z.record(z.string().max(100), z.string().max(240)).default({}),
    /** Ingebouwde vragen die je verborg: die vult Lumen niet in. */
    skip: z.array(z.enum(QUESTION_KEYS)).max(QUESTION_KEYS.length).default([]),
    /** Eigen vragen op het bord, met het antwoord dat er al staat. */
    custom: z
      .array(z.object({ id: z.string().min(1).max(64), question: z.string().min(1).max(160), answer: z.string().max(600) }))
      .max(40)
      .default([]),
    instruction: z.string().max(400).optional(),
    model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  }),
  z.object({
    task: z.literal('new_concept'),
    formulaName: z.string().max(120).default(''),
    brief: z.string().max(2000).default(''),
    model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  }),
  z.object({
    task: z.literal('batch_review'),
    batchId: z.string().uuid(),
    instruction: z.string().max(400).optional(),
    model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  }),
]);

const err = (status: number, error: string, extra?: Record<string, unknown>) =>
  NextResponse.json({ error, ...extra }, { status });

function sameOriginOk(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const TREE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: { type: Type.STRING },
    reasoning: { type: Type.STRING },
    notes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          material_id: { type: Type.STRING, description: 'Exact UUID from cabinet' },
          name: { type: Type.STRING, description: 'Exact name from cabinet' },
          position: { type: Type.STRING, description: 'top | heart | base' },
          reason: { type: Type.STRING },
        },
        required: ['material_id', 'name', 'position', 'reason'],
      },
    },
  },
  required: ['say', 'reasoning', 'notes'],
};

const BRIEF_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: { type: Type.STRING },
    reasoning: { type: Type.STRING },
    brief: { type: Type.STRING },
  },
  required: ['say', 'reasoning', 'brief'],
};

const QUESTIONS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: { type: Type.STRING },
    reasoning: { type: Type.STRING },
    answers: {
      type: Type.OBJECT,
      properties: Object.fromEntries(QUESTION_KEYS.map((key) => [key, { type: Type.STRING }])),
    },
    why: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { name: { type: Type.STRING }, reason: { type: Type.STRING } },
        required: ['name', 'reason'],
      },
    },
    custom: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { id: { type: Type.STRING }, answer: { type: Type.STRING } },
        required: ['id', 'answer'],
      },
    },
  },
  required: ['say', 'answers', 'why'],
};

const BATCH_REVIEW_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: { type: Type.STRING },
    analysis: { type: Type.STRING },
    changes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          material_id: { type: Type.STRING },
          action: { type: Type.STRING, description: 'increase | decrease | keep | remove | add' },
          suggested_grams: { type: Type.NUMBER },
          reason: { type: Type.STRING },
        },
        required: ['material_id', 'action', 'suggested_grams', 'reason'],
      },
    },
  },
  required: ['say', 'analysis', 'changes'],
};

export async function POST(req: Request) {
  if (!sameOriginOk(req)) return err(403, 'forbidden-origin');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return err(401, 'unauthorized');

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err(400, 'bad-request');

  const { data: prof } = await supabase
    .from('profiles')
    .select('locale,ai_enabled,layout,weigh_mode')
    .eq('id', user.id)
    .single();
  if (prof && prof.ai_enabled === false) return err(403, 'ai-off');

  if (!getProviderStatuses().some((p) => p.configured)) return err(503, 'no-key');

  const data = parsed.data;
  const preferredModel = data.model ?? readPreferredAiModel(prof?.layout);
  const nl = prof?.locale !== 'en';
  const lang = nl ? 'Nederlands' : 'English';
  /* Taalregel plus je Lumen-stijl uit de instellingen; de JSON-vorm van elke taak blijft gelden. */
  const langRule = `Belangrijk: schrijf ALLE tekst (say, reasoning en inhoud) in het ${lang}, ook als de invoer of grondstofnamen in een andere taal staan. Grondstofnamen zelf laat je ongewijzigd.
${lumenStyleRule(parseAccountPrefs(prof?.layout).lumen)}`;

  try {
    if (data.task === 'scent_tree') {
      const [{ data: mats }, { data: lots }] = await Promise.all([
        supabase
          .from('materials')
          .select('id,name,note_position,family,odor_desc,strength,tenacity_hours,is_solvent')
          .eq('is_solvent', false)
          .limit(200),
        supabase.from('material_lots').select('material_id,qty_g'),
      ]);

      const ownedMats = (mats ?? []) as {
        id: string;
        name: string;
        note_position: string | null;
        family: string | null;
        odor_desc: string | null;
        strength: number | null;
        tenacity_hours: number | null;
      }[];

      if (!ownedMats.length) {
        return err(400, 'empty-collection');
      }

      const stock: Record<string, number> = {};
      for (const l of lots ?? []) {
        stock[String(l.material_id)] = (stock[String(l.material_id)] ?? 0) + Number(l.qty_g ?? 0);
      }

      const byId = new Map(ownedMats.map((m) => [m.id, m]));
      const byNormName = new Map(ownedMats.map((m) => [m.name.trim().toLowerCase(), m]));

      // Prioriteer grondstoffen met voorraad zodat de AI voorkeur geeft aan wat direct afgewogen kan worden
      const sortedOwned = [...ownedMats].sort((a, b) => {
        const as = stock[a.id] ?? 0;
        const bs = stock[b.id] ?? 0;
        if ((as > 0) !== (bs > 0)) return as > 0 ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      const cabinet = sortedOwned.slice(0, 160).map((m) => {
        const item: Record<string, unknown> = { material_id: m.id, n: m.name };
        if (m.note_position) item.pos = m.note_position;
        if (m.family) item.fam = m.family;
        if (m.odor_desc) item.odor = String(m.odor_desc).slice(0, 50);
        if (stock[m.id] != null) item.stk = round(stock[m.id], 1);
        return item;
      });

      const modeHint =
        data.mode === 'build'
          ? 'Stel een complete, gebalanceerde geurpiramide samen (idealiter 2+ top, 2-3 hart, 2-3 basis; max 12 totaal) of vul de huidige boom aan.'
          : 'Stel 5 tot 8 geschikte geurnoten voor verspreid over top, hart en basis (kies bij voorkeur niet wat al in de huidige boom staat).';

      const sys = `Je bent een meester-parfumeur. Antwoord uitsluitend als JSON in het ${lang}: {"say":"...","reasoning":"...","notes":[{"material_id":"...","name":"...","position":"top|heart|base","reason":"..."}]}.
STRIKTE REGEL:
- Kies UITSLUITEND grondstoffen die exact in "cabinet" staan, met hun exacte "material_id" en exacte "n" naam!
- Verzin NOOIT een stof of geurnoot buiten "cabinet". Als een sfeer moeilijk is met de huidige collectie, kies het best passende alternatief uit "cabinet" en leg dat uit in "reasoning".
- ${modeHint}
- Leg in "reasoning" (2-3 concrete zinnen) uit op basis van welke elementen uit de brief, de antwoorden op de vragen, voorraad ("stk") en huidige boom je deze combinatie koos.
- Geef bij elke noot in "reason" (max 14 woorden) aan hoe hij bij het idee en de andere gekozen noten past.`;

      const prompt = `Naam formule/idee: ${data.formulaName || '(naamloos)'}
Geschreven idee / brief: ${data.brief.trim() || '(nog leeg)'}
Antwoorden op de vragen: ${data.moodboardNotes.length ? JSON.stringify(data.moodboardNotes) : '(geen)'}
Huidige boom/piramide: ${data.currentTree.length ? JSON.stringify(data.currentTree) : '(leeg)'}
Extra wens van gebruiker: ${data.instruction?.trim() || '(geen)'}
Eigen collectie van gebruiker ("cabinet", ${cabinet.length} items): ${JSON.stringify(cabinet)}`;

      const { data: out, model } = await geminiStructured<{
        say?: unknown;
        reasoning?: unknown;
        notes?: { material_id?: unknown; name?: unknown; position?: unknown; reason?: unknown }[];
      }>({
        systemInstruction: `${sys}\n${langRule}`,
        prompt,
        responseSchema: TREE_SCHEMA,
        temperature: 0.45,
        preferredModel,
      });

      const seenIds = new Set<string>();
      const cleanNotes: { material_id: string; name: string; position: Tier; family: string | null; reason: string }[] = [];
      for (const n of Array.isArray(out?.notes) ? out.notes : []) {
        const rawId = typeof n?.material_id === 'string' ? n.material_id.trim() : '';
        const rawName = typeof n?.name === 'string' ? n.name.trim().toLowerCase() : '';
        const matched = (rawId ? byId.get(rawId) : undefined) ?? (rawName ? byNormName.get(rawName) : undefined);
        if (!matched || seenIds.has(matched.id)) continue;
        seenIds.add(matched.id);

        const posRaw = String(n?.position ?? '').toLowerCase();
        const fallbackPos: Tier =
          matched.note_position === 'top' || matched.note_position === 'heart' || matched.note_position === 'base'
            ? matched.note_position
            : 'heart';
        const position: Tier =
          posRaw === 'top' || posRaw === 'heart' || posRaw === 'base' ? posRaw : fallbackPos;
        const famKey = matched.family ? scentKey(matched.family) : '';
        const family = famKey && VALID_FAMILIES.has(famKey) ? famKey : null;
        const reason = String(n?.reason ?? '').trim().slice(0, 140);
        cleanNotes.push({
          material_id: matched.id,
          name: matched.name,
          position,
          family,
          reason,
        });
        if (cleanNotes.length >= 12) break;
      }

      const contextUsed: string[] = [
        nl ? `Collectie (${ownedMats.length} eigen grondstoffen)` : `Collection (${ownedMats.length} materials)`,
      ];
      if (data.brief.trim()) contextUsed.push(nl ? 'Geschreven idee' : 'Written brief');
      if (data.moodboardNotes.length) {
        contextUsed.push(nl ? `Vragen (${data.moodboardNotes.length})` : `Questions (${data.moodboardNotes.length})`);
      }
      if (data.currentTree.length) {
        contextUsed.push(nl ? `Huidige boom (${data.currentTree.length})` : `Current tree (${data.currentTree.length})`);
      }
      if (data.instruction?.trim()) contextUsed.push(nl ? 'Eigen richting' : 'Custom instruction');

      return NextResponse.json({
        say: String(out?.say ?? '').trim().slice(0, 400) || (nl ? 'Selectie uit jouw collectie klaar.' : 'Collection selection ready.'),
        reasoning: String(out?.reasoning ?? '').trim().slice(0, 1000),
        contextUsed,
        notes: cleanNotes,
        model,
      });
    }

    if (data.task === 'brief' || data.task === 'new_concept') {
      const { data: mats } = await supabase
        .from('materials')
        .select('name,family,note_position')
        .eq('is_solvent', false)
        .limit(80);
      const collectionSample = (mats ?? []).map((m) => ({
        n: m.name,
        pos: m.note_position,
        fam: m.family,
      }));

      const treeContext =
        data.task === 'brief' && data.currentTree.length
          ? `Geurpiramide tot nu toe: ${JSON.stringify(data.currentTree)}`
          : '';
      const moodContext =
        data.task === 'brief' && data.moodboardNotes.length
          ? `Antwoorden op de vragen: ${JSON.stringify(data.moodboardNotes)}`
          : '';

      const sys = `Je bent een creatieve parfumeur. Schrijf of verfijn een heldere, zintuiglijke parfum-brief in het ${lang}.
Houd de brief praktisch en concreet (3 tot 5 zinnen, max ~600 tekens):
- Sfeer, moment of draaggelegenheid
- Hoe de opening, het hart en de dry-down moeten aanvoelen
- Gewenste concentratie / projectie
Noem alleen ingrediënten of geurrichtingen die passen bij de eigen collectie van de gebruiker als die is meegegeven.
Geef JSON terug: {"say": "...", "reasoning": "korte uitleg welke input je hebt gecombineerd", "brief": "..."}.`;

      const prompt = `Naam idee: ${data.formulaName || '(nieuw idee)'}
Bestaande tekst / steekwoorden: ${data.brief.trim() || '(alleen de naam — bedenk een passend concept rond de naam)'}
${treeContext}
${moodContext}
Beschikbare collectie (${collectionSample.length} grondstoffen): ${JSON.stringify(collectionSample.slice(0, 50))}
${data.task === 'brief' && data.instruction?.trim() ? `Extra richting: ${data.instruction.trim()}` : ''}`;

      const { data: out, model } = await geminiStructured<{ say?: unknown; reasoning?: unknown; brief?: unknown }>({
        systemInstruction: `${sys}\n${langRule}`,
        prompt,
        responseSchema: BRIEF_SCHEMA,
        temperature: 0.6,
        preferredModel,
      });

      const brief = String(out?.brief ?? '').trim().slice(0, 1900);
      const contextUsed: string[] = [];
      if (data.formulaName.trim()) contextUsed.push(nl ? 'Titel' : 'Title');
      if (data.brief.trim()) contextUsed.push(nl ? 'Bestaande tekst' : 'Existing draft');
      if (data.task === 'brief' && data.currentTree.length) contextUsed.push(nl ? `Geurpiramide (${data.currentTree.length})` : `Scent tree (${data.currentTree.length})`);
      if (data.task === 'brief' && data.moodboardNotes.length) contextUsed.push(nl ? `Vragen (${data.moodboardNotes.length})` : `Questions (${data.moodboardNotes.length})`);
      if (collectionSample.length) contextUsed.push(nl ? `Collectie (${collectionSample.length})` : `Collection (${collectionSample.length})`);

      return NextResponse.json({
        say: String(out?.say ?? '').trim().slice(0, 300) || (nl ? 'Brief bijgewerkt.' : 'Brief updated.'),
        reasoning: String(out?.reasoning ?? '').trim().slice(0, 700),
        contextUsed,
        brief,
        model,
      });
    }

    if (data.task === 'questions') {
      const emptyKeys = QUESTION_KEYS.filter((key) => !data.answers[key]?.trim() && !data.skip.includes(key));
      const openCustom = data.custom.filter((entry) => !entry.answer.trim());
      const notesWithoutWhy = data.currentTree.filter((item) => !data.why[item.name.trim().toLowerCase()]?.trim());
      const sys = `Je bent een ervaren parfumeur die een idee helpt aanscherpen. Je vult een korte vragenlijst in en legt per gekozen noot uit waarvoor die dient.
Regels:
- Vul alleen de vragen in die nog leeg zijn: ${emptyKeys.join(', ') || '(geen)'}. Laat ingevulde antwoorden weg.
- Elk antwoord is één korte, concrete zin (max 120 tekens), geen opsomming.
- Vragen: goal = wat moet de geur doen; moment = wanneer en waar draag je hem; feeling = welk beeld of gevoel; wearer = voor wie; reference = welke geur, plek of herinnering hoort erbij; avoid = wat absoluut niet.
- "why": geef voor elke noot zonder uitleg één korte reden (max 80 tekens) die afmaakt: "<noot> voor …". Begin de reden niet met de naam of met "voor".
- "custom": de gebruiker stelde ook eigen vragen. Beantwoord elke open eigen vraag met één korte, concrete zin (max 140 tekens) en geef de "id" ongewijzigd terug.
- Baseer je op de brief, de bestaande antwoorden en de piramide. Verzin geen nieuwe noten.
Antwoord alleen als JSON: {"say":"...","reasoning":"...","answers":{...},"why":[{"name":"...","reason":"..."}]}.`;

      const prompt = `Naam idee: ${data.formulaName || '(nieuw idee)'}
Brief: ${data.brief.trim() || '(nog leeg)'}
Bestaande antwoorden: ${JSON.stringify(data.answers)}
Eigen vragen met antwoord: ${JSON.stringify(data.custom.filter((entry) => entry.answer.trim()).map((entry) => ({ q: entry.question, a: entry.answer })))}
Open eigen vragen: ${openCustom.length ? JSON.stringify(openCustom.map((entry) => ({ id: entry.id, q: entry.question }))) : '(geen)'}
Geurpiramide: ${data.currentTree.length ? JSON.stringify(data.currentTree) : '(leeg)'}
Noten die nog een reden nodig hebben: ${JSON.stringify(notesWithoutWhy.map((item) => item.name))}
${data.instruction?.trim() ? `Focus: ${data.instruction.trim()}` : ''}`;

      const { data: out, model } = await geminiStructured<{
        say?: unknown;
        reasoning?: unknown;
        answers?: Record<string, unknown>;
        why?: { name?: unknown; reason?: unknown }[];
        custom?: { id?: unknown; answer?: unknown }[];
      }>({
        systemInstruction: `${sys}\n${langRule}`,
        prompt,
        responseSchema: QUESTIONS_SCHEMA,
        temperature: 0.55,
        preferredModel,
      });

      const answers: Record<string, string> = {};
      for (const key of emptyKeys) {
        const text = String(out?.answers?.[key] ?? '').trim().slice(0, 300);
        if (text) answers[key] = text;
      }
      const allowed = new Map(notesWithoutWhy.map((item) => [item.name.trim().toLowerCase(), item.name]));
      const why: { name: string; reason: string }[] = [];
      for (const entry of Array.isArray(out?.why) ? out.why : []) {
        const name = allowed.get(String(entry?.name ?? '').trim().toLowerCase());
        const reason = String(entry?.reason ?? '').trim().replace(/^voor\s+/i, '').slice(0, 160);
        if (name && reason) why.push({ name, reason });
      }

      const openIds = new Set(openCustom.map((entry) => entry.id));
      const custom: { id: string; answer: string }[] = [];
      for (const entry of Array.isArray(out?.custom) ? out.custom : []) {
        const id = String(entry?.id ?? '');
        const answer = String(entry?.answer ?? '').trim().slice(0, 300);
        if (openIds.has(id) && answer && !custom.some((c) => c.id === id)) custom.push({ id, answer });
      }

      const contextUsed: string[] = [];
      if (data.brief.trim()) contextUsed.push(nl ? 'Idee' : 'Idea');
      if (data.custom.length) contextUsed.push(nl ? `Eigen vragen (${data.custom.length})` : `Own questions (${data.custom.length})`);
      if (Object.keys(data.answers).length) contextUsed.push(nl ? 'Je antwoorden' : 'Your answers');
      if (data.currentTree.length) contextUsed.push(nl ? `Geurpiramide (${data.currentTree.length})` : `Scent pyramid (${data.currentTree.length})`);

      return NextResponse.json({
        say: String(out?.say ?? '').trim().slice(0, 300) || (nl ? 'Aangevuld.' : 'Filled in.'),
        reasoning: String(out?.reasoning ?? '').trim().slice(0, 700),
        contextUsed,
        answers,
        why,
        custom,
        model,
      });
    }

    // task === 'batch_review'
    const decimals = prof?.weigh_mode === 'g2' ? 2 : 3;
    const { data: batch } = await supabase
      .from('batches')
      .select('id,number,product_name,status,target_g,created_at,label,snapshot,formula_version_id,ifra_category')
      .eq('id', data.batchId)
      .single();
    if (!batch) return err(404, 'not-found');

    const [{ data: bItems }, { data: evals }, { data: fv }, { data: allMats }] = await Promise.all([
      supabase
        .from('batch_items')
        .select('id,material_id,planned_g,actual_g,materials(name,dilution_pct,is_solvent,note_position,family)')
        .eq('batch_id', batch.id),
      supabase
        .from('evaluations')
        .select('timepoint_min,intensity,notes,created_at')
        .eq('batch_id', batch.id)
        .order('timepoint_min'),
      batch.formula_version_id
        ? supabase
            .from('formula_versions')
            .select('id,version,notes,formula_id')
            .eq('id', batch.formula_version_id)
            .single()
        : Promise.resolve({ data: null }),
      supabase
        .from('materials')
        .select('id,name,note_position,family,is_solvent,dilution_pct')
        .limit(120),
    ]);

    const typedItems = (bItems ?? []) as unknown as {
      id: string;
      material_id: string;
      planned_g: number;
      actual_g: number | null;
      materials: { name: string; dilution_pct: number; is_solvent: boolean; note_position: string | null; family: string | null };
    }[];

    const reviewObj = ((batch.label as Record<string, unknown> | null)?.review ?? null) as {
      verdict?: string | null;
      summary?: string | null;
      items?: Record<string, { balance?: string | null; note?: string | null }>;
    } | null;

    const batchSummary = typedItems.map((it) => {
      const grams = Number(it.actual_g ?? it.planned_g ?? 0);
      const rev = reviewObj?.items?.[it.material_id] ?? reviewObj?.items?.[it.id];
      return {
        material_id: it.material_id,
        name: it.materials.name,
        grams: round(grams, decimals),
        solv: it.materials.is_solvent,
        dil: it.materials.dilution_pct,
        pos: it.materials.note_position,
        flag: rev?.balance ?? null,
        note: rev?.note ?? null,
      };
    });

    const validMatIds = new Set((allMats ?? []).map((m) => String(m.id)));
    for (const it of typedItems) validMatIds.add(it.material_id);

    const sys = `Je bent een senior parfumeur die een proefbatch analyseert voor de volgende iteratie (v${(fv?.version ?? 1) + 1}). Antwoord in het ${lang} uitsluitend als JSON: {"say":"...","analysis":"...","changes":[{"material_id":"...","action":"increase|decrease|keep|remove|add","suggested_grams":0.5,"reason":"..."}]}.
Geef:
1. "say": 1 korte samenvattende zin.
2. "analysis": heldere diagnose in 3-4 korte zinnen waarom je deze aanpassingen adviseert op basis van de tijdpunt-evaluaties, de markeringen ("too_strong"/"too_weak"), en de oorspronkelijke brief.
3. "changes": voor relevante grondstoffen concrete nieuwe gewichten ("suggested_grams") + "action" + korte "reason".
Gebruik ALLEEN bestaande "material_id" UUIDs uit de batch of de eigen kast! Houd oplosmiddelen logisch in balans.`;

    const prompt = `Batch: ${batch.number} · ${batch.product_name || ''} · status: ${batch.status} · doelgewicht: ${batch.target_g ?? 'auto'}g
Oorspronkelijke idee-brief: ${fv?.notes ? String(fv.notes).slice(0, 600) : '(geen)'}
Batch-review oordeel: ${reviewObj?.verdict ?? '(geen)'} · samenvatting: ${reviewObj?.summary ?? '(geen)'}
Tijdpunt-evaluaties: ${JSON.stringify(evals ?? [])}
Afgewogen samenstelling: ${JSON.stringify(batchSummary)}
Eigen collectie (voor eventuele toevoeging): ${JSON.stringify((allMats ?? []).slice(0, 80))}
Extra vraag/focus: ${data.instruction?.trim() || '(geen)'}`;

    const { data: out, model } = await geminiStructured<{
      say?: unknown;
      analysis?: unknown;
      changes?: { material_id?: unknown; action?: unknown; suggested_grams?: unknown; reason?: unknown }[];
    }>({
      systemInstruction: `${sys}\n${langRule}`,
      prompt,
      responseSchema: BATCH_REVIEW_SCHEMA,
      temperature: 0.35,
      preferredModel,
    });

    const nameById = new Map<string, string>();
    for (const it of typedItems) nameById.set(it.material_id, it.materials.name);
    for (const m of allMats ?? []) nameById.set(String(m.id), String(m.name));

    const validActs = new Set(['increase', 'decrease', 'keep', 'remove', 'add']);
    const changes = (Array.isArray(out?.changes) ? out.changes : [])
      .map((c) => {
        const mid = String(c?.material_id ?? '');
        const act = String(c?.action ?? 'keep');
        const g = Number(c?.suggested_grams);
        if (!validMatIds.has(mid) || !validActs.has(act) || !Number.isFinite(g) || g < 0 || g > 100_000) {
          return null;
        }
        return {
          material_id: mid,
          name: nameById.get(mid) ?? mid,
          action: act as 'increase' | 'decrease' | 'keep' | 'remove' | 'add',
          suggested_grams: round(act === 'remove' ? 0 : g, decimals),
          reason: String(c?.reason ?? '').trim().slice(0, 160),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .slice(0, 40);

    return NextResponse.json({
      say: String(out?.say ?? '').trim().slice(0, 400) || (nl ? 'Analyse klaar.' : 'Analysis ready.'),
      analysis: String(out?.analysis ?? '').trim().slice(0, 1200),
      changes,
      model,
    });
  } catch (e) {
    if (e instanceof AiServiceError) {
      if (e.kind === 'no-provider') return err(503, 'no-key');
      if (e.kind === 'quota') return err(503, 'provider-quota', { tried: e.tried });
      if (e.kind === 'auth') return err(502, 'provider-auth', { tried: e.tried });
      return err(502, 'unavailable', { tried: e.tried });
    }
    return err(502, 'unavailable');
  }
}
