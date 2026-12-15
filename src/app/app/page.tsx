import Link from 'next/link';
import { parseAccountPrefs } from '@/lib/prefs';
import { parseDashboard } from '@/lib/dashboard';
import DashboardGrid from '@/components/dashboard/DashboardGrid';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';
import { Award, Beaker, CheckCircle2, Clock, FlaskConical, Lock, PackageCheck, ShieldAlert } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { type Key } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { stageOf } from '@/lib/batches/calc';
import { milestones, nextMilestone } from '@/lib/milestones';
import { loadModules } from '@/lib/modules-server';
import { lowStock } from '@/lib/formulas/stock';
import { ButtonLink, buttonClass, Card, Empty, PageHeader, cx, flatList, flatRow, listCard, listRow } from '@/components/ui';

interface Batch {
  id: string;
  number: string;
  product_name: string | null;
  status: string;
  target_g: number | null;
  maturation_until: string | null;
  created_at: string;
  label?: { finished_at?: string | null } | null;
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
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
  batches: { id: string; number: string; product_name: string | null } | { id: string; number: string; product_name: string | null }[] | null;
}

const ACTIVE_STAGES = new Set(['planned', 'weighed', 'bottled', 'macerating']);

const ONBOARD = [
  ['/app/materials', 'onboard1'],
  ['/app/atelier', 'onboard2'],
  ['/app/settings', 'onboard3'],
  ['/app/collection', 'onboard4'],
] as const;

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

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const sp = await searchParams;
  const { t, l } = await getT();
  const modules = await loadModules();
  const nl = l === 'nl';
  const supabase = await createClient();
  const locale = nl ? 'nl-BE' : 'en-GB';

  const [
    { data: profile },
    { data: formulas },
    { data: batches },
    { data: evals },
    { data: matRows },
    { data: lotRows },
    { count: evalCount },
    { count: perfumeCount },
  ] = await Promise.all([
    supabase.from('profiles').select('display_name,layout,low_stock_g').single(),
    supabase
      .from('formulas')
      .select('id,code,name,status,created_at,updated_at,formula_versions(id,version,created_at)')
      .order('created_at', { ascending: false }),
    supabase
      .from('batches')
      .select('id,number,product_name,status,target_g,maturation_until,created_at,label,formula_version_id')
      .order('created_at', { ascending: false }),
    supabase
      .from('evaluations')
      .select('id,timepoint_min,intensity,notes,created_at,batches(id,number,product_name)')
      .order('created_at', { ascending: false })
      .limit(4),
    supabase.from('materials').select('id,name,ifra,ifra_amendment,low_stock_g').order('name'),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('evaluations').select('id', { count: 'exact', head: true }),
    supabase.from('perfumes').select('id', { count: 'exact', head: true }),
  ]);

  const rows = (batches ?? []) as unknown as Batch[];
  const formulaRows = (formulas ?? []) as unknown as Formula[];
  const materials = (matRows ?? []) as { id: string; name: string; ifra: Record<string, number> | null; ifra_amendment: string | null; low_stock_g: number | null }[];
  const isEmpty = !materials.length && !formulaRows.length && !rows.length;

  /* Voorraad & geplande batch-regels */
  const plannedOrActiveIds = rows.filter((b) => b.status === 'planned').map((b) => b.id);
  const { data: plannedItems } = plannedOrActiveIds.length
    ? await supabase.from('batch_items').select('batch_id,material_id,planned_g,actual_g').in('batch_id', plannedOrActiveIds)
    : { data: [] as { batch_id: string; material_id: string; planned_g: number; actual_g: number | null }[] };

  const weighProgress = new Map<string, { done: number; total: number }>();
  for (const item of (plannedItems ?? []) as { batch_id: string; actual_g: number | null }[]) {
    const cur = weighProgress.get(item.batch_id) ?? { done: 0, total: 0 };
    cur.total += 1;
    if (item.actual_g != null) cur.done += 1;
    weighProgress.set(item.batch_id, cur);
  }

  const stockByMaterial: Record<string, number> = {};
  for (const lot of lotRows ?? []) {
    const key = lot.material_id as string;
    stockByMaterial[key] = (stockByMaterial[key] ?? 0) + Number(lot.qty_g ?? 0);
  }

  const alerts = lowStock(
    materials.map((m) => ({ id: m.id, name: m.name, pricePerG: null, limit: m.low_stock_g == null ? null : Number(m.low_stock_g) })),
    stockByMaterial,
    (plannedItems ?? []).map((item) => ({ material_id: String(item.material_id), grams: Number(item.planned_g) })),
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
  }));

  const activeBatches = staged.filter((b) => ACTIVE_STAGES.has(b.stage));
  const plannedCount = staged.filter((b) => b.stage === 'planned').length;
  const maturingBatches = staged.filter((b) => b.stage === 'macerating');
  const reviewOrReady = staged.filter(
    (b) => b.stage === 'review' || (b.stage === 'macerating' && b.batch.maturation_until && daysLeft(b.batch.maturation_until) <= 0),
  );

  /* Prioriteitenlijst "Vandaag in het lab" */
  const actionQueue = staged
    .filter(({ batch, stage }) => {
      if (stage === 'planned' || stage === 'weighed' || stage === 'bottled' || stage === 'review') return true;
      if (stage === 'macerating' && batch.maturation_until && daysLeft(batch.maturation_until) <= 2) return true;
      return false;
    })
    .sort((a, b) => {
      const rank = (s: string) => (s === 'review' ? 0 : s === 'macerating' ? 1 : s === 'planned' ? 2 : s === 'weighed' ? 3 : 4);
      return rank(a.stage) - rank(b.stage);
    })
    .slice(0, 6);

  const ifraCovered = materials.filter((m) => (m.ifra && Object.keys(m.ifra).length > 0) || m.ifra_amendment === 'none').length;
  const ifraMissing = Math.max(0, materials.length - ifraCovered);
  const ifraPct = materials.length ? Math.round((ifraCovered / materials.length) * 100) : 0;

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

  const grams = (v: number) => (Math.round(v * 100) / 100).toLocaleString(locale, { maximumFractionDigits: 2 });

  const greeting = profile?.display_name ? `${t('welcome')}, ${profile.display_name}` : t('dashboard');

  const kpis = [
    {
      href: '/app/batches',
      value: activeBatches.length,
      label: nl ? 'Actieve batches' : 'Active batches',
      detail: nl ? `${plannedCount} te wegen · ${maturingBatches.length} in rijping` : `${plannedCount} to weigh · ${maturingBatches.length} maturing`,
      icon: Beaker,
    },
    {
      href: '/app/batches',
      value: reviewOrReady.length,
      label: nl ? 'Klaar om te beoordelen' : 'Ready for review',
      detail: reviewOrReady.length
        ? nl ? 'Beoordeel geur en sluit af' : 'Evaluate and finish'
        : nl ? 'Niets om te beoordelen' : 'Nothing awaiting review',
      icon: PackageCheck,
    },
    {
      href: '/app/stock',
      value: alerts.length,
      label: nl ? 'Voorraadwaarschuwingen' : 'Stock alerts',
      detail: alerts.length
        ? nl
          ? `${outCount} op · ${lowOrShortCount} laag/tekort`
          : `${outCount} out · ${lowOrShortCount} low/short`
        : nl
          ? 'Voorraad op peil'
          : 'Stock levels healthy',
      icon: ShieldAlert,
    },
    {
      href: '/app/atelier',
      value: formulaRows.length,
      label: t('statFormulas'),
      detail: nl ? `${materials.length} grondstoffen in bib` : `${materials.length} materials in library`,
      icon: FlaskConical,
    },
  ];

  const actionMeta = (stage: string, batch: Batch) => {
    if (stage === 'planned') {
      const prog = weighProgress.get(batch.id);
      return {
        cta: nl ? 'Wegen' : 'Weigh',
        sub: prog?.total ? `${prog.done}/${prog.total} ${nl ? 'gewogen' : 'weighed'}` : t('bsPlanned'),
      };
    }
    if (stage === 'weighed') return { cta: nl ? 'Bottelen' : 'Bottle', sub: t('bsWeighed') };
    if (stage === 'bottled') return { cta: nl ? 'Start rijping' : 'Macerate', sub: t('bsBottled') };
    if (stage === 'macerating') {
      const left = batch.maturation_until ? daysLeft(batch.maturation_until) : null;
      return {
        cta: nl ? 'Bekijken' : 'Open',
        sub: left != null && left <= 0 ? (nl ? 'Rijping voltooid' : 'Maturation complete') : `${nl ? 'Nog' : ''} ${left}d`,
      };
    }
    return { cta: nl ? 'Beoordelen' : 'Review', sub: t('bsReview') };
  };

  return (
    <>
      <PageHeader
        title={greeting}
        sub={nl ? 'Overzicht van lopende batches, rijping en voorraad.' : 'Overview of active batches, maceration, and stock.'}
        actions={
          <>
            <ButtonLink href="/app/materials" variant="outline">
              {t('matNew')}
            </ButtonLink>
            <NewIdeaLink className={buttonClass('primary')}>{t('ideaNew')}</NewIdeaLink>
          </>
        }
      />

      {isEmpty ? (
        <Empty>
          <h2 className="text-ink">{t('onboardTitle')}</h2>
          <ul className={`mt-4 ${listCard}`}>
            {ONBOARD.filter(([href]) => modules.collection || href !== '/app/collection').map(([href, key]) => (
              <li key={key} className={listRow}>
                <span>{t(key)}</span>
                <ButtonLink href={href} size="sm">
                  {t('onboardGo')}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </Empty>
      ) : (
        <DashboardGrid
          nl={nl}
          startEditing={sp.edit === '1'}
          initial={parseDashboard(profile?.layout)}
          blocks={[
            { key: 'kpis', label: nl ? 'Kerncijfers' : 'Key figures', node: (
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              return (
                <Link
                  key={kpi.label}
                  href={kpi.href}
                  className="group rounded-card border border-line bg-surface p-4 text-ink no-underline shadow-soft backdrop-blur-xl transition-all duration-150 hover:border-accent/50 hover:no-underline hover:shadow-lift"
                >
                  <div className="flex items-center justify-between gap-2 text-muted">
                    <span className="text-[12px] font-medium">{kpi.label}</span>
                    <Icon className="size-4 text-accent-ink opacity-80" aria-hidden="true" />
                  </div>
                  <b className="mt-1.5 block font-mono text-[1.85rem] font-bold leading-none tracking-tight text-ink tabular-nums">
                    {kpi.value}
                  </b>
                  <span className="mt-2 block truncate text-[12px] text-muted">{kpi.detail}</span>
                </Link>
              );
            })}
          </div>
            ) },
            { key: 'today', label: nl ? 'Vandaag in het lab' : 'Today in the lab', node: (
              <Card
                title={nl ? 'Vandaag in het lab' : 'Today in the lab'}
                actions={
                  <Link href="/app/batches" className="text-[12px] font-medium text-accent-ink">
                    {t('batchesTitle')}
                  </Link>
                }
              >
                {actionQueue.length ? (
                  <ul className={flatList}>
                    {actionQueue.map(({ batch, stage }) => {
                      const info = actionMeta(stage, batch);
                      return (
                        <li key={batch.id} className={cx(flatRow, 'flex-wrap py-2.5')}>
                          <div className="min-w-0 flex-1">
                            <Link href={`/app/batches/${batch.id}`} className="text-[14px] font-semibold text-ink hover:text-accent-ink">
                              {batch.product_name || batch.number}
                            </Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                              {batch.product_name && <span className="tabular-nums">{batch.number}</span>}
                              {batch.product_name && <span aria-hidden="true">·</span>}
                              <span>{info.sub}</span>
                              {batch.target_g != null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{batch.target_g} g</span>
                                </>
                              )}
                            </div>
                          </div>
                          <ButtonLink href={`/app/batches/${batch.id}`} size="sm" variant="tinted">
                            {info.cta}
                          </ButtonLink>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="flex items-center gap-2.5 py-2 text-[13px] text-muted">
                    <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                    <span>{t('dashNextNone')}</span>
                  </div>
                )}
              </Card>
            ) },
            { key: 'maturation', label: nl ? 'Rijping & maceratie' : 'Maceration progress', node: (
              <Card title={nl ? 'Rijping & maceratie' : 'Maceration progress'}>
                {maturingBatches.length ? (
                  <ul className={flatList}>
                    {maturingBatches.slice(0, 5).map(({ batch }) => {
                      const elapsed = daysSince(batch.created_at);
                      const left = batch.maturation_until ? daysLeft(batch.maturation_until) : null;
                      const totalDays = left != null ? Math.max(1, elapsed + left) : 28;
                      const pct = Math.max(6, Math.min(100, Math.round((elapsed / totalDays) * 100)));
                      const ready = left != null && left <= 0;

                      return (
                        <li key={batch.id} className="border-b border-line last:border-0">
                        <Link
                          href={`/app/batches/${batch.id}`}
                          className="block px-5 py-3 text-ink no-underline transition-colors hover:bg-fill/40 hover:no-underline"
                        >
                          <div className="flex items-center justify-between gap-2 text-[13px]">
                            <span className="min-w-0 truncate font-medium">
                              <span className="font-mono">{batch.number}</span>
                              {batch.product_name ? ` · ${batch.product_name}` : ''}
                            </span>
                            <span className={cx('shrink-0 font-mono text-[12px] tabular-nums', ready ? 'font-semibold text-success' : 'text-muted')}>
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
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                              <span>
                                <Clock className="mr-1 inline size-3" aria-hidden="true" />
                                {nl ? `Dag ${elapsed} van ${totalDays}` : `Day ${elapsed} of ${totalDays}`}
                              </span>
                              <span>{new Date(batch.maturation_until).toLocaleDateString(locale)}</span>
                            </div>
                          )}
                        </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="m-0 text-[13px] text-muted">
                    {nl ? 'Geen batches in rijping op dit moment.' : 'No batches currently maturing.'}
                  </p>
                )}
              </Card>
            ) },
            { key: 'evals', label: t('dashRecentEvals'), node: (
              <Card title={t('dashRecentEvals')}>
                {(evals ?? []).length ? (
                  <ul className={flatList}>
                    {(evals as unknown as Evaluation[]).map((evaluation) => {
                      const batch = Array.isArray(evaluation.batches) ? evaluation.batches[0] : evaluation.batches;
                      const hours = Math.round((evaluation.timepoint_min / 60) * 10) / 10;
                      return (
                        <li key={evaluation.id} className={cx(flatRow, 'flex-wrap py-2.5')}>
                          <div className="min-w-0 flex-1">
                            <span className="text-[13px] font-medium">
                              {batch ? (
                                <Link href={`/app/batches/${batch.id}`} className="font-mono text-ink hover:text-accent-ink">
                                  {batch.number}
                                </Link>
                              ) : '—'}
                              {batch?.product_name ? ` · ${batch.product_name}` : ''}
                            </span>
                            {evaluation.notes && <p className="m-0 mt-0.5 truncate text-[12px] text-muted">{evaluation.notes}</p>}
                          </div>
                          <span className="font-mono text-[12px] text-muted tabular-nums">
                            {t('evalAt').replace('{h}', String(hours))}
                            {evaluation.intensity != null ? ` · ${evaluation.intensity}/5` : ''}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="m-0 text-[13px] text-muted">{t('dashEvalsNone')}</p>
                )}
              </Card>
            ) },
            { key: 'continue', label: nl ? 'Verder werken' : 'Pick up where you left off', node: latestFormula ? (
                <Card title={nl ? 'Verder werken' : 'Pick up where you left off'}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[12px] text-muted tabular-nums">{latestFormula.code}</span>
                      <h3 className="mt-0.5 truncate text-base font-semibold text-ink">{latestFormula.name}</h3>
                      <p className="m-0 mt-1 text-[12px] text-muted">
                        {t('version')} {latestVersion?.version ?? 1} · {t(STATUS_KEY[latestFormula.status] ?? 'stDraft')}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <ButtonLink
                      href={`/app/atelier/${latestFormula.id}?tab=lab&v=${latestVersion?.version ?? 1}`}
                      variant="primary"
                      size="sm"
                    >
                      Open in The Lab
                    </ButtonLink>
                    <ButtonLink href={`/app/atelier/${latestFormula.id}`} variant="outline" size="sm">
                      {nl ? 'Idee-overzicht' : 'Idea overview'}
                    </ButtonLink>
                  </div>
                </Card>
            ) : null },
            ...(playful ? [{ key: 'milestones' as const, label: nl ? 'Mijlpalen' : 'Milestones', node: (
              <Card
                title={nl ? 'Mijlpalen' : 'Milestones'}
                actions={
                  <span className="text-[12.5px] text-muted tabular-nums">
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
                      <span className={cx('line-clamp-2 text-[10.5px] leading-tight', item.earned ? 'text-ink' : 'text-muted')}>{item.label}</span>
                    </li>
                  ))}
                </ul>
                {upcoming ? (
                  <div className="mt-4 border-t border-line pt-3">
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-ink">{upcoming.label}</span>
                        <span className="text-muted"> · {upcoming.hint}</span>
                      </span>
                      <span className="shrink-0 text-[12px] text-muted tabular-nums">
                        {upcoming.value}/{upcoming.goal}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (upcoming.value / upcoming.goal) * 100)}%` }} />
                    </div>
                  </div>
                ) : (
                  <p className="m-0 mt-3 text-[13px] text-muted">{nl ? 'Alles behaald. Indrukwekkend.' : 'All earned. Impressive.'}</p>
                )}
              </Card>
            ) }] : []),
            { key: 'stock', label: nl ? 'Voorraad & IFRA' : 'Stock & IFRA', node: (
              <Card
                title={nl ? 'Voorraad & IFRA-gezondheid' : 'Stock & IFRA health'}
                actions={
                  <Link href="/app/stock" className="text-[12px] font-medium text-accent-ink">
                    {t('stockTab')}
                  </Link>
                }
              >
                <div className="mb-4">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-muted">{nl ? 'IFRA-dekking bibliotheek' : 'Library IFRA coverage'}</span>
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      {ifraCovered} / {materials.length} ({ifraPct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill">
                    <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${ifraPct}%` }} />
                  </div>
                  {ifraMissing > 0 && (
                    <p className="m-0 mt-1.5 text-[12px] text-muted">
                      {nl
                        ? `${ifraMissing} grondstoffen missen nog IFRA-data.`
                        : `${ifraMissing} materials still have no IFRA data.`}{' '}
                      <Link href="/app/materials">{nl ? 'Bekijken' : 'Review'}</Link>
                    </p>
                  )}
                </div>

                {alerts.length > 0 ? (
                  <ul className={flatList}>
                    {alerts.slice(0, 5).map((alert) => (
                      <li key={alert.id} className={cx(flatRow, 'py-2 text-[13px]')}>
                        <Link href={`/app/materials/edit/${alert.id}`} className="min-w-0 flex-1 truncate font-medium text-ink">
                          {alert.name}
                        </Link>
                        <span className={cx('font-mono text-[12px] tabular-nums', alert.reason === 'low' ? 'text-warn-ink' : 'font-semibold text-danger')}>
                          {grams(alert.stock)} g · {alert.reason === 'out' ? t('stockAlertOut') : alert.reason === 'short' ? t('stockAlertShort') : t('stockAlertLow')}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-[13px] text-muted">
                    {nl ? 'Alle voorraadniveaus zijn voldoende.' : 'All tracked stock levels look healthy.'}
                  </p>
                )}
              </Card>
            ) },
            { key: 'recent', label: t('dashRecentFormulas'), node: recentFormulas.length > 0 ? (
                <Card
                  title={t('dashRecentFormulas')}
                  actions={
                    <Link href="/app/atelier" className="text-[12px] font-medium text-accent-ink">
                      {nl ? 'Alles' : 'All'}
                    </Link>
                  }
                >
                  <ul className={flatList}>
                    {recentFormulas.map((f) => (
                      <li key={f.id} className={cx(flatRow, 'py-2 text-[13px]')}>
                        <Link href={`/app/atelier/${f.id}`} className="min-w-0 flex-1 truncate font-medium text-ink">
                          {f.name}
                        </Link>
                        <span className="shrink-0 text-[12px] text-muted">
                          <span className="font-mono">{f.code}</span> · {t(STATUS_KEY[f.status] ?? 'stDraft')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
            ) : null },
          ]}
        />
      )}

    </>
  );
}
