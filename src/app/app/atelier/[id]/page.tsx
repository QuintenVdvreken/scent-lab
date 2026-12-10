import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { scentChoices } from '@/lib/materials/families';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { buildFormulaIfraMaps } from '@/lib/ifra';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import IdeaBrief from '@/components/atelier/IdeaBrief';
import IdeaBoard, { type IdeaBoardData } from '@/components/atelier/IdeaBoard';
import { InspirationProvider } from '@/components/atelier/InspirationContext';
import ScentIdeas, { type ScentIdeaData } from '@/components/atelier/ScentIdeas';
import BatchBoard, { type BoardItem } from '@/components/batches/BatchBoard';
import LabEditor from '@/components/formulas/LabEditor';
import IdeaSettingsPanel from '@/components/atelier/IdeaSettingsPanel';
import IdeaWorkspace, { AtelierTabButton } from '@/components/atelier/IdeaWorkspace';
import { IdeaCloseButton } from '@/components/atelier/IdeaCloseControl';
import { parseBoard, parseIdeaConfig, parseStageModules, type BatchStageLabelHint } from '@/lib/batches/calc';
import { parseSavedAccords } from '@/lib/formulas/accords';
import { ButtonLink, listCard } from '@/components/ui';
import SavedToast from '@/components/ui/SavedToast';

interface Version {
  id: string;
  version: number;
  notes: string | null;
  ifra_category: string;
  created_at: string;
}

