import { titled } from '@/lib/site/meta';
import Link from 'next/link';
import { parseAccountPrefs } from '@/lib/prefs';
import { parseDashboard } from '@/lib/dashboard';
import DashboardGrid from '@/components/dashboard/DashboardGrid';
import { Award, Beaker, CheckCircle2, Clock, FlaskConical, Lock, PackageCheck, ShieldAlert } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { dict as dicts, type Key } from '@/lib/i18n/dict';
import { createClient, getUser } from '@/lib/db/server';
import { firstRun } from '@/lib/firstRun';
import FirstRunCard from '@/components/dashboard/FirstRunCard';
import { lText } from '@/lib/i18n/wp/l';
import { fill } from '@/lib/i18n/wp/k';
import { stageOf } from '@/lib/batches/calc';
import { batchNext, primaryText, weighCounts } from '@/lib/batches/overview';
import { todayIso } from '@/lib/batches/primary';
import { baseIds } from '@/lib/batches/add';
import { foldBase, stillToWeigh } from '@/lib/batches/mix';
import { batchSchema } from '@/lib/batches/schema';
import { loadSmellMany, parseDrydown, type Drydown } from '@/lib/smell';
import { milestones, nextMilestone } from '@/lib/milestones';
import { loadModules } from '@/lib/modules-server';
import { lowStock } from '@/lib/formulas/stock';
import { ButtonLink, Card, PageHeader, cx, flatList, flatRow } from '@/components/ui';
import { makeFormat } from '@/lib/utils/format';
import { ifraCoverage, withEffectiveIfra } from '@/lib/ifra/effective';
import type { MaterialRow } from '@/lib/types/materials';
import { buildActivity, type ActivitySource } from '@/lib/activity';

interface Batch {
  id: string;
  number: string;
  product_name: string | null;
  status: string;
  target_g: number | null;
  maturation_until: string | null;
  created_at: string;
  released_at?: string | null;
  label?: { finished_at?: string | null } | null;
  base?: unknown;
}

interface Formula {
  id: string;
  code: string;
  name: string;
  status: string;
  created_at: string;
  updated_at?: string | null;
  formula_versions?: { id: string; version: number; created_at: string }[];
}

interface Evaluation {
  id: string;
  batch_id: string | null;
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
  batches: { id: string; number: string; product_name: string | null } | { id: string; number: string; product_name: string | null }[] | null;
}

const ACTIVE_STAGES = new Set(['planned', 'weighed', 'bottled', 'macerating']);

const STATUS_KEY: Record<string, Key> = {
  draft: 'stDraft',
  testing: 'stTesting',
  approved: 'stApproved',
  archived: 'stArchived',
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
  rejected: 'bsRejected',
};

