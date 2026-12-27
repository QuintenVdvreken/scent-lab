import type { Metadata } from 'next';
import { plural } from '@/lib/utils/i18n/plural';
import BatchRecord, { type RecordTab } from '@/components/batches/BatchRecord';
import { resolveTab } from '@/lib/batches/tabs';
import BatchNow from '@/components/batches/now/BatchNow';
import BatchLabelPanel from '@/components/batches/BatchLabelPanel';
import { PageHeader } from '@/components/ui';
import { brusselsDay, daysBetween, isFreshNote, loadSmellData, maturationStart, nextSmell, smellSchedule } from '@/lib/smell'; // WP-F
import { devStatus, firstOpen, lastEventTime, parseWeighLabel, pendingTopUps, plannedShare, ratioTargets, rescaleFactor, storedTare, weighTotals } from '@/lib/batches/weigh';
import { nextActiveStage, parseIdeaConfig, resolveBatchWorkflow, stageIndex, stageOf, weighRes } from '@/lib/batches/calc';
import { mixedIds, openAdd, readBase } from '@/lib/batches/add';
import { glassOf, leftOf } from '@/lib/batches/mix';
import { loadParts } from '@/lib/batches/parts';
import MixPanels from '@/components/batches/mix/MixPanels';
import VariantList from '@/components/batches/mix/VariantList';
import { fill, kText } from '@/lib/i18n/wp/k';
import { mixInfoOf, tuneLog } from '@/lib/batches/mixInfo';
import { wishOf } from '@/lib/rounds';
import { batchSteps, mixMenu, nowFor, stageLabel, type NowMix } from '@/lib/batches/now';
import { todayIso } from '@/lib/batches/primary';
import Link from 'next/link';
import { readRound } from '@/lib/rounds';
import { parseAccountPrefs, withAccountDefaults } from '@/lib/prefs';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { lumenReady } from '@/lib/ai/providers';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { defaultBottleSplitFromGrams, estimatedMlFromGrams, type BatchLabelPayload } from '@/lib/batches/label';
import { actualByMaterial, asSnapshot, concText, hasFullSnapshot, labelFromSnapshot, publicFromSnapshot } from '@/lib/batches/snapshot';
import { reconstructSnapshot } from '@/lib/batches/snapshotServer';
import { makeFormat } from '@/lib/utils/format';
import { preflightText } from '@/components/batches/preflightText';
import type { PreflightCheck } from '@/lib/batches/preflight';
import BatchWeigh, { type WeighItem } from '@/components/batches/BatchWeigh';
import WeighMode from '@/components/batches/weigh/WeighMode';
import BatchComposition from '@/components/batches/BatchComposition';
import BatchScentProfile from '@/components/batches/BatchScentProfile';
import BatchReviewCard from '@/components/batches/BatchReviewCard';
import { BatchCardPanel, type CardFeedback } from '@/components/batches/BatchCardPanel';
import BatchNotesCard from '@/components/batches/BatchNotesCard';
import BatchEvaluations from '@/components/batches/BatchEvaluations';
import EvaluationDrawer from '@/components/batches/EvaluationDrawer';
import { nextVersionFromActuals, versionsFromBatch } from '@/lib/batches/nextVersion';
import { loadModules } from '@/lib/modules-server';
import BatchMoreMenu from '@/components/batches/BatchMoreMenu';
import { batchSchema } from '@/lib/batches/schema';
import { maturationDay } from '@/lib/batches/overview';

interface Item {
  id: string;
  material_id: string;
  planned_g: number;
  actual_g: number | null;
  lot_code?: string | null;
  materials: {
    name: string;
    inci: string | null;
    dilution_pct: number;
    is_solvent: boolean;
    note_position: 'top' | 'heart' | 'base' | null;
    density: number | null;
  };
}

interface BatchRow {
  id: string;
  number: string;
  product_name: string | null;
  status: string;
  locked: boolean;
  target_g: number | null;
  notes?: string | null;
  maturation_until: string | null;
  bottles: number | null;
  bottle_ml: number | null;
  label: BatchLabelPayload | null;
  ifra_category: string;
  snapshot: unknown;
  public_token: string;
  created_at: string;
  formula_version_id: string | null;
}