type Tab = 'inspiration' | 'lab' | 'iterations' | 'settings';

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
    .select('id,version,notes,ifra_category,created_at')
    .eq('formula_id', id)
    .order('version');
  const versions = (versionRows ?? []) as Version[];
  if (!versions.length) notFound();

  const wanted = Number(sp.v);
  const version = versions.find((item) => item.version === wanted) ?? versions[versions.length - 1];
  const versionIds = versions.map((item) => item.id);
  const tab: Tab =
    sp.tab === 'lab' || sp.tab === 'iterations' || sp.tab === 'settings' ? sp.tab : 'inspiration';

  const [{ data: items }, { data: materials }, { data: refs }, { data: batchRows }, { data: evalRows }, { data: profile }, { data: lots }, { data: allItems }] = await Promise.all([
    supabase.from('formula_items').select('material_id,grams,flag').eq('version_id', version.id).order('position'),
    supabase.from('materials').select(MATERIAL_COLS),
    supabase.from('allergen_refs').select('cas,inci,threshold_leave_on,threshold_rinse_off'),
    supabase
      .from('batches')
      .select('id,number,status,target_g,created_at,snapshot,label')
      .in('formula_version_id', versionIds)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase.from('evaluations').select('timepoint_min,intensity,notes,created_at').in('formula_version_id', versionIds).order('created_at', { ascending: false }).limit(3),
    supabase.from('profiles').select('currency,layout,weigh_mode,ai_enabled,drops_per_ml').single(),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('formula_items').select('version_id,material_id,grams').in('version_id', versionIds),
  ]);

  /* Alle versies in het geheugen, zodat het lab het verschil met de open versie kan tonen. */
  const history = versions.map((item) => ({
    version: item.version,
    items: ((allItems ?? []) as { version_id: string; material_id: string; grams: number }[])
      .filter((line) => line.version_id === item.id)
      .map((line) => ({ material_id: line.material_id, grams: Number(line.grams) })),
  }));

  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const when = (minutes: number) => {
    const hours = minutes / 60;
    if (hours >= 24) {
      const days = Math.round((hours / 24) * 10) / 10;
      return `${days} ${days === 1 ? t('day') : t('days')}`;
    }
    return `${Math.round(hours * 10) / 10} ${t('hours')}`;
  };

  const statusLabel: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };

  const batches = (batchRows ?? []) as { id: string; number: string; status: string; target_g: number | null; created_at: string; snapshot: { version?: number } | null; label: BatchStageLabelHint | null }[];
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

  const boardItems: BoardItem[] = batches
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
      };
    });

  const evaluations = (evalRows ?? []) as { timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];
  const layout = (profile?.layout as Record<string, unknown> | null) ?? {};
  const accountBoard = parseBoard(layout);
  const accountModules = parseStageModules(layout);
  const ideaConfig = parseIdeaConfig(formula.board_stages);
  const ideaBoard = !ideaConfig.inheritWorkflow && ideaConfig.stages ? ideaConfig.stages : accountBoard;

  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);

  const { constituents, annexByMaterial } = buildFormulaIfraMaps((materials ?? []) as unknown as MaterialRow[]);

  const initialTree = (formula.scent_ideas as ScentIdeaData | null) ?? { items: [] };
  const initialBoard = (formula.board as IdeaBoardData | null) ?? { notes: [] };
  const aiEnabled = profile?.ai_enabled ?? true;

  const inspirationPanel = (
    <InspirationProvider
      formulaId={formula.id as string}
      formulaName={String(formula.name)}
      initialBrief={version.notes ?? ''}
      initialTree={initialTree.items ?? []}
      initialBoard={initialBoard}
      aiEnabled={aiEnabled}
      locale={l}
    >
      {/* Idee links, geurpiramide rechts; daaronder het idee uitgewerkt in vragen. */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <IdeaBrief
          key={version.id}
          versionId={version.id}
          initial={version.notes ?? ''}
          L={dict[l]}
          formulaName={String(formula.name)}
          aiEnabled={aiEnabled}
          locale={l}
        />
        <ScentIdeas
          formulaId={formula.id as string}
          formulaName={String(formula.name)}
          initial={initialTree}
          materials={(materials ?? []).map((material) => ({
            id: String(material.id),
            name: String(material.name),
            position: (material.note_position as string | null) ?? null,
            family: (material.family as string | null) ?? null,
            isSolvent: Boolean(material.is_solvent),
            stock: stock[String(material.id)] ?? null,
            odorDesc: (material.odor_desc as string | null) ?? null,
          }))}
          L={dict[l]}
          locale={l}
          families={scentChoices(l)}
          openLabHref={`/app/atelier/${formula.id}?tab=lab&v=${version.version}`}
          aiEnabled={aiEnabled}
        />
      </div>

      <div className="mt-5">
        <IdeaBoard
          formulaId={formula.id as string}
          initial={initialBoard}
          L={dict[l]}
          formulaName={String(formula.name)}
          aiEnabled={aiEnabled}
          locale={l}
        />
      </div>
    </InspirationProvider>
  );

  const labPanel = (
    <LabEditor
      key={version.id}
      formula={{ id: formula.id as string, code: formula.code as string, name: formula.name as string }}
      version={{ id: version.id, version: version.version, notes: version.notes, ifra_category: version.ifra_category, created_at: version.created_at }}
      versions={versions.map((item) => ({ id: item.id, version: item.version }))}
      history={history}
      items={(items ?? []) as { material_id: string; grams: number; flag: 'strong' | 'weak' | null }[]}
      materials={(materials ?? []) as unknown as MaterialRow[]}
      scentIdeas={((formula.scent_ideas as ScentIdeaData | null)?.items ?? [])}
      refs={withDefaultAllergenRefs(refs).map((reference) => ({
        cas: reference.cas as string,
        inci: reference.inci as string,
        thresholdLeaveOn: Number(reference.threshold_leave_on),
        thresholdRinseOff: Number(reference.threshold_rinse_off),
      }))}
      stock={stock}
      constituents={constituents}
      annexByMaterial={annexByMaterial}
      defaults={ideaConfig.prefs}
      decimals={profile?.weigh_mode === 'g2' ? 2 : 3}
      dropsPerMl={profile?.drops_per_ml != null && Number(profile.drops_per_ml) > 0 ? Number(profile.drops_per_ml) : 20}
      aiEnabled={profile?.ai_enabled ?? true}
      savedAccords={parseSavedAccords(layout)}
      currency={(profile?.currency as string) ?? 'EUR'}
      locale={l}
      L={dict[l]}
    />
  );

  const iterationsPanel = (
    <>
      <section className="rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="bf">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="bf">{t('iterations')}</h2>
          <div className="flex items-center gap-2">
            <AtelierTabButton targetTab="settings" size="sm" variant="outline">
              {t('settings')}
            </AtelierTabButton>
            <ButtonLink href="/app/batches" size="sm">
              {t('batchesTitle')}
            </ButtonLink>
          </div>
        </div>
        <BatchBoard items={boardItems} L={dict[l]} loc={loc} variant="idea" board={ideaBoard} />
        {!boardItems.length && <p className="mt-2 text-[12px] text-muted">{t('noBatchesFormula')}</p>}
      </section>

      <section className="mt-4 rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="ev">
        <h2 id="ev" className="mb-3">{t('evalTitle')}</h2>
        {evaluations.length ? (
          <ul className={`m-0 list-none p-0 ${listCard}`}>
            {evaluations.map((evaluation, index) => (
              <li key={index} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 text-[13px] last:border-0">
                <div className="min-w-0 flex-1">
                  <span>{when(evaluation.timepoint_min)}</span>
                  {evaluation.notes && <small className="block text-muted">{evaluation.notes}</small>}
                </div>
                {evaluation.intensity != null && <strong>{evaluation.intensity}/5</strong>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{t('evalEmpty')}</p>
        )}
      </section>
    </>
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
      <IdeaWorkspace
        formulaId={formula.id as string}
        formulaName={formula.name as string}
        formulaCode={formula.code as string}
        versionNumber={version.version}
        initialTab={tab}
        sub={`${statusLabel[formula.status] ?? formula.status} · ${t('version')} ${version.version} · ${new Date(version.created_at).toLocaleDateString(loc)}`}
        navLabel={t('atelier')}
        backLabel={t('atTitle')}
        batchNewLabel={t('batchNew')}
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
        settingsPanel={settingsPanel}
      />
    </>
  );
}
