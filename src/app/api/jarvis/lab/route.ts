import { NextResponse } from 'next/server';
import { lumenStyleRule, parseAccountPrefs } from '@/lib/prefs';
import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { limitResponse, takeAi } from '@/lib/ai/limit'; // WP-E
import { AiServiceError, geminiStructured } from '@/lib/ai/gemini';
import {
  getProviderStatuses,
  readPreferredAiModel,
  VALID_AI_MODEL_IDS,
} from '@/lib/ai/providers';
import { applyLabActions, sanitizeLabActions, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { carrierGrams, maxSafeInConcentrate } from '@/lib/formulas/product';
import { resolveMaterials } from '@/lib/formulas/atelier';
import { pureGrams, round, totals } from '@/lib/formulas/calc';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import {
  CLASSIC_ACCORDS,
  fallbackTypicalPct,
  lookupKnowledge,
  maxSafeGrams,
} from '@/lib/formulas/knowledge';
import { buildFormulaIfraMaps } from '@/lib/ifra';
import { withEffectiveIfra } from '@/lib/ifra/effective';
import { checkIfra } from '@/lib/ifra/check';
import { IFRA_CATS } from '@/lib/materials';
import { SCENT_FAMILIES } from '@/lib/materials/families';
import { MATERIAL_COLS, type MaterialRow } from '@/lib/types/materials';

const VALID_CATS = new Set<string>(IFRA_CATS);

const BodySchema = z.object({
  formulaId: z.string().uuid(),
  versionId: z.string().uuid(),
  message: z.string().trim().min(1).max(1000),
  category: z.string().refine((v) => VALID_CATS.has(v), 'invalid-category'),
  model: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v)).optional(),
  targetGrams: z.number().positive().max(100_000).nullable().optional(),
  productPct: z.number().min(0.5).max(60).nullable().optional(),
  items: z
    .array(
      z.object({
        material_id: z.string().uuid(),
        grams: z.number().min(0).max(100_000),
        flag: z.enum(['strong', 'weak']).nullable().optional(),
        muted: z.boolean().optional(),
      }),
    )
    .max(80)
    .default([]),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1000),
      }),
    )
    .max(12)
    .default([]),
});

const ACTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    t: {
      type: Type.STRING,
      description:
        'Action type: set_formula | upsert_line | adjust_line | remove_line | replace_line | scale_target | set_concentrate | fill_solvent | clamp_ifra | set_category | set_flag | clear | update_material',
    },
    material_id: { type: Type.STRING, description: 'Exact UUID from cabinet or current scale' },
    from_id: { type: Type.STRING },
    to_id: { type: Type.STRING },
    solvent_id: { type: Type.STRING },
    grams: { type: Type.NUMBER },
    factor: { type: Type.NUMBER },
    delta_g: { type: Type.NUMBER },
    target_g: { type: Type.NUMBER },
    concentrate_pct: { type: Type.NUMBER },
    category: { type: Type.STRING },
    flag: { type: Type.STRING, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          material_id: { type: Type.STRING },
          grams: { type: Type.NUMBER },
        },
        required: ['material_id', 'grams'],
      },
    },
    patch: {
      type: Type.OBJECT,
      properties: {
        note_position: { type: Type.STRING, description: 'top | heart | base' },
        family: { type: Type.STRING },
        odor_desc: { type: Type.STRING },
        strength: { type: Type.INTEGER, description: '1 to 4' },
        tenacity_hours: { type: Type.NUMBER },
      },
    },
  },
  required: ['t'],
};

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: {
      type: Type.STRING,
      description: 'Concise, practical reply explaining what was done or advised (max 3-4 sentences).',
    },
    reasoning: {
      type: Type.STRING,
      description:
        'Concrete explanation of WHY these choices were made based on the user brief, stock levels, scent pyramid balance, typical dosages, evaluations, and IFRA limits.',
    },
    actions: {
      type: Type.ARRAY,
      items: ACTION_SCHEMA,
      description: 'Structured actions to apply directly to the lab formula or material metadata. Empty if advisory only.',
    },
  },
  required: ['say', 'reasoning', 'actions'],
};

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
    .select('locale,ai_enabled,weigh_mode,layout')
    .eq('id', user.id)
    .single();
  if (prof && prof.ai_enabled === false) return err(403, 'ai-off');

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await supabase
    .from('chat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'user')
    .gte('created_at', since);
  if ((count ?? 0) >= 24) return err(429, 'local-rate-limit', { retryAfterSec: 20 });

  const take = await takeAi(supabase, 'jarvis_lab'); // WP-E
  if (!take.ok) return limitResponse(take); // WP-E

  if (!getProviderStatuses().some((p) => p.configured)) return err(503, 'no-key');

  const { formulaId, versionId, message, category, model: bodyModel, targetGrams, items, history } = parsed.data;
  /** Met een productkeuze is de weegschaal het concentraat; de drager rekent de app zelf. */
  const productPct = parsed.data.productPct ?? null;
  const preferredModel = bodyModel ?? readPreferredAiModel(prof?.layout);
  const nl = prof?.locale !== 'en';
  const decimals = prof?.weigh_mode === 'g2' ? 2 : 3;

  const [{ data: formula }, { data: versionRows }, { data: materialRows }, { data: lotRows }] = await Promise.all([
    supabase.from('formulas').select('id,code,name,scent_ideas').eq('id', formulaId).single(),
    supabase
      .from('formula_versions')
      .select('id,version,notes,ifra_category,created_at')
      .eq('formula_id', formulaId)
      .order('version'),
    supabase.from('materials').select(MATERIAL_COLS),
    supabase.from('material_lots').select('material_id,qty_g'),
  ]);

  if (!formula) return err(404, 'not-found');

  const versions = (versionRows ?? []) as { id: string; version: number; notes: string | null; ifra_category: string; created_at: string }[];
  const versionIds = versions.map((v) => v.id);
  const currentVersion = versions.find((v) => v.id === versionId) ?? versions[versions.length - 1];

  const { data: evalRows } = versionIds.length
    ? await supabase
        .from('evaluations')
        .select('formula_version_id,timepoint_min,intensity,notes,created_at')
        .in('formula_version_id', versionIds)
        .order('created_at', { ascending: false })
        .limit(8)
    : { data: [] };

  const rawMaterials = (materialRows ?? []) as unknown as MaterialRow[];
  /* Effectieve IFRA (IFRA 51-referentie + eigen waarden), zodat de assistent dezelfde limieten ziet als de editor. */
  const resolved = resolveMaterials(withEffectiveIfra(rawMaterials));
  const byId = new Map(resolved.map((m) => [m.id, m]));
  const rawById = new Map(rawMaterials.map((m) => [m.id, m]));
  const validIds = new Set(resolved.map((m) => m.id));
  const idByName = new Map<string, string>();
  for (const m of resolved) {
    idByName.set(m.name.trim().toLowerCase(), m.id);
  }

  const solventIds = new Set(
    resolved
      .filter((m) => m.isSolvent || /\b(alcohol|alcool|ethanol|dpg|dipropylene)\b/i.test(m.name))
      .map((m) => m.id),
  );
  const defaultSolventId = [...solventIds][0] ?? null;

  const stock: Record<string, number> = {};
  for (const lot of lotRows ?? []) {
    stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);
  }

  const currentLines = items
    .filter((i) => validIds.has(i.material_id))
    .map((i) => ({
      material_id: i.material_id,
      grams: i.grams,
      flag: i.flag ?? null,
      muted: Boolean(i.muted),
    }));
  const activeLines = currentLines.filter((l) => !l.muted);
  const currentTotalG = activeLines.reduce((s, l) => s + l.grams, 0);
  const calcTotals = totals(
    activeLines.map((l, idx) => {
      const m = byId.get(l.material_id)!;
      return { id: String(idx), grams: l.grams, dilutionPct: m.dilutionPct, isSolvent: m.isSolvent };
    }),
  );
  const pureConcTotal = activeLines.reduce((s, l) => {
    const m = byId.get(l.material_id)!;
    if (m.isSolvent) return s;
    return s + pureGrams({ id: l.material_id, grams: l.grams, dilutionPct: m.dilutionPct, isSolvent: false });
  }, 0);

  const refTotal = targetGrams ?? (currentTotalG > 0 ? currentTotalG : 10);

  const activeIdSet = new Set(currentLines.map((l) => l.material_id));
  const prioritized = [...resolved].sort((a, b) => {
    const aActive = activeIdSet.has(a.id) ? 1 : 0;
    const bActive = activeIdSet.has(b.id) ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    const aStk = stock[a.id] != null && stock[a.id] > 0 ? 1 : 0;
    const bStk = stock[b.id] != null && stock[b.id] > 0 ? 1 : 0;
    if (aStk !== bStk) return bStk - aStk;
    return a.name.localeCompare(b.name);
  });

  // Compact grounded cabinet representation — past alle stoffen tot 180 items ruim onder 8K TPM
  const cabinetSlice = prioritized.slice(0, 180);
  const ultraCompact = cabinetSlice.length > 90;
  const cabinet = cabinetSlice.map((m) => {
    const raw = rawById.get(m.id);
    const k = lookupKnowledge(raw?.cas, m.name);
    const typ = k?.typicalPct ?? fallbackTypicalPct(m.strength);
    const lim = m.ifra?.[category];
    const entry: Record<string, unknown> = {
      material_id: m.id,
      n: m.name,
    };
    if (m.isSolvent || solventIds.has(m.id)) entry.solv = true;
    if (m.dilutionPct < 100) entry.dil = m.dilutionPct;
    if (m.notePosition) entry.pos = m.notePosition;
    if (m.family) entry.fam = m.family;
    if (m.odorDesc && !ultraCompact) entry.odor = m.odorDesc.slice(0, 50);
    else if (m.odorDesc && activeIdSet.has(m.id)) entry.odor = m.odorDesc.slice(0, 50);
    if (m.strength) entry.str = m.strength;
    if (stock[m.id] != null) entry.stk = round(stock[m.id], 2);
    if (lim != null) entry.ifra = lim;
    else if (m.noStandard) entry.ifra = 'none';
    if (typ) entry.typ = typ;
    return entry;
  });

  const scaleSummary = currentLines.map((l) => {
    const m = byId.get(l.material_id)!;
    const raw = rawById.get(l.material_id);
    const k = lookupKnowledge(raw?.cas, m.name);
    const pg = m.isSolvent ? 0 : l.grams * (m.dilutionPct / 100);
    const maxInfo = productPct
      ? maxSafeInConcentrate(m, category, Math.max(0, currentTotalG - l.grams), productPct, decimals)
      : maxSafeGrams(m, category, Math.max(0, currentTotalG - l.grams), refTotal, decimals);
    return {
      material_id: l.material_id,
      n: m.name,
      g: round(l.grams, decimals),
      /* refTotal is altijd > 0: targetGrams is positief, anders het huidige totaal of 10 g. */
      pct_total: productPct ? (currentTotalG > 0 ? round((l.grams / currentTotalG) * 100, 2) : 0) : round((l.grams / refTotal) * 100, 2),
      pct_conc: !m.isSolvent && pureConcTotal > 0 ? round((pg / pureConcTotal) * 100, 1) : 0,
      dil: m.dilutionPct,
      pos: m.notePosition,
      flag: l.flag,
      muted: l.muted || undefined,
      max_g: maxInfo?.maxGrams ?? undefined,
      typ: k?.typicalPct ?? undefined,
    };
  });

  const versionMap = new Map(versions.map((v) => [v.id, v.version]));
  const evalSummary = (evalRows ?? []).map((e) => ({
    v: versionMap.get(e.formula_version_id as string) ?? '?',
    min: e.timepoint_min,
    int: e.intensity,
    notes: e.notes ? String(e.notes).slice(0, 140) : null,
  }));

  const scentIdeas = ((formula.scent_ideas as { items?: { name: string; position: string; family?: string | null }[] } | null)?.items ?? []).slice(0, 30);
  const validFamilyKeys = SCENT_FAMILIES.map((f) => f.key).join(', ');

  // Feitelijke contextsignalen die zijn meegegeven
  const contextUsed: string[] = [];
  if (currentLines.length > 0) {
    contextUsed.push(nl ? `Weegschaal (${currentLines.length} stoffen)` : `Scale (${currentLines.length} materials)`);
  }
  contextUsed.push(nl ? `Collectie (${cabinet.length} stoffen)` : `Collection (${cabinet.length} materials)`);
  if (currentVersion?.notes?.trim()) contextUsed.push(nl ? 'Idee-brief' : 'Idea brief');
  if (scentIdeas.length > 0) contextUsed.push(nl ? `Geurpiramide (${scentIdeas.length} noten)` : `Scent pyramid (${scentIdeas.length})`);
  if (evalSummary.length > 0) contextUsed.push(nl ? `Evaluaties (${evalSummary.length})` : `Evaluations (${evalSummary.length})`);
  contextUsed.push(`IFRA cat. ${category}`);

  const systemInstruction = `Je bent Lumen, een deskundige en veelzijdige parfumeur-copiloot in het Atelier-lab van de gebruiker.
Antwoord ALTIJD in het ${nl ? 'Nederlands (natuurlijk, concreet)' : 'English (concise, natural)'} als JSON met exact de velden: {"say": "...", "reasoning": "...", "actions": [...]}.
Regels:
1. Voer gevraagde formule-aanpassingen DIRECT uit in "actions" (de gebruiker kan alles met 1 klik terugdraaien).
   - Om een ingrediënt te verwijderen gebruik je: {"t":"remove_line","material_id":"<exacte UUID>"}!
   - Om alles te legen: {"t":"clear"}.
2. Gebruik UITSLUITEND exacte "material_id" UUIDs die voorkomen in "cabinet" of "scale". Verzin NOOIT een stof buiten de collectie van de gebruiker. Als iets ontbreekt, kies dan alleen het beste alternatief uit "cabinet" en meld dat.
3. Leg in "reasoning" (2-3 concrete zinnen) precies uit WAAROM je deze keuzes hebt gemaakt: verwijs naar de idee-brief, piramidebalans, typische dosering ("typ" = % in puur concentraat), verdunning ("dil"), voorraad ("stk") en IFRA-limiet ("ifra"/"max_g" voor cat. ${category}).
4. Spoorstoffen (Damascenon, Indol, Calone, Ambrocenide, Aldehyden) blijven extreem laag; bij "dil" < 100 heb je meer flesgram nodig. Zeg nooit dat een formule "100% veilig" of "wettelijk conform" is.
5. Bij louter informatieve vragen laat je "actions": [].
${productPct
    ? `6a. De weegschaal is de FORMULE: de grondstoffen zoals de gebruiker ze afweegt (eventueel verdund, DPG mag als grondstof). Alcohol komt er pas bij "batch maken" bij; IFRA wordt getoetst op een parfum van ${productPct}%. Voeg nooit ethanol of parfumalcohol toe en gebruik geen fill_solvent; DPG of een ander oplosmiddel alleen als de gebruiker daar zelf om vraagt. "ifra" en "max_g" gelden al voor het eindproduct op ${productPct}%.