export const generateMetadata = titled('dashboard');

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const sp = await searchParams;
  const { t, l } = await getT();
  const modules = await loadModules();
  const nl = l === 'nl';
  const supabase = await createClient();
  const f = makeFormat(l);

  const [
    { data: profile },
    { data: formulas, error: formulasError },
    { data: batches, error: batchesError },
    { data: evals, error: evalsError },
    { data: matRows, error: materialsError },
    { data: lotRows },
    { count: evalCount },
    { count: perfumeCount },
    { data: recentPerfumes },
    { data: recentMixes },
  ] = await Promise.all([
    supabase.from('profiles').select('display_name,layout,low_stock_g').single(),
    supabase
      .from('formulas')
      .select('id,code,name,status,created_at,updated_at,formula_versions(id,version,created_at)')
      .order('created_at', { ascending: false }),
    supabase
      .from('batches')
      .select('id,number,product_name,status,target_g,maturation_until,created_at,released_at,label,formula_version_id,base:snapshot->base')
      .order('created_at', { ascending: false }),
    supabase
      .from('evaluations')
      .select('id,batch_id,timepoint_min,intensity,notes,created_at,batches(id,number,product_name)')
      .order('created_at', { ascending: false })
      .limit(6),
    /* cas, is_solvent, parent_id en family zijn nodig voor de effectieve IFRA (zelfde dekking als de grondstoffenpagina). */
    supabase.from('materials').select('id,name,cas,is_solvent,parent_id,family,dilution_pct,ifra,ifra_amendment,low_stock_g,created_at').order('name'),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('evaluations').select('id', { count: 'exact', head: true }),
    supabase.from('perfumes').select('id', { count: 'exact', head: true }),
    modules.collection
      ? supabase.from('perfumes').select('id,name,house,created_at').order('created_at', { ascending: false }).limit(6)
      : Promise.resolve({ data: [] }),
    modules.mixlab
      ? supabase.from('mixes').select('id,name,created_at').order('created_at', { ascending: false }).limit(6)
      : Promise.resolve({ data: [] }),
  ]);

  const rows = (batches ?? []) as unknown as Batch[];
  /* De snelle ruiknotities van de laatste beoordelingen (C9): apart en zonder foutmelding, want oudere databases hebben
     geen kolom drydown (dan blijft de oude weergave). */
  const evalIds = ((evals ?? []) as unknown as Evaluation[]).map((e) => e.id);
  const { data: drydownRows, error: drydownError } = evalIds.length
    ? await supabase.from('evaluations').select('id,drydown').in('id', evalIds)
    : { data: [], error: null };
  const drydownOf = new Map<string, Drydown>();
  if (!drydownError) {
    for (const row of (drydownRows ?? []) as { id: string; drydown: unknown }[]) {
      const d = parseDrydown(row.drydown);
      if (d) drydownOf.set(String(row.id), d);
    }
  }
  const formulaRows = (formulas ?? []) as unknown as Formula[];
  const materials = (matRows ?? []) as unknown as (MaterialRow & { created_at: string })[];
  /* Mislukt het laden, dan weten we niet of je lab leeg is: dan geen startlijst. */
  const unknown = Boolean(formulasError || batchesError || materialsError);
  const isEmpty = !unknown && !materials.length && !formulaRows.length && !rows.length;

  /* Voorraad & geplande batch-regels */
  const plannedOrActiveIds = rows.filter((b) => b.status === 'planned').map((b) => b.id);
  /* In de volgorde van de batch, zodat "Verder · regel 4 van 8" dezelfde regel noemt als de batchpagina (B6). */
  const itemQuery = () => supabase.from('batch_items').select('id,batch_id,material_id,planned_g,actual_g').in('batch_id', plannedOrActiveIds);
  const { data: plannedItems } = plannedOrActiveIds.length
    ? (await batchSchema(supabase)).position
      ? await itemQuery().order('position')
      : await itemQuery()
    : { data: [] as { batch_id: string; material_id: string; planned_g: number; actual_g: number | null }[] };

  /* Varianten uit een gemengde batch: hun olie is al van de voorraad af. */
  const fromBase = baseIds(rows);
  const itemsPer = new Map<string, { planned_g: number | null; actual_g: number | null }[]>();
  for (const item of (plannedItems ?? []) as { batch_id: string; planned_g: number | null; actual_g: number | null }[]) {
    itemsPer.set(item.batch_id, [...(itemsPer.get(item.batch_id) ?? []), item]);
  }
  const weighProgress = new Map([...itemsPer].map(([id, list]) => [id, weighCounts(foldBase(list, fromBase))]));
  /* Ruikschema en beoordelingen van rijpende batches en batches in beoordeling: dezelfde hoofdactie als de batchpagina. */
  const smellIds = rows.filter((b) => b.status === 'maturing' || b.status === 'released').map((b) => b.id);
  const smellData = await loadSmellMany(supabase, smellIds);
  const isoToday = todayIso();
  const accountPrefs = parseAccountPrefs(profile?.layout);
  const nextOf = (batch: Batch) =>
    batchNext(batch, {
      today: isoToday,
      maturationDays: smellData.maturationDays[batch.id] ?? null,
      evals: smellData.evals[batch.id] ?? [],
      weigh: weighProgress.get(batch.id) ?? { done: 0, total: 0, next: null },
      defaultDays: accountPrefs.defaultMaturationDays ?? undefined,
    });

  const stockByMaterial: Record<string, number> = {};
  for (const lot of lotRows ?? []) {
    const key = lot.material_id as string;
    stockByMaterial[key] = (stockByMaterial[key] ?? 0) + Number(lot.qty_g ?? 0);
  }

  const alerts = lowStock(
    materials.map((m) => ({ id: m.id, name: m.name, pricePerG: null, limit: m.low_stock_g == null ? null : Number(m.low_stock_g) })),
    stockByMaterial,
    stillToWeigh(plannedItems ?? [], fromBase),
    profile?.low_stock_g != null ? Number(profile.low_stock_g) : undefined,
  );

  const playful = parseAccountPrefs(profile?.layout).playful;
  const earned = milestones(
    {
      ideas: formulaRows.length,
      materials: materials.length,
      batches: rows.length,
      evaluations: evalCount ?? 0,
      finished: formulaRows.filter((f) => f.status === 'approved').length,
      perfumes: perfumeCount ?? 0,
      maxVersions: Math.max(0, ...formulaRows.map((f) => f.formula_versions?.length ?? 0)),
    },
    l === 'nl',
  ).filter((m) => modules.collection || m.key !== 'collector');
  const upcoming = nextMilestone(earned);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = (date: string) => Math.round((new Date(`${date.slice(0, 10)}T00:00:00`).getTime() - today.getTime()) / 86400000);
  const daysSince = (date: string) => Math.max(0, Math.round((today.getTime() - new Date(date).getTime()) / 86400000));

  /* Batch-indeling per fase */
  const staged = rows.map((batch) => ({
    batch,
    stage: stageOf(batch.status, batch.label) ?? 'planned',
    next: nextOf(batch),
  }));

  const activeBatches = staged.filter((b) => ACTIVE_STAGES.has(b.stage));
  const plannedCount = staged.filter((b) => b.stage === 'planned').length;
  const maturingBatches = staged.filter((b) => b.stage === 'macerating');
  /* Te beoordelen: in beoordeling, uitgerijpt, of een ruikmoment dat vandaag aan de beurt is (B6). */
  const reviewOrReady = staged.filter(
    (b) => b.stage === 'review' || (b.stage === 'macerating' && ((b.batch.maturation_until && daysLeft(b.batch.maturation_until) <= 0) || b.next.smellDue != null)),
  );

  /* Prioriteitenlijst "Vandaag in het lab" */
  const actionQueue = staged
    .filter(({ batch, stage, next }) => {
      if (stage === 'planned' || stage === 'weighed' || stage === 'bottled' || stage === 'review') return true;
      if (stage === 'macerating' && batch.maturation_until && (daysLeft(batch.maturation_until) <= 2 || next.smellDue != null)) return true;
      return false;
    })
    .sort((a, b) => {
      const rank = (s: string) => (s === 'review' ? 0 : s === 'macerating' ? 1 : s === 'planned' ? 2 : s === 'weighed' ? 3 : 4);
      return rank(a.stage) - rank(b.stage);
    })
    .slice(0, 6);

  /* Eén dekkingsfunctie voor dashboard en grondstoffenpagina (WP-A): zelfde getal op beide schermen. */
  const coverage = ifraCoverage(withEffectiveIfra(materials));

  /* Recente activiteit: het logboek in het klein, uit dezelfde gegevens. Het volledige logboek blijft op /app/log. */
  const activityFailed = Boolean(formulasError || batchesError || evalsError || materialsError);
  const activity = activityFailed
    ? []
    : buildActivity(
        {
          formulas: formulaRows.map(({ id, name, code, created_at }) => ({ id, name, code, created_at })),
          versions: formulaRows.flatMap((formula) =>
            (formula.formula_versions ?? []).map((v) => ({ id: v.id, formula_id: formula.id, version: v.version, created_at: v.created_at })),
          ),
          batches: (rows as unknown as (Batch & { formula_version_id: string | null })[]).map((b) => ({
            id: b.id,
            number: b.number,
            product_name: b.product_name,
            created_at: b.created_at,
            released_at: b.released_at ?? null,
            formula_version_id: b.formula_version_id ?? null,
          })),
          evaluations: ((evals ?? []) as unknown as Evaluation[]).map((e) => ({
            id: e.id,
            batch_id: e.batch_id,
            timepoint_min: e.timepoint_min,
            intensity: e.intensity,
            notes: e.notes,
            created_at: e.created_at,
          })),
          materials: materials.map((m) => ({ id: m.id, name: m.name, created_at: m.created_at })),
          perfumes: (recentPerfumes ?? []) as ActivitySource['perfumes'],
          mixes: (recentMixes ?? []) as ActivitySource['mixes'],
        },
        nl,
      ).slice(0, 5);

  /* "Verder werken": het idee dat je het laatst aanraakte (versie, batch of bewerking) en dat nog niet af is.
     Is alles af, dan het laatst aangeraakte idee dat niet gearchiveerd is. */
  const batchTouched = new Map<string, string>();
  for (const batch of rows as unknown as { formula_version_id?: string | null; created_at: string }[]) {
    const versionId = batch.formula_version_id;
    if (versionId && (batchTouched.get(versionId) ?? '') < batch.created_at) batchTouched.set(versionId, batch.created_at);
  }
  const touched = (formula: Formula) =>
    [formula.updated_at ?? '', formula.created_at, ...(formula.formula_versions ?? []).flatMap((v) => [v.created_at, batchTouched.get(v.id) ?? ''])].reduce((a, b) =>
      a > b ? a : b,
    );
  const byTouch = formulaRows.filter((f) => f.status !== 'archived').sort((a, b) => touched(b).localeCompare(touched(a)));
  const latestFormula = byTouch.find((f) => f.status !== 'approved') ?? byTouch[0] ?? null;
  const latestVersion = latestFormula?.formula_versions?.slice().sort((a, b) => b.version - a.version)[0];
  const recentFormulas = latestFormula ? formulaRows.filter((f) => f.id !== latestFormula.id).slice(0, 5) : [];
  const outCount = alerts.filter((a) => a.reason === 'out').length;
  const lowOrShortCount = alerts.length - outCount;

  const T = lText(nl);
  const name = profile?.display_name;
  const run = unknown ? null : firstRun({
    materials: materials.length,
    ideas: formulaRows.length,
    batches: rows.length,
    evaluations: evalCount ?? 0,
    finished: formulaRows.filter((f) => f.status === 'approved').length,
  });
  const user = run ? await getUser() : null;
  const startCard = run && (
    <FirstRunCard run={run} L={dicts[l]} nl={nl} level={user?.user_metadata?.experience} newIdeaLabel={t('ideaNew')} ideaId={latestFormula?.id ?? null} batchId={rows[0]?.id ?? null} />
  );
  /* Zonder batches zeggen de cijfers en batchblokken nog niets: dan alleen de startlijst en wat er wel is. */
  const noBatches = Boolean(run) && !rows.length;
  /* Wie nog geen batch maakte, wordt verwelkomd in plaats van "welkom terug". */
  const starting = isEmpty || noBatches;
  const greeting = starting
    ? name ? fill(T.lWelcome, { name }) : T.lWelcomeNoName
    : name ? `${t('welcome')}, ${name}` : t('dashboard');
  const tracksStock = (lotRows ?? []).length > 0;

  const kpis = [
    {
      href: '/app/batches',
      value: activeBatches.length,
      label: nl ? 'Actieve batches' : 'Active batches',
      detail: nl ? `${plannedCount} te wegen, ${maturingBatches.length} rijpen` : `${plannedCount} to weigh, ${maturingBatches.length} maturing`,
      icon: Beaker,
    },
    {
      href: '/app/batches',
      value: reviewOrReady.length,
      label: nl ? 'Te beoordelen' : 'To evaluate',
      detail: reviewOrReady.length ? (nl ? 'Klaar om te ruiken' : 'Ready to smell') : nl ? 'Niets te doen' : 'Nothing to do',
      icon: PackageCheck,
    },
    {
      href: '/app/stock',
      value: alerts.length,
      label: nl ? 'Voorraad' : 'Stock',
      detail: alerts.length
        ? nl
          ? `${outCount} op, ${lowOrShortCount} bijna op`
          : `${outCount} out, ${lowOrShortCount} low`
        : !tracksStock
          ? T.lStockUntracked
          : nl
            ? 'Alles op peil'
            : 'All stocked',
      icon: ShieldAlert,
    },
    {
      href: '/app/atelier',
      value: formulaRows.length,
      label: nl ? 'Ideeën' : 'Ideas',
      detail: t('dIdeasSub')
        .replace('{open}', String(formulaRows.filter((f) => f.status !== 'approved' && f.status !== 'archived').length))
        .replace('{finished}', String(formulaRows.filter((f) => f.status === 'approved').length)),
      icon: FlaskConical,
    },
  ];

  const actionMeta = (stage: string, batch: Batch, next: ReturnType<typeof nextOf>) => {
    if (stage === 'planned') {
      const prog = weighProgress.get(batch.id);
      return {
        /* Dezelfde woorden als de hoofdactie op de batchpagina (B6). */
        cta: next.primary ? primaryText(next.primary, dicts[l]) : t('actWeigh'),
        sub: prog?.total ? t('hWeighCount').replace('{done}', String(prog.done)).replace('{total}', String(prog.total)) : t('bsPlanned'),
      };
    }
    if (stage === 'weighed') return { cta: nl ? 'Afvullen' : 'Bottle', sub: t('bsWeighed') };
    if (stage === 'bottled') return { cta: nl ? 'Laten rijpen' : 'Start maturing', sub: t('bsBottled') };
    if (stage === 'macerating') {
      /* In de wachtrij staat een rijpende batch alleen met een einddatum (zie actionQueue). */
      const until = batch.maturation_until!;
      const left = daysLeft(until);
      const ready = left <= 0;
      if (!ready && next.smellDue != null) return { cta: t('fLogSmell'), hash: '#log-smell', sub: t('hDayOf').replace('{n}', String(next.dayOf!.n)).replace('{total}', String(next.dayOf!.total)) };
      return {
        cta: ready ? (nl ? 'Beoordelen' : 'Evaluate') : t('dEvaluateOn').replace('{date}', f.date(until)),
        sub: ready ? (nl ? 'Rijping voltooid' : 'Maturation complete') : t('dDaysLeft').replace('{n}', String(left)),
      };
    }
    /* Beoordelen: met een beoordeling is de volgende stap Afronden, zoals op de batchpagina. */
    return { cta: primaryText(next.primary!, dicts[l]), sub: null };
  };

  return (
    <>
      <PageHeader
        title={greeting}
        sub={starting ? T.lWelcomeSub : nl ? 'Wat er vandaag te wegen, te ruiken en bij te kopen is.' : 'What needs weighing, smelling and restocking today.'}
      />

      {isEmpty ? (
        startCard
      ) : (
        <DashboardGrid
          nl={nl}
          startEditing={sp.edit === '1'}
          initial={parseDashboard(profile?.layout)}
          blocks={[
            ...(run ? [{ key: 'start' as const, label: T.lStartTitle, node: startCard }] : []),
            { key: 'kpis', label: nl ? 'Kerncijfers' : 'Key figures', node: noBatches ? null : (
          <div className="card grid grid-cols-2 overflow-hidden rounded-shell lg:grid-cols-4">
            {kpis.map((kpi) => (
              <Link
                key={kpi.label}
                href={kpi.href}
                className="-mt-px -ml-px flex items-baseline gap-3 border-t border-l border-line px-4 py-3.5 text-ink no-underline transition-colors hover:bg-fill/60 hover:no-underline"
              >
                <b className="font-mono text-[1.6rem] leading-none font-semibold tracking-tight tabular-nums">{kpi.value}</b>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{kpi.label}</span>
                  <span className="block truncate text-xs text-muted">{kpi.detail}</span>
                </span>
              </Link>
            ))}
          </div>
            ) },
            { key: 'today', label: nl ? 'Vandaag in het lab' : 'Today in the lab', node: noBatches ? null : (
              <Card
                title={nl ? 'Vandaag in het lab' : 'Today in the lab'}
                actions={
                  <Link href="/app/batches" className="-my-1 inline-flex min-h-7 items-center text-xs font-medium text-accent-ink">
                    {t('batchesTitle')}
                  </Link>
                }
              >
                {actionQueue.length ? (
                  <ul className={flatList}>
                    {actionQueue.map(({ batch, stage, next }) => {
                      const info = actionMeta(stage, batch, next);
                      return (
                        <li key={batch.id} className={cx(flatRow, 'flex-wrap py-2.5')}>
                          <div className="min-w-0 flex-1">
                            <Link href={`/app/batches/${batch.id}`} className="text-base font-semibold text-ink hover:text-accent-ink">
                              {batch.product_name || batch.number}
                            </Link>
                            <p className="m-0 mt-0.5 text-xs text-muted tabular-nums">
                              {[batch.product_name ? batch.number : null, info.sub && info.sub.charAt(0).toLowerCase() + info.sub.slice(1), batch.target_g != null ? f.g(Number(batch.target_g)) : null]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                          </div>
                          <ButtonLink href={`/app/batches/${batch.id}${info.hash ?? ''}`} size="sm" variant="secondary">
                            {info.cta}
                          </ButtonLink>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="flex items-center gap-2.5 py-2 text-sm text-muted">
                    <CheckCircle2 className="size-4 text-success-ink" aria-hidden="true" />
                    <span>{t('dashNextNone')}</span>
                  </div>
                )}
              </Card>
            ) },
            { key: 'maturation', label: nl ? 'Rijping' : 'Maturing', node: noBatches ? null : (
              <Card title={nl ? 'Rijping' : 'Maturing'}>
                {maturingBatches.length ? (
                  <ul className={flatList}>
                    {maturingBatches.slice(0, 5).map(({ batch, next }) => {
                      /* Dag n van N vanaf het begin van het rijpen, zoals op de batchpagina (B6); zonder einddatum sinds het aanmaken. */
                      const elapsed = next.dayOf ? next.dayOf.n : daysSince(batch.created_at);
                      const left = batch.maturation_until ? daysLeft(batch.maturation_until) : null;
                      const totalDays = next.dayOf ? Math.max(1, next.dayOf.total) : 28;
                      const pct = Math.max(6, Math.min(100, Math.round((elapsed / totalDays) * 100)));
                      const ready = left != null && left <= 0;

                      return (
                        <li key={batch.id} className="border-b border-line last:border-0">
                        <Link
                          href={`/app/batches/${batch.id}`}
                          className="block px-5 py-3 text-ink no-underline transition-colors hover:bg-fill/40 hover:no-underline"
                        >
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate">
                              <span className="font-medium">{batch.product_name ?? batch.number}</span>
                              {batch.product_name && <span className="ml-2 font-mono text-xs text-muted">{batch.number}</span>}
                            </span>
                            <span className={cx('shrink-0 font-mono text-xs tabular-nums', ready ? 'font-semibold text-success-ink' : 'text-muted')}>
                              {ready
                                ? nl ? 'Klaar om te beoordelen' : 'Ready for review'
                                : left != null
                                  ? nl ? `Nog ${left} d` : `${left}d left`
                                  : `${elapsed}d`}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
                            <div
                              className={cx('h-full rounded-full transition-all', ready ? 'bg-success' : 'bg-accent')}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          {batch.maturation_until && (
                            <div className="mt-1.5 flex items-center justify-between text-2xs text-muted">
                              <span>
                                <Clock className="mr-1 inline size-3" aria-hidden="true" />
                                {t('hDayOf').replace('{n}', String(elapsed)).replace('{total}', String(totalDays))}
                              </span>
                              <span>{f.date(batch.maturation_until)}</span>
                            </div>
                          )}
                        </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="m-0 text-sm text-muted">
                    {nl ? 'Er rijpt nu geen batch. Na het bottelen zie je hier hoe lang hij nog moet staan.' : 'Nothing is maturing. After bottling you see here how long a batch still needs.'}
                  </p>
                )}
              </Card>
            ) },
            { key: 'evals', label: t('dashRecentEvals'), node: noBatches ? null : (
              <Card title={t('dashRecentEvals')}>
                {(evals ?? []).length ? (
                  <ul className={flatList}>
                    {(evals as unknown as Evaluation[]).slice(0, 4).map((evaluation) => {
                      const batch = Array.isArray(evaluation.batches) ? evaluation.batches[0] : evaluation.batches;
                      const hours = Math.round((evaluation.timepoint_min / 60) * 10) / 10;
                      /* Een snelle ruiknotitie: "Dag 7 · 2/5" zoals op de batchpagina, en de eigen notitie in plaats van de Engelse samenvatting. */
                      const dd = drydownOf.get(evaluation.id);
                      const note = dd ? dd.offNotes : evaluation.notes;
                      return (
                        <li key={evaluation.id} className={cx(flatRow, 'flex-wrap py-2.5')}>
                          <div className="min-w-0 flex-1">
                            <span className="text-sm font-medium">
                              {batch ? (
                                <Link href={`/app/batches/${batch.id}`} className="text-ink hover:text-accent-ink">
                                  {batch.product_name ?? batch.number}
                                  {batch.product_name && <span className="ml-2 font-mono text-xs font-normal text-muted">{batch.number}</span>}
                                </Link>
                              ) : null}
                            </span>
                            {note && <p className="m-0 mt-0.5 truncate text-xs text-muted">{note}</p>}
                          </div>
                          <span className="font-mono text-xs text-muted tabular-nums">
                            {dd ? (
                              (dd.rating != null ? t('r2DayRating').replace('{r}', String(dd.rating)) : t('r2Day')).replace('{d}', String(dd.day))
                            ) : (
                              <>
                                {hours === 0 ? (nl ? 'meteen' : 'right away') : t('evalAt').replace('{h}', f.num(hours, 1))}
                                {evaluation.intensity != null ? `, ${evaluation.intensity}/5` : ''}
                              </>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="m-0 text-sm text-muted">{t('dashEvalsNone')}</p>
                )}
              </Card>
            ) },
            { key: 'continue', label: nl ? 'Verder werken' : 'Pick up where you left off', node: latestFormula && !noBatches ? (
                <Card title={nl ? 'Verder werken' : 'Pick up where you left off'}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-xs text-muted tabular-nums">{latestFormula.code}</span>
                      <h3 className="mt-0.5 truncate text-md font-semibold text-ink">{latestFormula.name}</h3>
                      <p className="m-0 mt-1 text-xs text-muted">
                        {t('version')} {latestVersion?.version ?? 1}, {t(STATUS_KEY[latestFormula.status] ?? 'stDraft').toLowerCase()}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <ButtonLink
                      href={`/app/atelier/${latestFormula.id}?tab=lab&v=${latestVersion?.version ?? 1}`}
                      variant="primary"
                      size="sm"
                    >
                      {nl ? 'Naar The Lab' : 'Open The Lab'}
                    </ButtonLink>
                    <ButtonLink href={`/app/atelier/${latestFormula.id}`} variant="secondary" size="sm">
                      {nl ? 'Idee openen' : 'Open idea'}
                    </ButtonLink>
                  </div>
                </Card>
            ) : null },
            ...(playful ? [{ key: 'milestones' as const, label: nl ? 'Mijlpalen' : 'Milestones', node: (
              <Card
                title={nl ? 'Mijlpalen' : 'Milestones'}
                actions={
                  <span className="text-sm text-muted tabular-nums">
                    {earned.filter((item) => item.earned).length}/{earned.length}
                  </span>
                }
              >
                <ul className="m-0 grid list-none grid-cols-5 gap-2 p-0">
                  {earned.map((item) => (
                    <li key={item.key} title={`${item.label}: ${item.hint}`} className="flex flex-col items-center gap-1.5 text-center">
                      <span
                        className={cx(
                          'grid size-10 place-items-center rounded-full transition-colors',
                          item.earned ? 'bg-[conic-gradient(var(--tier-top),var(--tier-heart),var(--tier-base),var(--tier-top))] p-[2px]' : 'bg-fill',
                        )}
                      >
                        <span className={cx('grid size-full place-items-center rounded-full', item.earned ? 'bg-solid text-ink' : 'text-muted/50')}>
                          {item.earned ? <Award className="size-4" aria-hidden="true" /> : <Lock className="size-3.5" aria-hidden="true" />}
                        </span>
                      </span>
                      <span className={cx('line-clamp-2 text-2xs leading-tight', item.earned ? 'text-ink' : 'text-muted')}>{item.label}</span>
                    </li>
                  ))}
                </ul>
                {upcoming ? (
                  <div className="mt-4 border-t border-line pt-3">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-ink">{upcoming.label}</span>
                        <span className="block text-muted">{upcoming.hint}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {upcoming.value}/{upcoming.goal}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (upcoming.value / upcoming.goal) * 100)}%` }} />
                    </div>
                  </div>
                ) : (
                  <p className="m-0 mt-3 text-sm text-muted">{nl ? 'Je hebt ze allemaal.' : 'You have them all.'}</p>
                )}
              </Card>
            ) }] : []),
            { key: 'stock', label: nl ? 'Voorraad en IFRA' : 'Stock and IFRA', node: (
              <Card
                title={nl ? 'Voorraad en IFRA' : 'Stock and IFRA'}
                actions={
                  /* Alleen een link naar Voorraad als er iets bijna op is; anders staat Voorraad gewoon bij Grondstoffen. */
                  alerts.length > 0 ? (
                    <Link href="/app/stock" className="-my-1 inline-flex min-h-7 items-center text-xs font-medium text-accent-ink">
                      {t('stockTab')}
                    </Link>
                  ) : undefined
                }
              >
                <div className="mb-4">
                  {coverage.total ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-muted">
                          {t('dIfraChecked').replace('{verified}', String(coverage.verified)).replace('{total}', String(coverage.total))}
                        </span>
                        <span className="font-mono font-semibold text-ink tabular-nums">{f.pct(coverage.pct, 0)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${coverage.pct}%` }} />
                      </div>
                      {coverage.notVerified > 0 && (
                        <p className="m-0 mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                          {t('dIfraNotVerified').replace('{n}', String(coverage.notVerified))}
                          <Link href="/app/materials?filter=missing_ifra" className="inline-flex min-h-6 items-center font-medium">
                            {t('dIfraShow')}
                          </Link>
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="m-0 text-xs text-muted">{t('dIfraEmpty')}</p>
                  )}
                </div>

                {alerts.length > 0 ? (
                  <ul className={flatList}>
                    {alerts.slice(0, 5).map((alert) => (
                      <li key={alert.id} className={cx(flatRow, 'py-2 text-sm')}>
                        <Link href={`/app/materials/edit/${alert.id}`} className="min-w-0 flex-1 truncate font-medium text-ink">
                          {alert.name}
                        </Link>
                        <span className={cx('font-mono text-xs tabular-nums', alert.reason === 'low' ? 'text-warn-ink' : 'font-semibold text-danger')}>
                          {f.g(alert.stock)}, {alert.reason === 'out' ? t('stockAlertOut') : alert.reason === 'short' ? t('stockAlertShort') : t('stockAlertLow')}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-sm text-muted">
                    {!tracksStock ? T.lStockUntrackedHelp : nl ? 'Niets is op of bijna op.' : 'Nothing is out or running low.'}
                  </p>
                )}
              </Card>
            ) },
            { key: 'recent', label: t('dashRecentFormulas'), node: recentFormulas.length > 0 ? (
                <Card
                  title={t('dashRecentFormulas')}
                  actions={
                    <Link href="/app/atelier" className="-my-1 inline-flex min-h-7 items-center text-xs font-medium text-accent-ink">
                      {nl ? 'Alles' : 'All'}
                    </Link>
                  }
                >
                  <ul className={flatList}>
                    {recentFormulas.map((f) => (
                      <li key={f.id} className={cx(flatRow, 'py-2 text-sm')}>
                        <Link href={`/app/atelier/${f.id}`} className="min-w-0 flex-1 truncate font-medium text-ink">
                          {f.name}
                        </Link>
                        <span className="shrink-0 text-xs text-muted">
                          <span className="font-mono">{f.code}</span>, {t(STATUS_KEY[f.status] ?? 'stDraft').toLowerCase()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
            ) : null },
            { key: 'activity', label: t('dActivity'), node: (
              <Card
                title={t('dActivity')}
                actions={
                  <Link href="/app/log" className="-my-1 inline-flex min-h-7 items-center text-xs font-medium text-accent-ink">
                    {t('dOpenLog')}
                  </Link>
                }
              >
                {/* Geen lege toestand: het dashboard staat er pas als er een idee, batch of grondstof is, en die geven elk een regel. */}
                {activityFailed ? (
                  <p role="alert" className="m-0 text-sm text-muted">{t('dActivityError')}</p>
                ) : (
                  <ul className={flatList}>
                    {activity.map((event) => (
                      <li key={event.id} className={cx(flatRow, 'py-2 text-sm')}>
                        {event.href ? (
                          <Link href={event.href} className="min-w-0 flex-1 truncate font-medium text-ink">
                            {event.title}
                          </Link>
                        ) : (
                          <span className="min-w-0 flex-1 truncate font-medium text-ink">{event.title}</span>
                        )}
                        <time dateTime={event.at} className="shrink-0 text-xs text-muted tabular-nums">
                          {f.dayMonth(event.at)}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ) },
          ]}
        />
      )}

    </>
  );
}
