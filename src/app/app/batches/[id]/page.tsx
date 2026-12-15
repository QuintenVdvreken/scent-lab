import Link from 'next/link';
import { readRound } from '@/lib/rounds';
import { parseAccountPrefs, withAccountDefaults } from '@/lib/prefs';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { createClient } from '@/lib/db/server';
import {
  parseIdeaConfig,
  resolveBatchWorkflow,
  stageIndex,
  stageOf,
  suggestLabel,
  type LabelItem,
} from '@/lib/batches/calc';
import {
  buildBatchLabelSummary,
  concentrationClass,
  defaultBottleSplitFromGrams,
  estimatedMlFromGrams,
  type BatchLabelPayload,
} from '@/lib/batches/label';
import BatchWeigh, { type WeighItem } from '@/components/batches/BatchWeigh';
import BatchComposition from '@/components/batches/BatchComposition';
import BatchScentProfile from '@/components/batches/BatchScentProfile';
import BatchReviewCard from '@/components/batches/BatchReviewCard';
import { BatchCardPanel, type CardFeedback } from '@/components/batches/BatchCardPanel';
import BatchNotesCard from '@/components/batches/BatchNotesCard';
import BatchActions from '@/components/batches/BatchActions';
import BatchEvaluations from '@/components/batches/BatchEvaluations';
import { loadSmellData } from '@/lib/smell'; // WP-F
import { loadModules } from '@/lib/modules-server';
import BatchLabelButton from '@/components/batches/BatchLabelButton';
import { BatchWorkflowButton } from '@/components/batches/BatchWorkflowDialog';
import PrintButton from '@/components/ui/PrintButton';
import { batchSchema } from '@/lib/batches/schema';
import BatchStepper from '@/components/batches/BatchStepper';
import { ButtonLink, PageHeader } from '@/components/ui';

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
    allergens: { cas: string; name: string; pct: number }[] | null;
    note_position: 'top' | 'heart' | 'base' | null;
    strength: number | null;
    tenacity_hours: number | null;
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

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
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

  const itemCols = `id,material_id,planned_g,actual_g,${schema.lotCode ? 'lot_code,' : ''}materials(name,inci,dilution_pct,is_solvent,allergens,note_position,strength,tenacity_hours)`;
  const itemQuery = supabase.from('batch_items').select(itemCols).eq('batch_id', id);
  const [{ data: itemRows }, { data: refs }, { data: profile }, { data: evals }] = await Promise.all([
    schema.position ? itemQuery.order('position') : itemQuery,
    supabase.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    supabase.from('profiles').select('weigh_mode,layout,ai_enabled').single(),
    supabase.from('evaluations').select('id,timepoint_min,intensity,notes,created_at').eq('batch_id', id).order('timepoint_min'),
  ]);
  const smell = await loadSmellData(supabase, id); // WP-F

  const items = (itemRows ?? []) as unknown as Item[];
  const weigh: WeighItem[] = items.map((item) => ({
    id: item.id,
    name: item.materials.name,
    dilution: item.materials.dilution_pct,
    isSolvent: item.materials.is_solvent,
    planned: Number(item.planned_g),
    actual: item.actual_g == null ? null : Number(item.actual_g),
    lot: item.lot_code ?? null,
  }));

  const labelItems: LabelItem[] = items.map((item) => ({
    name: item.materials.name,
    inci: item.materials.inci,
    dilutionPct: item.materials.dilution_pct,
    isSolvent: item.materials.is_solvent,
    grams: Number(item.actual_g ?? item.planned_g),
    composition: item.materials.allergens ? item.materials.allergens.map((allergen) => ({ cas: allergen.cas, pct: allergen.pct })) : null,
  }));

  const { data: formulaVersion } = batch.formula_version_id
    ? await supabase.from('formula_versions').select('formula_id,version').eq('id', batch.formula_version_id).single()
    : { data: null as { formula_id: string; version: number } | null };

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
  const ideaConfig = { ...ideaRaw, prefs: withAccountDefaults(ideaRaw.prefs, parseAccountPrefs(profile?.layout)) };
  const activeModules = stage ? stageModules[stage] : stageModules.review;
  const hasQr = stageNum >= 2 || Boolean(batch.label?.ingredients?.length);

  const suggestion = hasQr
    ? suggestLabel(
        labelItems,
        withDefaultAllergenRefs(refs).map((reference) => ({
          cas: reference.cas as string,
          inci: reference.inci as string,
          thresholdLeaveOn: Number(reference.threshold_leave_on),
          thresholdRinseOff: Number(reference.threshold_rinse_off),
        })),
      )
    : null;

  const snapshot = (batch.snapshot ?? {}) as { formula_name?: string; version?: number; notes?: string | null };
  const roundOf = readRound(batch.snapshot);
  const weighed = items.filter((item) => item.actual_g != null).length;

  const ideaHref = formulaVersion?.formula_id ? `/app/atelier/${formulaVersion.formula_id as string}` : null;
  const locale = l === 'nl' ? 'nl-BE' : 'en-GB';
  const totalGrams = items.reduce((sum, item) => sum + Number(item.actual_g ?? item.planned_g ?? 0), 0);
  const estimatedMl = estimatedMlFromGrams(totalGrams);
  const decimals = profile?.weigh_mode === 'g2' ? 2 : 3;

  const computedSummary = buildBatchLabelSummary(
    items.map((it) => ({
      name: it.materials.name,
      inci: it.materials.inci,
      dilutionPct: Number(it.materials.dilution_pct ?? 100),
      isSolvent: Boolean(it.materials.is_solvent),
      grams: Number(it.actual_g ?? it.planned_g ?? 0),
      composition: it.materials.allergens ? it.materials.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null,
      notePosition: it.materials.note_position,
      strength: it.materials.strength == null ? null : Number(it.materials.strength),
      tenacityHours: it.materials.tenacity_hours == null ? null : Number(it.materials.tenacity_hours),
    })),
    [],
    { version: snapshot.version, inspiration: snapshot.notes ?? null },
  );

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
  const card = cardRow as { story: string; maker: string | null; feedback_open: boolean } | null;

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

    const concentratePct = batch.label?.concentrate_pct ?? computedSummary.concentratePct;
    const split = defaultBottleSplitFromGrams(totalGrams || Number(batch.target_g ?? 10));
    const bottleMl = batch.bottle_ml == null ? split.bottle_ml : Number(batch.bottle_ml);
    const concentrationLabel = concentratePct != null && concentratePct > 0 ? concentrationClass(concentratePct) : null;

    labelModal = {
      title: t('labelFor').replace('{number}', batch.number),
      studio: {
        batchId: batch.id,
        number: batch.number,
        productName: batch.product_name ?? snapshot.formula_name ?? batch.number,
        version: batch.label?.version ?? snapshot.version ?? null,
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

  const showLots = activeModules.includes('lotNumbers');
  const showWeighTable = activeModules.includes('weighTable');
  const showBatchReview = activeModules.includes('batchReview');
  const showComposition = activeModules.includes('composition');
  const showScentProfile = activeModules.includes('scentProfile');
  const showNotesCard = activeModules.includes('batchNotes');
  const showPackaging = activeModules.includes('packagingQr');
  const showEvaluations = activeModules.includes('evaluations');

  return (
    <>
      <PageHeader
        title={<span className="font-mono text-[1.7rem]">{batch.number}</span>}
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
            {t('bSnapshot')
              .replace('{name}', snapshot.formula_name ?? batch.product_name ?? '')
              .replace('{v}', String(snapshot.version ?? formulaVersion?.version ?? '–'))
              .replace('{cat}', String(batch.ifra_category))}
            {batch.target_g != null && (
              <span className="font-mono tabular-nums">
                {', '}
                {Number(batch.target_g).toLocaleString(locale)} g
              </span>
            )}
            {', '}
            {new Date(batch.created_at).toLocaleDateString(locale)}
          </>
        }
        actions={
          <>
            {roundOf && (
              <ButtonLink href={`/app/rounds/${roundOf.id}`} variant="secondary">
                {l === 'nl' ? `Proefronde, strip ${roundOf.mod}` : `Trial round, blotter ${roundOf.mod}`}
              </ButtonLink>
            )}
            <BatchWorkflowButton
              stages={board}
              modules={stageModules}
              activeStage={stage}
              scope="batch"
              batchId={batch.id}
              hasOverride={workflow.source === 'batch'}
              L={dict[l]}
            />
            {labelModal && (
              <BatchLabelButton title={labelModal.title} label={t('labelOpen')} studio={labelModal.studio} />
            )}
            <PrintButton label={t('bPrintSheet')} />
          </>
        }
      />

      <BatchStepper status={batch.status} label={batch.label} board={board} L={dict[l]} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {showWeighTable && (
            <BatchWeigh
              batchId={batch.id}
              initialStatus={batch.status}
              stageNum={stageNum}
              items={weigh}
              notes={batch.notes ?? ''}
              locked={Boolean(batch.locked)}
              showLotNumbers={showLots}
              showNotes={false}
              tolerance={ideaConfig.prefs.tolerancePct ?? 1}
              L={dict[l]}
              decimals={decimals}
              locale={l}
            />
          )}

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
                grams: Number(item.actual_g ?? item.planned_g ?? 0),
              }))}
              locked={Boolean(batch.locked)}
              formulaVersion={formulaVersion?.version ?? snapshot.version ?? null}
              hasFormula={Boolean(batch.formula_version_id)}
              aiEnabled={profile?.ai_enabled ?? true}
              evalCount={(evals ?? []).length}
              locale={l}
              L={dict[l]}
            />
          )}

          {showComposition && (
            <BatchComposition
              items={weigh}
              showLotNumbers={showLots}
              decimals={decimals}
              locale={l}
              L={dict[l]}
            />
          )}

          {showScentProfile && (
            <BatchScentProfile
              pyramid={batch.label?.pyramid ?? computedSummary.pyramid}
              concentratePct={batch.label?.concentrate_pct ?? computedSummary.concentratePct}
              projection={batch.label?.projection ?? computedSummary.projection}
              longevityHours={batch.label?.longevity_hours ?? computedSummary.longevityHours}
              locale={l}
              L={dict[l]}
            />
          )}

          {showCard && (
            <BatchCardPanel
              batchId={batch.id}
              publicPath={`/b/${batch.public_token}`}
              story={card?.story ?? ''}
              maker={card?.maker ?? ''}
              feedbackOpen={card?.feedback_open ?? true}
              fallbackStory={batch.label?.inspiration ?? snapshot.notes ?? null}
              feedback={(feedbackRows ?? []) as CardFeedback[]}
              canReact={['bottled', 'maturing', 'released'].includes(batch.status)}
              nl={l === 'nl'}
            />
          )}

          {showNotesCard && (
            <BatchNotesCard
              batchId={batch.id}
              initialNotes={batch.notes ?? ''}
              locked={Boolean(batch.locked)}
              L={dict[l]}
            />
          )}
        </div>

        <BatchActions
          collectionOn={modules.collection}
          batch={{
            id: batch.id,
            status: batch.status,
            locked: Boolean(batch.locked),
            maturation_until: batch.maturation_until,
            bottles: batch.bottles,
            bottle_ml: batch.bottle_ml,
            label: batch.label,
          }}
          suggestion={suggestion ? { ingredients: suggestion.ingredients, allergens: suggestion.allergens, missing: suggestion.missing } : null}
          weighProgress={{ weighed, total: items.length }}
          totalGrams={totalGrams}
          estimatedMl={estimatedMl}
          labelModal={labelModal}
          board={board}
          showPackaging={showPackaging}
          formula={formulaRow ? { id: String(formulaRow.id), status: String(formulaRow.status) } : null}
          defaultMaturationDays={ideaConfig.prefs.defaultMaturationDays ?? null}
          locale={l}
          L={dict[l]}
        />
      </div>

      {(showEvaluations || stage === 'bottled' || stage === 'macerating') /* WP-F: ruikschema tijdens het rijpen */ && (
        <div className="mt-6 print:hidden">
          <BatchEvaluations
            batchId={batch.id}
            rows={(evals ?? []).map((evaluation) => ({
              id: evaluation.id as string,
              timepoint_min: Number(evaluation.timepoint_min),
              intensity: evaluation.intensity == null ? null : Number(evaluation.intensity),
              notes: evaluation.notes as string | null,
              created_at: evaluation.created_at as string,
            }))}
            stageNum={stageNum}
            L={dict[l]}
            locale={l}
            drydowns={smell.drydowns} // WP-F
            schedule={stageNum >= 2 ? { maturationUntil: batch.maturation_until, maturationDays: smell.maturationDays, defaultDays: ideaConfig.prefs.defaultMaturationDays ?? null, items: items.filter((i) => !i.materials.is_solvent).map((i) => ({ id: i.material_id, name: i.materials.name })), nextVersion: batch.formula_version_id ? (formulaVersion?.version ?? snapshot.version ?? 0) + 1 : null } : undefined} // WP-F
          />
        </div>
      )}
    </>
  );
}
