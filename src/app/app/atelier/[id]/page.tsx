import type { Metadata } from 'next';
import Link from 'next/link';
import { countEvaluationsAfterSmell, currentStepIndex, ideaSteps, openingTab, openingVersion, smellDateReached, type IdeaStep } from '@/lib/formulas/ideaProgress';
import { makeFormat } from '@/lib/utils/format';
import { withEffectiveIfra } from '@/lib/ifra/effective';
import { dayIn, userTimeZone } from '@/lib/utils/tz';
import { parseAccountPrefs, withAccountDefaults } from '@/lib/prefs';
import { parseBoardQuestions } from '@/lib/formulas/ideaBoard';
import { notFound } from 'next/navigation';
import { lumenReady } from '@/lib/ai/providers';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { buildFormulaIfraMaps } from '@/lib/ifra';
import { createClient } from '@/lib/db/server';
import { versionItems } from '@/lib/formulas/versionItems';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import IdeaBoard, { NoteReasons, type IdeaBoardData } from '@/components/atelier/IdeaBoard';
import { InspirationProvider } from '@/components/atelier/InspirationContext';
import ScentIdeas from '@/components/atelier/ScentIdeas';
import { ScentChoiceProvider } from '@/components/atelier/ScentChoice';
import { newMaterialHref, type ScentIdeaData } from '@/components/atelier/scentIdeasModel';
import { labVersionState } from '@/app/actions/formulas';
import { chosenScents, photoFinder, splitIdeas } from '@/lib/formulas/scentChoice';
import { resolveMaterials } from '@/lib/formulas/atelier';
import type { BoardItem } from '@/components/batches/BatchBoard';
import IterationList from '@/components/atelier/IterationList';
import IdeaJourney from '@/components/atelier/IdeaJourney';
import LabEditor from '@/components/formulas/LabEditor';
import { asSnapshot } from '@/lib/batches/snapshot';
import IdeaSettingsPanel from '@/components/atelier/IdeaSettingsPanel';
import IdeaWorkspace, { type FinishMode } from '@/components/atelier/IdeaWorkspace';
import { readRound } from '@/lib/rounds';
import { IdeaCloseButton } from '@/components/atelier/IdeaCloseControl';
import { parseBoard, parseIdeaConfig, parseStageModules, type BatchStageLabelHint } from '@/lib/batches/calc';
import { parseSavedAccords } from '@/lib/formulas/accords';
import SavedToast from '@/components/ui/SavedToast';

interface Version {
  id: string;
  version: number;
  notes: string | null;
  ifra_category: string;
  created_at: string;
  target_concentrate_pct?: number | null;
  product_kind?: string | null;
  solvent?: string | null;
}

type Tab = 'inspiration' | 'lab' | 'iterations' | 'settings';