`
    : ''}6. "update_material" gebruik je alleen als gevraagd wordt metadata aan te vullen. Toegestane family-sleutels: ${validFamilyKeys}.
7. Actietypes:
   - {"t":"remove_line","material_id":"..."}
   - {"t":"upsert_line","material_id":"...","grams":0.5}
   - {"t":"adjust_line","material_id":"...","factor":1.2} of {"t":"adjust_line","material_id":"...","delta_g":-0.2}
   - {"t":"replace_line","from_id":"...","to_id":"...","grams":0.5}
   - {"t":"set_formula","target_g":10,"items":[{"material_id":"...","grams":0.5}]}
   - {"t":"scale_target","target_g":30}
${productPct
    ? `   - {"t":"set_concentrate","concentrate_pct":18} (verandert alleen hoeveel concentraat er in het eindproduct gaat)`
    : `   - {"t":"set_concentrate","concentrate_pct":18,"target_g":30}
   - {"t":"fill_solvent","target_g":10,"solvent_id":"..."}`}
   - {"t":"clamp_ifra"}
   - {"t":"set_category","category":"4"}
   - {"t":"set_flag","material_id":"...","flag":"strong"|"weak"|null}
   - {"t":"clear"}
   - {"t":"update_material","material_id":"...","patch":{"note_position":"top|heart|base","family":"...","odor_desc":"...","strength":2,"tenacity_hours":24}}
${lumenStyleRule(parseAccountPrefs(prof?.layout).lumen)}`;

  const historyText = history
    .map((m) => `${m.role === 'user' ? 'Gebruiker' : 'Lumen'}: ${m.content}`)
    .join('\n');

  const prompt = `Formule: ${formula.name} (${formula.code}) · v${currentVersion?.version ?? 1}
Brief / notities: ${currentVersion?.notes?.slice(0, 500) || '(geen)'}
Geurideeën (uit inspiratie-tab): ${scentIdeas.length ? JSON.stringify(scentIdeas) : '(geen)'}
IFRA-categorie: ${category} · ${productPct ? `Concentraat op de weegschaal: ${round(currentTotalG, decimals)} g · Eindproduct: ${productPct}% concentraat in de drager` : `Doelgewicht: ${targetGrams ?? 'auto'} g · Huidig totaal: ${round(currentTotalG, decimals)} g · Concentraat: ${round(calcTotals.concentratePct, 1)}%`}
Klassieke akkoorden (referentie):
- ${CLASSIC_ACCORDS.slice(0, 6).join('\n- ')}

Huidige weegschaal ("scale"): ${JSON.stringify(scaleSummary)}
Recente evaluaties: ${evalSummary.length ? JSON.stringify(evalSummary) : '(geen)'}
Eigen collectie van gebruiker ("cabinet", ${cabinet.length} items): ${JSON.stringify(cabinet)}

${historyText ? `Eerder gesprek:\n${historyText}\n` : ''}Gebruiker: ${message}`;

  try {
    const { data: raw, model } = await geminiStructured<{ say?: unknown; reasoning?: unknown; actions?: unknown }>({
      systemInstruction,
      prompt,
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0.4,
      preferredModel,
    });

    const say = String(raw?.say ?? '').trim().slice(0, 1200) || (nl ? 'Aangepast.' : 'Updated.');
    const reasoning = String(raw?.reasoning ?? '').trim().slice(0, 1200);
    const rawActionsCount = Array.isArray(raw?.actions) ? raw.actions.length : 0;
    const actions = sanitizeLabActions(raw?.actions, validIds, solventIds, idByName).filter(
      (a) => !productPct || a.t !== 'fill_solvent',
    );
    const simPct = productPct
      ? ([...actions].reverse().find((a): a is Extract<LabJarvisAction, { t: 'set_concentrate' }> => a.t === 'set_concentrate')?.concentrate_pct ?? productPct)
      : null;

    const warnings: string[] = [];
    if (rawActionsCount > 0 && actions.length === 0) {
      warnings.push(
        nl
          ? 'Lumen stelde een wijziging voor buiten je eigen collectie of zonder geldig ID; daarom is de weegschaal niet gewijzigd.'
          : 'Lumen proposed a change outside your collection or without a valid ID, so the scale was not modified.',
      );
    }

    const formulaActions = actions.filter((a) => a.t !== 'update_material' && !(productPct && a.t === 'set_concentrate'));
    if (formulaActions.length > 0) {
      const sim = applyLabActions(
        {
          lines: currentLines.map((l) => ({ material_id: l.material_id, grams: l.grams, flag: l.flag })),
          category,
          targetGrams: targetGrams ?? null,
        },
        formulaActions,
        byId,
        defaultSolventId,
        decimals,
      );

      const simConcG = sim.state.lines.reduce((sum, l) => sum + Math.max(0, l.grams), 0);
      const carrierLine = simPct && simConcG > 0
        ? [{ id: 'carrier', materialId: '', name: '', grams: carrierGrams(simConcG, simPct), dilutionPct: 100, isSolvent: true, limits: null, noStandard: false }]
        : [];
      const simLines = sim.state.lines
        .filter((l) => l.grams > 0)
        .map((l, idx) => {
          const m = byId.get(l.material_id)!;
          return {
            id: String(idx),
            materialId: l.material_id,
            name: m.name,
            grams: l.grams,
            dilutionPct: m.dilutionPct,
            isSolvent: m.isSolvent,
            limits: m.ifra,
            noStandard: m.noStandard,
            eff: m.eff,
          };
        });

      const direct = checkIfra([...simLines, ...carrierLine], sim.state.category);
      const overs = direct.results.filter((r) => r.status === 'over');
      /* Een 'over'-resultaat heeft altijd een limiet (0 bij verboden). */
      for (const o of overs.slice(0, 3)) {
        warnings.push(
          nl
            ? `IFRA ${sim.state.category}: ${o.name} zit op ${round(o.actualPct, 3)}% (limiet ${round(o.limitPct!, 2)}%).`
            : `IFRA ${sim.state.category}: ${o.name} is at ${round(o.actualPct, 3)}% (limit ${round(o.limitPct!, 2)}%).`,
        );
      }

      const { constituents, annexByMaterial } = buildFormulaIfraMaps(rawMaterials);
      if (Object.keys(constituents).length > 0) {
        const cum = cumulativeIfra(
          [...simLines, ...carrierLine].map((l) => {
            if (l.id === 'carrier') return { id: l.id, grams: l.grams, dilutionPct: 100, isSolvent: true, name: '', composition: null };
            const m = byId.get(l.materialId)!;
            const rawM = rawById.get(l.materialId);
            const annex =
              annexByMaterial[l.materialId] ??
              (rawM?.parent_id ? annexByMaterial[rawM.parent_id] : undefined);
            return {
              id: l.id,
              grams: l.grams,
              dilutionPct: l.dilutionPct,
              isSolvent: l.isSolvent,
              name: l.name,
              composition: mergeComposition(m.allergens, annex),
            };
          }),
          constituents,
          sim.state.category,
        );
        for (const r of cum.rows.filter((x) => x.status === 'over').slice(0, 2)) {
          warnings.push(
            nl
              ? `Cumulatief ${r.label}: ${round(r.pct, 3)}% > ${round(r.limitPct, 2)}%.`
              : `Cumulative ${r.label}: ${round(r.pct, 3)}% > ${round(r.limitPct, 2)}%.`,
          );
        }
      }

      const shortCount = sim.state.lines.filter(
        (l) => stock[l.material_id] != null && l.grams > stock[l.material_id] + 0.0005,
      ).length;
      if (shortCount > 0) {
        warnings.push(
          nl
            ? `${shortCount} ${shortCount === 1 ? 'grondstof overschrijdt' : 'grondstoffen overschrijden'} je huidige voorraad.`
            : `${shortCount} ${shortCount === 1 ? 'material exceeds' : 'materials exceed'} your current stock.`,
        );
      }
    }

    await supabase.from('chat_messages').insert([
      {
        role: 'user',
        content: `[lab:${formula.code}] ${message}`.slice(0, 1200),
        before_snapshot: { formulaId, versionId, category, targetGrams: targetGrams ?? null, items: currentLines },
      },
      {
        role: 'assistant',
        content: say,
        actions,
      },
    ]);

    return NextResponse.json({ say, reasoning, contextUsed, actions, warnings, model });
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