/** Parfum en batchnummer in het tabblad. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { data } = await (await createClient()).from('batches').select('number,product_name').eq('id', (await params).id).maybeSingle();
  return data ? { title: [data.product_name, data.number].filter(Boolean).join(' ') } : {};
}

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { t, l } = await getT();
  const modules = await loadModules();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const schema = await batchSchema(supabase);
  const batchCols = `id,number,product_name,status,locked,target_g,${schema.notes ? 'notes,' : ''}maturation_until,bottles,bottle_ml,label,ifra_category,snapshot,public_token,created_at,formula_version_id`;
  const { data: batchRaw } = await supabase.from('batches').select(batchCols).eq('id', id).single();
  const batch = batchRaw as unknown as BatchRow | null;
  if (!batch) notFound();

  const itemCols = `id,material_id,planned_g,actual_g,${schema.lotCode ? 'lot_code,' : ''}materials(name,inci,dilution_pct,is_solvent,note_position,density)`;
  const itemQuery = supabase.from('batch_items').select(itemCols).eq('batch_id', id);
  const [{ data: itemRows }, { data: profile }, { data: evals }] = await Promise.all([
    schema.position ? itemQuery.order('position') : itemQuery,
    supabase.from('profiles').select('weigh_mode,layout,ai_enabled,drops_per_ml').single(),
    supabase.from('evaluations').select('id,timepoint_min,intensity,notes,created_at').eq('batch_id', id).order('timepoint_min'),
  ]);
  const [smell, parts] = await Promise.all([loadSmellData(supabase, id), loadParts(supabase, id)]); // WP-F

  const allItems = (itemRows ?? []) as unknown as Item[];
  /* Regels van 0 g staan niet op de weeglijst (oudere batches konden ze nog hebben). */
  const items = allItems.filter((item) => Number(item.planned_g) > 0 || (item.actual_g != null && Number(item.actual_g) > 0));
  const f = makeFormat(l);
  /* Etiket, kaart en geurprofiel komen alleen uit de snapshot. Een oudere batch: één keer reconstrueren. */
  let snap = asSnapshot(batch.snapshot);
  if (!hasFullSnapshot(snap)) snap = (await reconstructSnapshot(supabase, id)) ?? snap;
  /* Wat al in het glas zat voor een toevoeging of een splitsing: die regels zijn het plan geworden en veranderen niet meer. */
  const base = readBase(snap);
  const adding = openAdd(snap);
  const mixed = mixedIds(snap);
  const weigh: WeighItem[] = items.map((item) => ({
    id: item.id,
    name: item.materials.name,
    dilution: item.materials.dilution_pct,
    isSolvent: item.materials.is_solvent,
    planned: mixed.has(item.id) && item.actual_g != null ? Number(item.actual_g) : Number(item.planned_g),
    actual: item.actual_g == null ? null : Number(item.actual_g),
    lot: item.lot_code ?? null,
    density: item.materials.density == null ? null : Number(item.materials.density),
  }));

  const { data: formulaVersion } = batch.formula_version_id
    ? await supabase.from('formula_versions').select('formula_id,version').eq('id', batch.formula_version_id).single()
    : { data: null as { formula_id: string; version: number } | null };

  /* E1: alle versies van de formule, voor het volgende vrije nummer en een versie die al uit deze batch kwam. */
  const { data: siblingRows } = formulaVersion?.formula_id
    ? await supabase.from('formula_versions').select('version,notes').eq('formula_id', formulaVersion.formula_id)
    : { data: null as { version: number | null; notes: string | null }[] | null };

  const { data: formulaRow } = formulaVersion?.formula_id
    ? await supabase.from('formulas').select('id,status,board_stages').eq('id', formulaVersion.formula_id).single()
    : { data: null as { id: string; status: string; board_stages: unknown } | null };

  const stage = stageOf(batch.status, batch.label);
  const stageNum = stageIndex(batch.status, batch.label);
  const workflow = resolveBatchWorkflow({
    profileLayout: profile?.layout,
    formulaBoardStages: formulaRow?.board_stages,
    batchLabel: batch.label,
  });
  const board = workflow.stages;
  const stageModules = workflow.modules;
  const ideaRaw = parseIdeaConfig(formulaRow?.board_stages);
  const accountPrefs = parseAccountPrefs(profile?.layout);
  const ideaConfig = { ...ideaRaw, prefs: withAccountDefaults(ideaRaw.prefs, accountPrefs) };
  const activeModules = stage ? stageModules[stage] : stageModules.review;
  const hasQr = stageNum >= 2 || Boolean(batch.label?.ingredients?.length);

  const computed = publicFromSnapshot(snap, { actual: actualByMaterial(allItems), createdOn: snap.public?.created_on ?? null });
  const card = snap.public ?? computed.card;
  const labelData = labelFromSnapshot({ ...snap, public: card });
  const suggestion = hasQr ? { ingredients: card.ingredients, allergens: card.allergens, missing: computed.missing } : null;
  const concLabelText = concText(card, l === 'nl');

  const snapshot = snap as { formula_name?: string; version?: number; notes?: string | null };
  const versionInfo = versionsFromBatch(siblingRows ?? [], formulaVersion?.version ?? snapshot.version ?? 0, batch.number, [dict.en.hFromActualNote, dict.nl.hFromActualNote]);
  const roundOf = readRound(batch.snapshot);

  const ideaHref = formulaVersion?.formula_id ? `/app/atelier/${formulaVersion.formula_id as string}` : null;
  /* planned_g is altijd een getal (en Number(null) is toch 0), dus geen extra `?? 0`. */
  const totalGrams = leftOf(items.reduce((sum, item) => sum + Number(item.actual_g ?? item.planned_g), 0), parts);
  const estimatedMl = estimatedMlFromGrams(totalGrams);
  const decimals = profile?.weigh_mode === 'g2' ? 2 : 3;


  let labelModal:
    | {
        title: string;
        studio: {
          batchId: string;
          number: string;
          productName: string;
          version: number | null;
          bottleMl: number;
          bottles: number | null;
          locale: string;
          concentratePct: number | null;
          concentrationLabel: string | null;
          publicUrl: string;
          qrSize: number;
          qrPath: string;
          L: Record<string, string>;
        };
      }
    | undefined;

  const showCard = hasQr && Boolean(batch.public_token);
  const [{ data: cardRow }, { data: feedbackRows }] = showCard
    ? await Promise.all([
        supabase.from('batch_cards').select('story,maker,feedback_open').eq('batch_id', id).maybeSingle(),
        supabase.from('batch_feedback').select('id,name,rating,words,created_at').eq('batch_id', id).order('created_at', { ascending: false }).limit(100),
      ])
    : [{ data: null }, { data: null }];
  const cardInfo = cardRow as { story: string; maker: string | null; feedback_open: boolean } | null;

  if (hasQr && batch.public_token) {
    const hdrs = await headers();
    const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host') ?? 'localhost:3000';
    const proto = hdrs.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
    const publicPath = `/b/${batch.public_token}`;
    const qrTargetUrl = `${proto}://${host}${publicPath}`;

    const qr = QRCode.create(qrTargetUrl, { errorCorrectionLevel: 'M' });
    const qrSize = qr.modules.size;
    const parts: string[] = [];
    for (let row = 0; row < qrSize; row++) {
      for (let col = 0; col < qrSize; col++) {
        if (qr.modules.get(row, col)) parts.push(`M${col},${row}h1v1h-1z`);
      }
    }
    const qrPath = parts.join('');

    const concentratePct = card.concentrate_pct;
    const split = defaultBottleSplitFromGrams(totalGrams || Number(batch.target_g ?? 10));
    const bottleMl = batch.bottle_ml == null ? split.bottle_ml : Number(batch.bottle_ml);
    const concentrationLabel = concLabelText;

    labelModal = {
      title: t('labelFor').replace('{number}', batch.number),
      studio: {
        batchId: batch.id,
        number: batch.number,
        productName: batch.product_name ?? snapshot.formula_name ?? batch.number,
        version: labelData.version ?? snapshot.version ?? null,
        bottleMl,
        bottles: batch.bottles == null ? null : Number(batch.bottles),
        locale: l,
        concentratePct,
        concentrationLabel,
        publicUrl: publicPath,
        qrSize,
        qrPath,
        L: dict[l],
      },
    };
  }

  /* Gemaakt met open controles: de codes staan in de snapshot, de zinnen maken we opnieuw. */
  const preflightOpen: PreflightCheck[] = snap.preflight?.checks ?? (snap.preflight?.open ?? []).map((code) => ({ code, level: 'warn' as const }));
  const purposeText = snap.preflight?.purpose === 'sale' ? t('bPurposeSale') : snap.preflight?.purpose === 'gift' ? t('bPurposeGift') : null;
  const checkTexts = preflightOpen.map((c) => preflightText(c, dict[l], f, String(batch.ifra_category)));

  const showLots = activeModules.includes('lotNumbers');
  /* Wat de weegtabel, de weegmodus en het Nu-paneel allemaal nodig hebben. */
  const tolerance = ideaConfig.prefs.tolerancePct ?? 1;
  const weighModeKey = String(profile?.weigh_mode ?? 'g3');
  const dropsPerMl = profile?.drops_per_ml != null && Number(profile.drops_per_ml) > 0 ? Number(profile.drops_per_ml) : 20;
  const unmeasured = Array.isArray((batch.label as { unmeasured?: unknown } | null)?.unmeasured) ? (batch.label as { unmeasured: string[] }).unmeasured : [];
  const weighLabel = parseWeighLabel(batch.label);
  const showWeighTable = activeModules.includes('weighTable');
  const showBatchReview = activeModules.includes('batchReview');
  const showComposition = activeModules.includes('composition');
  const showScentProfile = activeModules.includes('scentProfile');
  const showNotesCard = activeModules.includes('batchNotes');
  const showPackaging = activeModules.includes('packagingQr');
  const showEvaluations = activeModules.includes('evaluations');
  const rejected = batch.status === 'rejected';
  /* Wat je rook bij het bijsturen is nog geen beoordeling van de gerijpte batch. */
  const freshNotes = (evals ?? []).filter((e) => isFreshNote(e.timepoint_min, smell.drydowns[e.id as string]));
  const evalCount = (evals ?? []).length - freshNotes.length;

  /* Het Nu-paneel: voortgang van het wegen (met herschaalde doelen), de afwijkingen en het ruikschema. */
  /* Tijdens een toevoeging telt het Nu-paneel alleen wat er nog bij moet. */
  const nowItems = adding ? weigh.filter((item) => !mixed.has(item.id)) : weigh;
  const lines = nowItems.map((item) => ({ id: item.id, planned: item.planned, res: weighRes(weighModeKey, item.density ?? null, dropsPerMl), isSolvent: item.isSolvent }));
  const values = Object.fromEntries(nowItems.map((item) => [item.id, item.actual]));
  /* Doelen die de verhouding houden (C1); een regel die na een herschaling niet bijgevuld werd, valt zo op. */
  const targets = ratioTargets(lines, values, weighLabel);
  const notTopped = pendingTopUps(lines, values, weighLabel);
  const totals = weighTotals(lines, values, targets, weighLabel.skips);
  const open1 = firstOpen(lines, values);
  const weighInfo = {
    done: totals.done,
    total: totals.total,
    grams: totals.grams,
    target: totals.target,
    lastAt: lastEventTime(weighLabel),
    tare: weighLabel.tare,
    weighedMaterials: items.filter((item) => item.actual_g != null).map((item) => item.material_id),
  };
  const concentrate = {
    grams: totals.grams,
    target: totals.target,
    deltaPct: totals.deltaPct,
    out: nowItems.flatMap((item, i) => {
      if (item.actual == null || weighLabel.skips[item.id] || unmeasured.includes(item.id)) return [];
      const status = devStatus(targets[item.id], item.actual, weighLabel.tol[item.id] ?? tolerance, lines[i].res);
      return status.band === 'ok' ? [] : [{ id: item.id, name: item.name, dg: status.dg, dpct: status.dpct, ...(notTopped[item.id] ? { topup: true } : {}) }];
    }),
    notToppedUp: Object.keys(notTopped).length,
    unmeasured: unmeasured.length,
    skipped: Object.keys(weighLabel.skips).length,
    /* Concentraat + draagstof apart (B8): "Concentraat 9,241 g + ethanol 41,020 g = 50,261 g · 18,4 %". */
    carrier: !adding && weigh.some((item) => item.isSolvent)
      ? {
          grams: weigh.filter((item) => item.isSolvent).reduce((sum, item) => sum + (item.actual ?? 0), 0),
          name: weigh.filter((item) => item.isSolvent).length === 1 ? weigh.find((item) => item.isSolvent)!.name : null,
          /* De sterkte van het plan, om de echte sterkte ernaast te zetten (C1). */
          plannedPct: plannedShare(lines) * 100,
        }
      : null,
  };
  const today = todayIso();
  const defaultDays = ideaConfig.prefs.defaultMaturationDays ?? undefined;
  const smellPoints = smellSchedule(
    { maturation_until: batch.maturation_until, maturation_days: smell.maturationDays },
    (evals ?? []).filter((e) => !freshNotes.includes(e)).map((e) => ({ created_at: e.created_at as string, drydown: smell.drydowns[e.id as string] ?? null })),
    new Date(),
    defaultDays,
  );
  const nextSmellPoint = nextSmell(smellPoints, today);
  /* Dezelfde dagtelling als het dashboard en het bord (lib/batches/overview). */
  const dayOf = stage === 'macerating' && batch.maturation_until ? maturationDay(batch.maturation_until, smell.maturationDays, today, defaultDays) : null;
  /* "Maak v{n} van de gewogen gewichten": alleen met een formule en een volledige snapshot van bij het aanmaken. */
  const original = asSnapshot(batch.snapshot);
  const materialOf = new Map(allItems.map((item) => [item.id, item.material_id]));
  const toMaterials = (ids: string[]) => ids.flatMap((itemId) => (materialOf.has(itemId) ? [materialOf.get(itemId)!] : []));
  const canFromActuals = Boolean(formulaRow && batch.formula_version_id && hasFullSnapshot(original));
  const planArgs = [actualByMaterial(allItems), toMaterials(Object.keys(weighLabel.skips)), toMaterials(unmeasured)] as const;
  /* Meeschalen betekent "houd de formule": die factor gaat er eerst af, alleen echte verschuivingen gaan mee (C1). */
  const factor = rescaleFactor(lines, weighLabel);
  /* B15: standaard veranderen alleen de grondstoffen buiten de marge (de rest is pipetruis); ligt niets erbuiten, dan alles. */
  const allPlan = canFromActuals ? nextVersionFromActuals(original, ...planArgs, undefined, factor) : null;
  const outPlan = canFromActuals ? nextVersionFromActuals(original, ...planArgs, toMaterials(concentrate.out.map((d) => d.id)), factor) : null;
  const toPlan = (plan: NonNullable<typeof allPlan>, allWithin: boolean) => ({ items: plan.items, changes: plan.changes, kept: plan.kept, allWithin });
  const actualsPlan = allPlan && outPlan ? (outPlan.items.length ? toPlan(outPlan, false) : toPlan(allPlan, true)) : null;
  const fromActuals = actualsPlan
    ? {
        ...actualsPlan,
        note: [t('hFromActualNote').replace('{number}', batch.number), allPlan!.skipped.length ? t('hFromActualSkipped').replace('{names}', allPlan!.skipped.join(', ')) : '']
          .filter(Boolean)
          .join(' ')
          .slice(0, 1200),
        next: versionInfo.next,
        /* E1: is er al een versie uit deze batch gemaakt, dan wordt de knop "v4 gemaakt van deze batch · Openen". */
        made: versionInfo.made == null ? null : { version: versionInfo.made, href: `/app/atelier/${formulaVersion!.formula_id}?tab=lab&v=${versionInfo.made}` },
        /* "Uit alle gewogen gewichten" in Meer, als dat meer verandert dan het standaardplan. */
        all: !actualsPlan.allWithin && allPlan!.items.length > actualsPlan.items.length ? toPlan(allPlan!, false) : null,
      }
    : null;
  /* Snelle notities kunnen alleen met de kolom notes (en een open batch). */
  const notesOn = schema.notes && !batch.locked;
  const feedbackCount = (feedbackRows ?? []).length;

  /* Verder werken met het glas: toevoegen, splitsen, of naar de varianten. */
  const glass = glassOf(allItems.map((item) => ({ id: item.id, material_id: item.material_id, planned_g: Number(item.planned_g), actual_g: item.actual_g == null ? null : Number(item.actual_g) })), snap);
  const left = leftOf(glass.total, parts);
  const lastRound = parts.filter((part) => part.round && part.status !== 'rejected').at(-1)?.round ?? parts.at(-1)?.round ?? null;
  const unpoured = Boolean(base && roundOf && !adding && stage === 'planned');
  const mix: NowMix | null =
    rejected || !items.length
      ? null
      : {
          part: unpoured ? { roundId: roundOf!.id } : null,
          variantOf: base && roundOf && !roundOf.solo ? { roundId: roundOf.id } : null,
          adding: adding ? { started: totals.done > 0 } : null,
          carrier: glass.carrier > 0,
          variants: lastRound ? { roundId: lastRound.id } : null,
          left,
          editable: weigh.some((item) => !mixed.has(item.id)),
        };
  const menu = mixMenu(stage, { rejected, locked: Boolean(batch.locked), mix });
  const mixable = stageNum >= 1 && !rejected && !batch.locked;
  const names = new Map(allItems.map((item) => [item.material_id, item.materials.name]));
  const k = kText(l === 'nl');

  const rowOf = new Map(allItems.map((item) => [item.id, item]));
  const adjusted = tuneLog(snap, rowOf, freshNotes.map((e) => ({ created_at: e.created_at as string, notes: e.notes as string | null })), (materialId) => names.get(materialId)!, l);

  const now = nowFor(stage, {
    mix,
    canRest: board.some((step) => step.key === 'macerating' && !step.hidden),
    rejected,
    locked: Boolean(batch.locked),
    done: totals.done,
    total: totals.total,
    next: open1 >= 0 ? open1 + 1 : null,
    maturationUntil: batch.maturation_until,
    today,
    evalCount,
    collectionOn: Boolean(modules.collection),
    hasFormula: Boolean(formulaRow),
    smellDue: nextSmellPoint?.due ? nextSmellPoint.point.day : null,
    nextFlow: stage ? nextActiveStage(stage, board) : null,
    checksOpen: preflightOpen.length,
    dayOf,
    notesOn,
    fromActuals: Boolean(fromActuals),
  });

  /* Het dossier in tabbladen, in een vaste volgorde: regels, ruiken, etiket & kaart, notities. */
  const smellOn = showEvaluations || stage === 'bottled' || stage === 'macerating'; // WP-F: ruikschema tijdens het rijpen
  const tabs: RecordTab[] = [];
  if (showWeighTable || showComposition || showScentProfile)
    tabs.push({
      key: 'lines',
      label: stageNum >= 0 && stageNum < 2 ? t('hTabWeighing') : t('hTabComposition'),
      content: (
        <>
          {showWeighTable && (
            <BatchWeigh
              batchId={batch.id}
              initialStatus={batch.status}
              stageNum={stageNum}
              items={weigh}
              locked={Boolean(batch.locked) || unpoured || parts.length > 0}
              lockedNote={batch.locked || stageNum >= 2 ? undefined : unpoured ? k.kLockedUnpoured : parts.length ? k.kLockedPoured : undefined}
              mixed={[...mixed]}
              showLotNumbers={showLots}
              tolerance={tolerance}
              L={dict[l]}
              decimals={decimals}
              locale={l}
              weighMode={weighModeKey}
              dropsPerMl={dropsPerMl}
              unmeasured={unmeasured}
              weigh={weighLabel}
            />
          )}
          {showComposition && (
            <BatchComposition
              items={weigh}
              concentratePct={card.concentrate_pct}
              showLotNumbers={showLots}
              decimals={decimals}
              locale={l}
              L={dict[l]}
            />
          )}
          {showScentProfile && (
            <BatchScentProfile
              /* labelFromSnapshot geeft altijd een piramide (desnoods leeg). */
              pyramid={labelData.pyramid!}
              concentratePct={card.concentrate_pct}
              concLabel={concLabelText}
              projection={labelData.projection ?? null}
              longevityHours={labelData.longevity_hours ?? null}
              locale={l}
              L={dict[l]}
            />
          )}
        </>
      ),
    });
  if (showBatchReview || smellOn)
    tabs.push({
      key: 'smell',
      label: t('hTabSmell'),
      count: evalCount,
      content: (
        <>
          {showBatchReview && (
            <BatchReviewCard
              batchId={batch.id}
              initialReview={batch.label?.review ?? null}
              items={items.map((item) => ({
                id: item.id,
                materialId: item.material_id,
                name: item.materials.name,
                dilution: item.materials.dilution_pct,
                isSolvent: item.materials.is_solvent,
                notePosition: item.materials.note_position,
                grams: Number(item.actual_g ?? item.planned_g),
              }))}
              locked={Boolean(batch.locked)}
              formulaVersion={formulaVersion?.version ?? snapshot.version ?? null}
              hasFormula={Boolean(batch.formula_version_id)}
              aiEnabled={(profile?.ai_enabled ?? true) && lumenReady()}
              evalCount={evalCount}
              verdictInPanel={now.kind === 'evaluate' && !now.locked}
              locale={l}
              L={dict[l]}
            />
          )}
          <EvaluationDrawer
            batchId={batch.id}
            items={items.filter((i) => !i.materials.is_solvent).map((i) => ({ id: i.material_id, name: i.materials.name }))}
            points={smellPoints}
            start={batch.maturation_until ? maturationStart(batch.maturation_until, smell.maturationDays, defaultDays) : brusselsDay(new Date(batch.created_at))}
            L={dict[l]}
            locale={l}
          />
          {smellOn && (
            <div className="print:hidden">
              <BatchEvaluations
                rows={(evals ?? []).map((evaluation) => ({
                  id: evaluation.id as string,
                  timepoint_min: Number(evaluation.timepoint_min),
                  intensity: evaluation.intensity == null ? null : Number(evaluation.intensity),
                  notes: evaluation.notes as string | null,
                  created_at: evaluation.created_at as string,
                }))}
                L={dict[l]}
                locale={l}
                drydowns={smell.drydowns} // WP-F
                showSchedule={stage !== 'bottled' && stage !== 'macerating'}
                schedule={stageNum >= 2 ? { maturationUntil: batch.maturation_until, maturationDays: smell.maturationDays, defaultDays: ideaConfig.prefs.defaultMaturationDays ?? null, items: items.filter((i) => !i.materials.is_solvent).map((i) => ({ id: i.material_id, name: i.materials.name })), nextVersion: batch.formula_version_id ? versionInfo.next : null, pastMaturing: stageNum >= 4 || rejected } : undefined} // WP-F
              />
            </div>
          )}
        </>
      ),
    });
  /* Etiket & kaart pas vanaf afvullen (de publieke kaart bestaat daarvoor nog niet). Een afgekeurde batch met een
     etiket houdt hem, zoals voorheen. */
  const cardStage = stageNum >= 2 || (rejected && hasQr);
  if (cardStage && (showPackaging || showCard))
    tabs.push({
      key: 'card',
      label: t('hTabLabel'),
      /* F17: geen aantal reacties van testers voor je eerste eigen beoordeling. */
      count: evalCount > 0 ? feedbackCount : undefined,
      content: (
        <>
          <BatchLabelPanel
            batch={{ id: batch.id, locked: Boolean(batch.locked), bottles: batch.bottles, bottle_ml: batch.bottle_ml, label: batch.label }}
            suggestion={suggestion}
            totalGrams={totalGrams}
            estimatedMl={estimatedMl}
            labelModal={labelModal}
            showPack={showPackaging && stageNum >= 2}
            preflight={preflightOpen.length ? { summary: plural(dict[l], 'bMadeWithOpen', preflightOpen.length) + (purposeText ? ` · ${t('bMadeFor').replace('{p}', purposeText)}` : ''), items: checkTexts } : null}
            reconstructed={Boolean(labelData.reconstructed)}
            locale={l}
            L={dict[l]}
          />
          {showCard && (
            <BatchCardPanel
              batchId={batch.id}
              publicPath={`/b/${batch.public_token}`}
              story={cardInfo?.story ?? ''}
              maker={cardInfo?.maker ?? ''}
              feedbackOpen={cardInfo?.feedback_open ?? true}
              fallbackStory={labelData.inspiration ?? snapshot.notes ?? null}
              feedback={(feedbackRows ?? []) as CardFeedback[]}
              evalCount={evalCount}
              locale={l}
              L={dict[l]}
            />
          )}
        </>
      ),
    });
  if (showNotesCard)
    tabs.push({
      key: 'notes',
      label: t('hTabNotes'),
      content: (
        <BatchNotesCard
          batchId={batch.id}
          initialNotes={batch.notes ?? ''}
          locked={Boolean(batch.locked)}
          locale={l}
          L={dict[l]}
        />
      ),
    });
  /* ?tab= (met de oude sleutels als alias) als dat tabblad er is, anders het tabblad van de fase. */
  const keys = tabs.map((tab) => tab.key);
  const asked = resolveTab((await searchParams)?.tab);
  const stageTab = stage === 'macerating' || stage === 'review' ? 'smell' : stage === 'bottled' && keys.includes('card') ? 'card' : 'lines';
  const initialTab = keys.includes(asked) ? asked : stageTab;

  const ideaName = snapshot.formula_name ?? batch.product_name ?? '';
  const meta = [
    ideaName ? `${ideaName} v${snapshot.version ?? formulaVersion?.version ?? '–'}` : null,
    batch.target_g != null ? f.g(Number(batch.target_g)) : null,
    t('hIfraCat').replace('{cat}', String(batch.ifra_category)),
    f.date(batch.created_at),
  ].filter((part): part is string => part != null);

  return (
    <>
      <PageHeader
        inline
        title={<span className="font-mono text-2xl font-bold tabular-nums">{batch.number}</span>}
        children={
          <p className="text-sm text-muted">
            <Link href="/app/batches">{t('batchesTitle')}</Link>
            {ideaHref && (
              <>
                {' / '}
                <Link href={ideaHref}>{snapshot.formula_name ?? batch.product_name ?? t('factsTitle')}</Link>
              </>
            )}
          </p>
        }
        sub={
          <>
            {meta.join(' · ')}
            {roundOf && (
              <>
                {' · '}
                {base ? (
                  <>
                    <Link href={`/app/batches/${base.batch_id}`}>{fill(k.kSwFrom, { number: base.number })}</Link>
                    {!roundOf.solo && (
                      <>
                        {' · '}
                        <Link href={`/app/rounds/${roundOf.id}`}>{fill(k.kSplitVariant, { mod: roundOf.mod })}</Link>
                      </>
                    )}
                  </>
                ) : (
                  <Link href={`/app/rounds/${roundOf.id}`}>{t('hTrialRound').replace('{mod}', String(roundOf.mod))}</Link>
                )}
              </>
            )}
          </>
        }
        actions={
          /* Afdrukken, etiket, proces, een stap terug en afkeuren zitten in "Meer": de hoofdactie staat in het Nu-paneel. */
          <BatchMoreMenu
            printLabel={t('bPrintSheet')}
            workflow={{ stages: board, modules: stageModules, activeStage: stage, batchId: batch.id, hasOverride: workflow.source === 'batch' }}
            label={labelModal ? { title: labelModal.title, text: t('labelOpen'), studio: labelModal.studio } : null}
            status={batch.status}
            locked={Boolean(batch.locked)}
            fromActuals={fromActuals?.all || fromActuals?.made ? fromActuals : null}
            mix={menu}
            left={left}
            locale={l}
            L={dict[l]}
          />
        }
      />

      <BatchNow
        batch={{ id: batch.id, number: batch.number, status: batch.status, locked: Boolean(batch.locked), maturation_until: batch.maturation_until, label: batch.label }}
        now={now}
        steps={batchSteps(batch.status, batch.label, board, dict[l])}
        board={board}
        formula={formulaRow ? { id: String(formulaRow.id), status: String(formulaRow.status) } : null}
        collectionOn={Boolean(modules.collection)}
        evalCount={evalCount}
        defaultMaturationDays={ideaConfig.prefs.defaultMaturationDays ?? null}
        weigh={weighInfo}
        checks={preflightOpen.map((c, n) => ({ text: checkTexts[n], materialId: c.materialId ?? null }))}
        purpose={purposeText}
        decimals={decimals}
        tolerance={tolerance}
        pack={stageNum < 2 && batch.bottles != null && batch.bottle_ml != null ? { bottles: Number(batch.bottles), ml: Number(batch.bottle_ml) } : null}
        concentrate={concentrate}
        missing={suggestion ? suggestion.missing : null}
        labelModal={labelModal}
        smell={{ points: smellPoints, next: nextSmellPoint && !nextSmellPoint.due ? nextSmellPoint.point : null }}
        dayOf={dayOf}
        estimatedMl={estimatedMl}
        notes={notesOn ? (batch.notes ?? '') : null}
        testerNotes={feedbackCount}
        fromActuals={fromActuals}
        mix={{ left, total: glass.total, split: parts.length > 0, part: base && roundOf ? { number: base.number, mod: roundOf.mod, roundId: roundOf.id } : null }}
        tune={stage === 'weighed' && mixable && !parts.length ? { wish: roundOf ? wishOf(roundOf.change) : '', log: adjusted } : null}
        aiEnabled={(profile?.ai_enabled ?? true) && lumenReady()}
        locale={l}
        L={dict[l]}
      />

      {parts.length > 0 && (
        <VariantList
          rows={parts.map((part) => ({
            id: part.id,
            number: part.number,
            mod: part.round?.mod ?? '',
            change: part.round?.change ?? '',
            status: part.status === 'rejected' ? t('bsRejected') : stageLabel(stageOf(part.status, null)!, board, dict[l]),
            grams: f.g(part.poured_at ? part.poured_g : part.taken_g, { dp: 3 }),
          }))}
          left={f.g(left, { dp: 3 })}
          k={k}
        />
      )}
      {mixable && (
        <MixPanels
          info={mixInfoOf({
            batch,
            items: allItems.length,
            glass,
            snap,
            left,
            split: parts.length > 0,
            nameOf: (materialId) => names.get(materialId)!,
            presets: accountPrefs.concentrations,
            formulaId: formulaVersion?.formula_id ?? null,
            version: formulaVersion?.version ?? null,
            weighMode: weighModeKey,
          })}
          aiEnabled={(profile?.ai_enabled ?? true) && lumenReady()}
          nl={l === 'nl'}
          L={dict[l]}
        />
      )}

      <BatchRecord label={t('hRecordLabel')} notSaved={t('hNotSavedTab')} initial={initialTab} tabs={tabs} />

      {/* De weegmodus: één keer gemonteerd zolang er gewogen kan worden, ook als hij dicht is (wachtrij). */}
      {showWeighTable && stageNum < 2 && !batch.locked && !unpoured && parts.length === 0 && (
        <WeighMode
          key={adding?.id ?? 'batch'}
          mixed={[...mixed]}
          batchId={batch.id}
          number={batch.number}
          status={batch.status}
          items={weigh}
          unmeasured={unmeasured}
          weigh={weighLabel}
          tareSet={storedTare(batch.label) != null}
          tolerance={tolerance}
          weighMode={weighModeKey}
          dropsPerMl={dropsPerMl}
          showLots={showLots && schema.lotCode}
          notes={schema.notes ? (batch.notes ?? '') : null}
          locale={l}
          L={dict[l]}
        />
      )}
    </>
  );
}