/** De naam van het idee in het tabblad, zodat je twee open ideeën uit elkaar houdt. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { data } = await (await createClient()).from('formulas').select('name').eq('id', (await params).id).maybeSingle();
  return data ? { title: data.name as string } : {};
}

export default async function IdeaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; tab?: string; saved?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: formula } = await supabase
    .from('formulas')
    .select('id,code,name,status,board,scent_ideas,board_stages')
    .eq('id', id)
    .single();
  if (!formula) notFound();

  const { data: versionRows } = await supabase
    .from('formula_versions')
    .select('id,version,notes,ifra_category,created_at,target_concentrate_pct,product_kind,solvent')
    .eq('formula_id', id)
    .order('version');
  const versions = (versionRows ?? []) as Version[];
  if (!versions.length) notFound();

  const versionIds = versions.map((item) => item.id);
  const wanted = Number(sp.v);
  /* Zonder ?v opent een afgerond idee op de afgeronde versie, anders op de nieuwste. */
  const { data: madeRows } =
    !versions.some((item) => item.version === wanted) && formula.status === 'approved'
      ? await supabase.from('batches').select('formula_version_id,status,created_at').in('formula_version_id', versionIds)
      : { data: [] as { formula_version_id: string | null; status: string; created_at: string }[] };
  const version =
    versions.find((item) => item.version === wanted) ??
    openingVersion(
      versions,
      formula.status as string,
      (madeRows ?? []).map((row) => ({ versionId: row.formula_version_id as string | null, status: row.status as string, createdAt: row.created_at as string })),
    );

  const [{ data: items }, { data: materials }, { data: refs }, { data: batchRows }, { data: evalRows }, { data: profile }, { data: lots }, { data: allItems }] = await Promise.all([
    versionItems(supabase, version.id, 'material_id,grams,flag'),
    supabase.from('materials').select(MATERIAL_COLS),
    supabase.from('allergen_refs').select('cas,inci,threshold_leave_on,threshold_rinse_off'),
    supabase
      .from('batches')
      .select('id,number,status,target_g,created_at,snapshot,label,maturation_until')
      .in('formula_version_id', versionIds)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase.from('evaluations').select('timepoint_min,intensity,notes,created_at').in('formula_version_id', versionIds).order('created_at', { ascending: false }).limit(6),
    supabase.from('profiles').select('currency,layout,weigh_mode,ai_enabled,drops_per_ml').single(),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('formula_items').select('version_id,material_id,grams').in('version_id', versionIds),
  ]);
  const [{ data: evalDates }, tz, lock] = await Promise.all([
    supabase.from('evaluations').select('batch_id,created_at').in('formula_version_id', versionIds),
    userTimeZone(),
    labVersionState(version.id),
  ]);
  /* IFRA per grondstof uit de referentielijst (server); alleen het resultaat gaat naar de editor. */
  const materialRows = withEffectiveIfra((materials ?? []) as unknown as MaterialRow[]);

  /* Alle versies in het geheugen, zodat het lab het verschil met de open versie kan tonen. */
  const history = versions.map((item) => ({
    version: item.version,
    items: ((allItems ?? []) as { version_id: string; material_id: string; grams: number }[])
      .filter((line) => line.version_id === item.id)
      .map((line) => ({ material_id: line.material_id, grams: Number(line.grams) })),
  }));

  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const statusLabel: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };

  const batches = (batchRows ?? []) as { id: string; number: string; status: string; target_g: number | null; created_at: string; snapshot: { version?: number } | null; label: BatchStageLabelHint | null; maturation_until: string | null }[];
  const batchIds = batches.map((batch) => batch.id);
  const { data: batchItems } = batchIds.length
    ? await supabase.from('batch_items').select('batch_id,actual_g').in('batch_id', batchIds)
    : { data: [] as { batch_id: string; actual_g: number | null }[] };

  const progress = new Map<string, { done: number; total: number }>();
  for (const item of (batchItems ?? []) as unknown as { batch_id: string; actual_g: number | null }[]) {
    const entry = progress.get(item.batch_id) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (item.actual_g != null) entry.done += 1;
    progress.set(item.batch_id, entry);
  }

  const boardItems: (BoardItem & { createdAt: string })[] = batches
    .filter((batch) => batch.status !== 'rejected')
    .map((batch) => {
      const entry = progress.get(batch.id);
      return {
        id: batch.id,
        number: batch.number,
        name: formula.name,
        version: batch.snapshot?.version,
        status: batch.status,
        label: batch.label,
        target: batch.target_g == null ? null : Number(batch.target_g),
        done: entry?.done ?? 0,
        total: entry?.total ?? 0,
        createdAt: batch.created_at,
      };
    });

  const evaluations = (evalRows ?? []) as { timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];
  const layout = (profile?.layout as Record<string, unknown> | null) ?? {};
  const accountBoard = parseBoard(layout);
  const accountModules = parseStageModules(layout);
  const ideaConfig = parseIdeaConfig(formula.board_stages);
  const accountPrefs = parseAccountPrefs(layout);
  const ideaBoard = !ideaConfig.inheritWorkflow && ideaConfig.stages ? ideaConfig.stages : accountBoard;

  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);

  const { constituents, annexByMaterial } = buildFormulaIfraMaps(materialRows);

  const initialTree = (formula.scent_ideas as ScentIdeaData | null) ?? { items: [] };
  const initialBoard = (formula.board as IdeaBoardData | null) ?? { notes: [] };
  const aiEnabled = (profile?.ai_enabled ?? true) && lumenReady();
  const ideas = initialTree.items ?? [];
  const lines = (items ?? []) as { material_id: string; grams: number; flag: 'strong' | 'weak' | null; layer?: 'top' | 'heart' | 'base' | null }[];

  /* Wat Inspiratie toont tot The Lab het overneemt: dezelfde regels, plus wat je bij het idee koos (niet bij een oude of vaste versie). */
  const mats = resolveMaterials(materialRows);
  const { owned, wants } = splitIdeas(ideas, mats.filter((material) => !material.isSolvent));
  const there = new Set(lines.map((line) => line.material_id));
  const follows = !lock.lockedAt && version.id === versions[versions.length - 1].id;
  const chosen = chosenScents(
    [...lines.map((line, index) => ({ key: `i${index}`, material_id: line.material_id, layer: line.layer })), ...(follows ? owned.filter(({ material }) => !there.has(material.id)).map(({ idea, material }) => ({ key: `o${material.id}`, material_id: material.id, layer: idea.position })) : [])],
    wants,
    new Map(mats.map((material) => [material.id, material])),
    photoFinder(materialRows),
    (want) => newMaterialHref(want, `/app/atelier/${formula.id}?tab=lab&v=${version.version}`),
  );
  const scentMaterials = (materials ?? []).map((material) => ({
    id: String(material.id),
    name: String(material.name),
    position: (material.note_position as string | null) ?? null,
    family: (material.family as string | null) ?? null,
    isSolvent: Boolean(material.is_solvent),
    stock: stock[String(material.id)] ?? null,
    odorDesc: (material.odor_desc as string | null) ?? null,
    cas: (material.cas as string | null) ?? null,
  }));

  const inspirationPanel = (
    <>
      {/* Eerst groeit het idee op het bord; daarna kies je geuren en zeg je waarom. */}
      <IdeaBoard
        formulaId={formula.id as string}
        versionId={version.id}
        initialBrief={version.notes ?? ''}
        initial={initialBoard}
        L={dict[l]}
        formulaName={String(formula.name)}
        aiEnabled={aiEnabled}
        locale={l}
        questions={parseBoardQuestions(layout)}
      />

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ScentIdeas L={dict[l]} locale={l} />
        <NoteReasons L={dict[l]} locale={l} materials={scentMaterials} />
      </div>
    </>
  );

  /* Zat er in je nieuwste batch alcohol, dan begint een nieuwe batch met dezelfde sterkte. */
  const newest = (batchRows ?? []).find((batch) => batch.status !== 'rejected');
  const made = newest ? asSnapshot(newest.snapshot).product : undefined;
  const lastProduct = made ? { kind: made.kind, pct: made.pct, carrierId: made.carrier_id } : null;

  const labPanel = (
    <LabEditor
      key={version.id}
      formula={{ id: formula.id as string, code: formula.code as string, name: formula.name as string }}
      version={{ id: version.id, version: version.version, notes: version.notes, ifra_category: version.ifra_category, created_at: version.created_at, target_concentrate_pct: version.target_concentrate_pct ?? null, product_kind: version.product_kind ?? null, solvent: version.solvent ?? null }}
      versions={versions.map((item) => ({ id: item.id, version: item.version }))}
      history={history}
      lastBatch={lastProduct}
      items={lines}
      lock={lock}
      materials={materialRows}
      scentIdeas={ideas}
      refs={withDefaultAllergenRefs(refs).map((reference) => ({
        cas: reference.cas as string,
        inci: reference.inci as string,
        thresholdLeaveOn: Number(reference.threshold_leave_on),
        thresholdRinseOff: Number(reference.threshold_rinse_off),
      }))}
      stock={stock}
      constituents={constituents}
      annexByMaterial={annexByMaterial}
      defaults={withAccountDefaults(ideaConfig.prefs, accountPrefs)}
      decimals={profile?.weigh_mode === 'g2' ? 2 : 3}
      dropsPerMl={profile?.drops_per_ml != null && Number(profile.drops_per_ml) > 0 ? Number(profile.drops_per_ml) : 20}
      aiEnabled={(profile?.ai_enabled ?? true) && lumenReady()}
      lumenInitiative={accountPrefs.lumen.initiative}
      concentrations={accountPrefs.concentrations}
      savedAccords={parseSavedAccords(layout)}
      currency={(profile?.currency as string) ?? 'EUR'}
      locale={l}
      L={dict[l]}
    />
  );

  /* De reis van een parfum: idee, noten, formule, proefbatch, rijpen, beoordelen, klaar. */
  const nl = l === 'nl';
  const latestVersion = versions[versions.length - 1];
  const latestLines = ((allItems ?? []) as { version_id: string; grams: number }[]).filter(
    (line) => line.version_id === latestVersion.id && Number(line.grams) > 0,
  );
  const liveBatches = batches.filter((batch) => batch.status !== 'rejected');
  const weighedBatch = liveBatches.find((batch) => ['weighed', 'bottled', 'maturing', 'released'].includes(batch.status));
  const maturingBatch = liveBatches.find((batch) => ['maturing', 'released'].includes(batch.status));
  const boardHasContent =
    (initialBoard.notes ?? []).some((note) => note.text?.trim() || note.q) ||
    Object.values(initialBoard.answers ?? {}).some((value) => value?.trim());
  const batchFacts = batches.map((batch) => ({ id: batch.id, status: batch.status, maturationUntil: batch.maturation_until }));
  const evalFacts = ((evalDates ?? []) as { batch_id: string | null; created_at: string }[]).map((row) => ({
    batchId: row.batch_id,
    createdAt: dayIn(row.created_at, tz),
  }));
  const stepDone = Object.fromEntries(
    ideaSteps({
      hasIdea: Boolean(version.notes?.trim()) || boardHasContent,
      notes: (initialTree.items ?? []).length,
      lines: latestLines.length,
      batchStatuses: liveBatches.map((batch) => batch.status as string),
      evaluations: evalFacts.length,
      status: formula.status as string,
      smellDateReached: smellDateReached(batchFacts, dayIn(new Date(), tz)),
      evaluationsAfterSmell: countEvaluationsAfterSmell(evalFacts, batchFacts),
    }).map((step) => [step.id, step.done]),
  ) as Record<IdeaStep, boolean>;
  const journeySteps = [
    { id: 'idea', label: nl ? 'Idee' : 'Idea', done: stepDone.idea },
    { id: 'notes', label: nl ? 'Noten' : 'Notes', done: stepDone.notes },
    { id: 'formula', label: nl ? 'Formule' : 'Formula', done: stepDone.formula },
    { id: 'batch', label: nl ? 'Proefbatch' : 'Test batch', done: stepDone.batch },
    { id: 'mature', label: nl ? 'Rijpen' : 'Mature', done: stepDone.mature },
    { id: 'evaluate', label: nl ? 'Beoordelen' : 'Evaluate', done: stepDone.evaluate },
    { id: 'done', label: nl ? 'Afgerond' : 'Finished', done: stepDone.done },
  ];
  const currentIndex = currentStepIndex(journeySteps);
  const nextKey = currentIndex === -1 ? 'all' : journeySteps[currentIndex].id;
  /* Vanaf Rijpen is er altijd een levende batch: de stap Proefbatch is dan gedaan. */
  const firstBatch = liveBatches[0];
  const journeyNext: Parameters<typeof IdeaJourney>[0]['next'] = (() => {
    switch (nextKey) {
      case 'idea':
        return { text: nl ? 'Beschrijf wat je wilt maken, of zet het doel op je bord.' : 'Describe what you want to make, or pin the purpose on your board.', cta: nl ? 'Naar inspiratie' : 'To inspiration', action: { kind: 'tab', tab: 'inspiration' } };
      case 'notes':
        return { text: nl ? 'Kies minstens drie geuren voor top, hart en basis.' : 'Pick at least three scents for top, heart and base.', cta: nl ? 'Geuren kiezen' : 'Pick scents', action: { kind: 'tab', tab: 'inspiration' } };
      case 'formula':
        return { text: nl ? 'Laat Lumen een eerste versie maken, of kies zelf je grondstoffen.' : 'Let Lumen make a first version, or pick materials yourself.', cta: nl ? 'Begin de formule' : 'Start the formula', action: { kind: 'tab', tab: 'lab' } };
      case 'batch':
        return firstBatch
          ? { text: nl ? 'Weeg je proefbatch af.' : 'Weigh your test batch.', cta: nl ? 'Afwegen' : 'Weigh', action: { kind: 'href', href: `/app/batches/${firstBatch.id}` } }
          : { text: nl ? 'Maak een kleine proefbatch.' : 'Make a small test batch.', cta: t('batchNew'), action: { kind: 'batch' } };
      case 'mature':
        return { text: nl ? 'Laat je batch twee tot vier weken rijpen in het donker.' : 'Let your batch mature for two to four weeks in the dark.', cta: nl ? 'Open batch' : 'Open batch', action: { kind: 'href', href: `/app/batches/${(weighedBatch ?? firstBatch)!.id}` } };
      case 'evaluate':
        return { text: nl ? 'Ruik op een strip of op de huid en noteer wat je ruikt.' : 'Smell on a blotter or on skin and note what you smell.', cta: nl ? 'Beoordelen' : 'Evaluate', action: { kind: 'href', href: `/app/batches/${(maturingBatch ?? firstBatch)!.id}` } };
      case 'done':
        /* De laatste stap: afronden is hier de enige hoofdactie; de kop toont dan geen eigen knop. */
        return { text: t('cFinishText'), cta: t('ideaCloseBtn'), action: { kind: 'finish' } };
      default:
        return { text: nl ? 'Deze geur is afgerond. Wil je verder schaven, open dan het idee opnieuw.' : 'This scent is finished. To keep refining, reopen the idea.', action: { kind: 'none' } };
    }
  })();
  /* Een proefronde zonder winnaar loopt nog: dan is de weg terug naar de ruiksessie de volgende stap. */
  const openRound = batches.map((batch) => readRound(batch.snapshot)).find((round) => round && !round.winner && !round.solo) ?? null;
  /* Regels met gram in de open versie: zonder valt er niets af te wegen of af te ronden. */
  const openLines = ((items ?? []) as { grams: number }[]).filter((line) => Number(line.grams) > 0).length;
  const journey = (
    <IdeaJourney
      formulaId={formula.id as string}
      steps={journeySteps}
      next={
        openRound
          ? {
              text: openRound.dipped_at
                ? nl ? 'Er loopt een proefronde. Je strips liggen klaar om te ruiken.' : 'A trial round is running. Your blotters are ready to smell.'
                : nl ? 'Er loopt een proefronde. De proefjes moeten nog afgewogen of gedoopt worden.' : 'A trial round is running. The samples still need weighing or dipping.',
              cta: nl ? 'Naar de proefronde' : 'Open the trial round',
              action: { kind: 'href', href: `/app/rounds/${openRound.id}` },
            }
          : journeyNext
      }
      nl={nl}
      celebrate={accountPrefs.playful}
      skippedLabel={t('cStepSkipped')}
      errorLabel={t('errSave')}
      quietOn={openLines ? undefined : 'lab'}
    />
  );

  /* Opent zonder ?tab op het tabblad van de fase waarin het idee zit. */
  const closed = formula.status === 'approved' || formula.status === 'archived';
  const tab: Tab =
    sp.tab === 'inspiration' || sp.tab === 'lab' || sp.tab === 'iterations' || sp.tab === 'settings'
      ? sp.tab
      : openingTab(formula.status as string, nextKey === 'all' ? null : (nextKey as IdeaStep));
  /* Afronden: vóór Beoordelen onder Meer (met bevestiging), bij Beoordelen als knop, daarna via de reis. */
  const finishMode: FinishMode =
    closed || nextKey === 'all' ? 'hidden' : nextKey === 'done' ? (openRound ? 'direct' : 'hidden') : nextKey === 'evaluate' ? 'direct' : 'more';

  const iterationsPanel = (
    <IterationList items={boardItems} evaluations={evaluations} board={ideaBoard} L={dict[l]} loc={loc} nl={nl} />
  );

  const settingsPanel = (
    <IdeaSettingsPanel
      formula={{
        id: formula.id as string,
        code: formula.code as string,
        name: formula.name as string,
        status: formula.status as string,
      }}
      initialConfig={ideaConfig}
      accountStages={accountBoard}
      accountModules={accountModules}
      L={dict[l]}
    />
  );

  return (
    <>
      <SavedToast message={sp.saved ? t('perfumeSaved').replace('{name}', sp.saved) : null} />
      <InspirationProvider key={version.id} formulaId={formula.id as string} formulaName={String(formula.name)} initialBrief={version.notes ?? ''} initialTree={ideas} initialBoard={initialBoard} aiEnabled={aiEnabled} locale={l}>
        <ScentChoiceProvider initial={{ chosen, locked: lock.lockedAt ? (lock.reason ?? 'batch') : false, failed: false }}>
          <IdeaWorkspace
            formulaId={formula.id as string}
            formulaName={formula.name as string}
            formulaCode={formula.code as string}
            versionNumber={version.version}
            initialTab={tab}
            closed={closed}
            lines={openLines}
            finishMode={finishMode}
            finishNeedsConfirm={!stepDone.evaluate}
            labels={{
              finish: t('ideaCloseBtn'),
              finishDone: t('bIdeaClosed'),
              more: t('cMore'),
              trialNeedsTwo: t('cTrialNeedsTwo'),
              finishTitle: t('cFinishTitle'),
              finishBody: t('cFinishBody'),
              finishConfirm: t('cFinishConfirm'),
              cancel: t('cancel'),
              error: t('errSave'),
            }}
            sub={`${statusLabel[formula.status] ?? formula.status}, ${t('version').toLowerCase()} ${version.version} ${nl ? 'van' : 'from'} ${makeFormat(l).date(version.created_at)}`}
            navLabel={t('atelier')}
            backLabel={t('atTitle')}
            batchNewLabel={t('batchNew')}
            roundLabel={nl ? 'Proefronde' : 'Trial round'}
            tabs={[
              { key: 'inspiration', label: t('ideaTitle') },
              { key: 'lab', label: t('tabLab') },
              { key: 'iterations', label: t('iterations') },
              { key: 'settings', label: t('settings') },
            ]}
            closeButton={<IdeaCloseButton formulaId={formula.id as string} status={String(formula.status)} L={dict[l]} />}
            inspirationPanel={inspirationPanel}
            labPanel={labPanel}
            iterationsPanel={iterationsPanel}
            journey={journey}
            settingsPanel={settingsPanel}
          />
        </ScentChoiceProvider>
      </InspirationProvider>
    </>
  );
}
