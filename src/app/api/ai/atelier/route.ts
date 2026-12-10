import { NextResponse } from 'next/server';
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
const VALID_COLORS = new Set(['sun', 'rose', 'mint', 'sky', 'lilac']);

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
    task: z.literal('moodboard'),
    formulaName: z.string().max(120).default(''),
    brief: z.string().max(2500).default(''),
    moodboardNotes: z.array(z.string().max(300)).max(30).default([]),
    currentTree: z.array(TreeItemInput).max(60).default([]),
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
    notes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          position: { type: Type.STRING, description: 'top | heart | base' },
          family: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ['name', 'position'],
      },
    },
  },
  required: ['say', 'notes'],
};

const BRIEF_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: { type: Type.STRING },
    brief: { type: Type.STRING },
  },
  required: ['say', 'brief'],
};

const MOODBOARD_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: { type: Type.STRING },
    cards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          color: { type: Type.STRING, description: 'sun | rose | mint | sky | lilac' },
        },
        required: ['text'],
      },
    },
  },
  required: ['say', 'cards'],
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
  const validFamilyKeys = SCENT_FAMILIES.map((f) => f.key).join(', ');

  try {
    if (data.task === 'scent_tree') {
      const { data: mats } = await supabase
        .from('materials')
        .select('name,note_position,family,odor_desc,is_solvent')
        .eq('is_solvent', false)
        .limit(180);

      const cabinet = (mats ?? []).map((m) => ({
        n: m.name,
        pos: m.note_position,
        fam: m.family,
        odor: m.odor_desc ? String(m.odor_desc).slice(0, 60) : undefined,
      }));

      const modeHint =
        data.mode === 'build'
          ? 'Vul de bestaande geurpiramide aan of stel een complete gebalanceerde piramide samen (minstens 2 top, 2-3 hart, 2-3 basisnoten; max 12 totaal).'
          : 'Stel 6 tot 8 concrete geurnoten voor verspreid over top, hart en basis die de gebruiker kan toevoegen (kies niet wat al in de huidige boom staat).';

      const sys = `Je bent een meester-parfumeur. Antwoord uitsluitend als JSON in het ${lang}.
${modeHint}
Gebruik bij voorkeur grondstoffen uit de eigen collectie van de gebruiker als ze echt passen bij het geschreven idee, aangevuld met klassieke geurnoten als dat nodig is.
Elke noot heeft: name (korte herkenbare naam), position ("top" | "heart" | "base"), family (bij voorkeur uit: ${validFamilyKeys}), reason (max 12 woorden waarom dit bij het idee past).`;

      const prompt = `Naam formule/idee: ${data.formulaName || '(naamloos)'}
Geschreven idee / brief: ${data.brief.trim() || '(nog leeg)'}
Brainstormkaartjes (moodboard): ${data.moodboardNotes.length ? JSON.stringify(data.moodboardNotes) : '(geen)'}
Huidige boom/piramide: ${data.currentTree.length ? JSON.stringify(data.currentTree) : '(leeg)'}
Extra wens van gebruiker: ${data.instruction?.trim() || '(geen)'}
Eigen grondstoffen in collectie (${cabinet.length}): ${JSON.stringify(cabinet)}`;

      const { data: out, model } = await geminiStructured<{
        say?: unknown;
        notes?: { name?: unknown; position?: unknown; family?: unknown; reason?: unknown }[];
      }>({
        systemInstruction: sys,
        prompt,
        responseSchema: TREE_SCHEMA,
        temperature: 0.55,
        preferredModel,
      });

      const seen = new Set<string>();
      const cleanNotes = (Array.isArray(out?.notes) ? out.notes : [])
        .map((n) => {
          const name = String(n?.name ?? '').trim().slice(0, 80);
          const posRaw = String(n?.position ?? '').toLowerCase();
          const position: Tier = posRaw === 'top' || posRaw === 'heart' || posRaw === 'base' ? posRaw : 'heart';
          const famKey = n?.family ? scentKey(String(n.family)) : '';
          const family = famKey && VALID_FAMILIES.has(famKey) ? famKey : null;
          const reason = String(n?.reason ?? '').trim().slice(0, 140);
          return { name, position, family, reason };
        })
        .filter((n) => {
          const k = n.name.toLowerCase();
          if (!n.name || seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .slice(0, 12);

      return NextResponse.json({
        say: String(out?.say ?? '').trim().slice(0, 400) || (nl ? 'Suggesties klaar.' : 'Suggestions ready.'),
        notes: cleanNotes,
        model,
      });
    }

    if (data.task === 'brief' || data.task === 'new_concept') {
      const treeContext =
        data.task === 'brief' && data.currentTree.length
          ? `Geurpiramide tot nu toe: ${JSON.stringify(data.currentTree)}`
          : '';
      const moodContext =
        data.task === 'brief' && data.moodboardNotes.length
          ? `Moodboard-kaartjes: ${JSON.stringify(data.moodboardNotes)}`
          : '';

      const sys = `Je bent een creatieve parfumeur. Schrijf of verfijn een heldere, zintuiglijke parfum-brief in het ${lang}.
Houd het praktisch en beknopt (3 tot 5 zinnen, max ~600 tekens):
- Sfeer, moment of draaggelegenheid
- Hoe de opening, het hart en de dry-down moeten aanvoelen
- Gewenste concentratie / projectie
Geef JSON terug: {"say": "...", "brief": "..."}.`;

      const prompt = `Naam idee: ${data.formulaName || '(nieuw idee)'}
Bestaande tekst / steekwoorden: ${data.brief.trim() || '(alleen de naam — bedenk een passend concept rond de naam)'}
${treeContext}
${moodContext}
${data.task === 'brief' && data.instruction?.trim() ? `Extra richting: ${data.instruction.trim()}` : ''}`;

      const { data: out, model } = await geminiStructured<{ say?: unknown; brief?: unknown }>({
        systemInstruction: sys,
        prompt,
        responseSchema: BRIEF_SCHEMA,
        temperature: 0.65,
        preferredModel,
      });

      const brief = String(out?.brief ?? '').trim().slice(0, 1900);
      return NextResponse.json({
        say: String(out?.say ?? '').trim().slice(0, 300) || (nl ? 'Brief bijgewerkt.' : 'Brief updated.'),
        brief,
        model,
      });
    }

    if (data.task === 'moodboard') {
      const sys = `Je bent een creatieve parfumeur. Bedenk 4 of 5 korte, prikkelende moodboard-kaartjes (max 90 tekens per kaartje) op basis van het geschreven idee en de geurpiramide. Antwoord in het ${lang}.
Mix aspecten: sfeerbeeld, sleutelakkoord, textuur/gevoel, draagmoment en mogelijke twist.
Kies per kaartje een kleur uit: sun, rose, mint, sky, lilac. Antwoord alleen als JSON: {"say":"...","cards":[{"text":"...","color":"..."}]}.`;

      const prompt = `Naam idee: ${data.formulaName || '(nieuw idee)'}
Geschreven idee / brief: ${data.brief.trim() || '(nog leeg)'}
Geurpiramide: ${data.currentTree.length ? JSON.stringify(data.currentTree) : '(leeg)'}
Bestaande kaartjes (niet letterlijk herhalen): ${JSON.stringify(data.moodboardNotes)}
${data.instruction?.trim() ? `Focus: ${data.instruction.trim()}` : ''}`;

      const { data: out, model } = await geminiStructured<{
        say?: unknown;
        cards?: { text?: unknown; color?: unknown }[];
      }>({
        systemInstruction: sys,
        prompt,
        responseSchema: MOODBOARD_SCHEMA,
        temperature: 0.7,
        preferredModel,
      });

      const cards = (Array.isArray(out?.cards) ? out.cards : [])
        .map((c, idx) => {
          const text = String(c?.text ?? '').trim().slice(0, 220);
          const colRaw = String(c?.color ?? '').toLowerCase();
          const palette = ['sun', 'rose', 'mint', 'sky', 'lilac'] as const;
          const color = VALID_COLORS.has(colRaw)
            ? (colRaw as (typeof palette)[number])
            : palette[idx % palette.length];
          return { text, color };
        })
        .filter((c) => c.text.length > 0)
        .slice(0, 6);

      return NextResponse.json({
        say: String(out?.say ?? '').trim().slice(0, 300) || (nl ? 'Kaartjes toegevoegd.' : 'Cards added.'),
        cards,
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

    const sys = `Je bent een senior parfumeur die een proefbatch analyseert voor de volgende iteratie (v${(fv?.version ?? 1) + 1}). Antwoord in het ${lang} uitsluitend als JSON.
Geef:
1. "say": 1 korte samenvattende zin.
2. "analysis": heldere diagnose in 3-4 korte zinnen op basis van de evaluaties (1u/4u/24u/rijping), de markeringen (te sterk / te zwak) en de oorspronkelijke brief.
3. "changes": voor alle relevante grondstoffen (en optioneel 1-2 nieuwe uit de kast) concrete nieuwe gewichten ("suggested_grams") om een betere balans voor de volgende versie te maken, plus "action" ("increase"|"decrease"|"keep"|"remove"|"add") en korte "reason".
Gebruik ALLEEN bestaande "material_id" UUIDs uit de batch of de meegeleverde kast! Houd oplosmiddelen logisch in balans met het doelgewicht.`;

    const prompt = `Batch: ${batch.number} · ${batch.product_name || ''} · status: ${batch.status} · doelgewicht: ${batch.target_g ?? 'auto'}g
Oorspronkelijke idee-brief: ${fv?.notes ? String(fv.notes).slice(0, 600) : '(geen)'}
Batch-review oordeel: ${reviewObj?.verdict ?? '(geen)'} · samenvatting: ${reviewObj?.summary ?? '(geen)'}
Tijdpunt-evaluaties: ${JSON.stringify(evals ?? [])}
Afgewogen samenstelling: ${JSON.stringify(batchSummary)}
Overige grondstoffen in eigen kast (voor eventuele toevoeging): ${JSON.stringify((allMats ?? []).slice(0, 80))}
Extra vraag/focus: ${data.instruction?.trim() || '(geen)'}`;

    const { data: out, model } = await geminiStructured<{
      say?: unknown;
      analysis?: unknown;
      changes?: { material_id?: unknown; action?: unknown; suggested_grams?: unknown; reason?: unknown }[];
    }>({
      systemInstruction: sys,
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
