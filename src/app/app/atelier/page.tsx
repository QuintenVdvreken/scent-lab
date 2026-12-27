import { titled } from '@/lib/site/meta';
import Link from 'next/link';
import { lText } from '@/lib/i18n/wp/l';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { accordShare } from '@/components/atelier/AccordStrip';
import IdeaGrid, { type IdeaCard } from '@/components/atelier/IdeaGrid';
import { NEXT_STEP_LABEL, countEvaluationsAfterSmell, nextIdeaStep, nextStepTab, smellDateReached, type IdeaBatchFacts, type IdeaEvaluationFacts } from '@/lib/formulas/ideaProgress';
import { dayIn, userTimeZone } from '@/lib/utils/tz';
import { buttonClass, Empty, PageHeader, cx, segBar, segItem } from '@/components/ui';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';

interface Formula {
  id: string;
  code: string;
  name: string;
  status: string;
  created_at: string;
  updated_at?: string | null;
  board: { notes?: { text?: string; q?: string }[]; answers?: Record<string, string> } | null;
  scent_ideas: { items?: unknown[] } | null;
  formula_versions: { id: string; version: number; notes: string | null; created_at: string }[];
}

const STATUSES = [
  ['draft', 'stDraft'],
  ['testing', 'stTesting'],
  ['approved', 'stApproved'],
  ['archived', 'stArchived'],
] as const;


export const generateMetadata = titled('atTitle');

export default async function Atelier({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { t, l } = await getT();
  const { s } = await searchParams;
  const filter = STATUSES.some(([key]) => key === s) ? (s as string) : 'active';
  const supabase = await createClient();

  const [{ data }, { data: itemRows }, { data: batchRows }, { data: materialRows }, { data: evalRows }] = await Promise.all([
    supabase
      .from('formulas')
      .select('id,code,name,status,created_at,updated_at,board,scent_ideas,formula_versions(id,version,notes,created_at)')
      .order('created_at', { ascending: false }),
    supabase.from('formula_items').select('version_id,material_id,grams'),
    supabase.from('batches').select('id,formula_version_id,status,created_at,maturation_until'),
    supabase.from('materials').select('id,note_position'),
    supabase.from('evaluations').select('formula_version_id,batch_id,created_at'),
  ]);

  const rows = (data ?? []) as unknown as Formula[];
  const position = new Map<string, string | null>();
  for (const material of materialRows ?? []) position.set(material.id as string, (material.note_position as string | null) ?? null);

  const linesPer = new Map<string, { grams: number; position: string | null | undefined }[]>();
  for (const item of itemRows ?? []) {
    const list = linesPer.get(item.version_id as string) ?? [];
    list.push({ grams: Number(item.grams ?? 0), position: position.get(item.material_id as string) });
    linesPer.set(item.version_id as string, list);
  }

  const tz = await userTimeZone();
  const today = dayIn(new Date(), tz);
  const batchesPer = new Map<string, (IdeaBatchFacts & { created_at: string })[]>();
  const versionOfBatch = new Map<string, string>();
  for (const batch of batchRows ?? []) {
    const versionId = batch.formula_version_id as string | null;
    if (!versionId) continue;
    versionOfBatch.set(batch.id as string, versionId);
    batchesPer.set(versionId, [
      ...(batchesPer.get(versionId) ?? []),
      { id: batch.id as string, status: batch.status as string, created_at: batch.created_at as string, maturationUntil: (batch.maturation_until as string | null) ?? null },
    ]);
  }
  const evalsPer = new Map<string, (IdeaEvaluationFacts & { at: string })[]>();
  for (const evaluation of evalRows ?? []) {
    const versionId = (evaluation.formula_version_id as string | null) ?? versionOfBatch.get(evaluation.batch_id as string);
    const at = evaluation.created_at as string;
    if (versionId)
      evalsPer.set(versionId, [...(evalsPer.get(versionId) ?? []), { batchId: (evaluation.batch_id as string | null) ?? null, createdAt: dayIn(at, tz), at }]);
  }

  const nl = l === 'nl';
  const statusLabel = Object.fromEntries(STATUSES.map(([key, labelKey]) => [key, t(labelKey)])) as Record<string, string>;
  const count = (key: string) => rows.filter((row) => (key === 'active' ? row.status !== 'archived' : row.status === key)).length;
  const visible = rows.filter((row) => (filter === 'active' ? row.status !== 'archived' : row.status === filter));
  const cards: IdeaCard[] = visible.map((formula) => {
    const versions = formula.formula_versions.slice().sort((a, b) => b.version - a.version);
    const latest = versions[0];
    const lines = latest ? (linesPer.get(latest.id) ?? []) : [];
    const batches = versions.flatMap((version) => batchesPer.get(version.id) ?? []);
    const evals = versions.flatMap((version) => evalsPer.get(version.id) ?? []);
    const board = formula.board ?? {};
    const hasIdea =
      versions.some((version) => version.notes?.trim()) ||
      (board.notes ?? []).some((note) => note.text?.trim() || note.q) ||
      Object.values(board.answers ?? {}).some((value) => typeof value === 'string' && value.trim());
    const step = nextIdeaStep({
      hasIdea,
      notes: formula.scent_ideas?.items?.length ?? 0,
      lines: lines.filter((line) => line.grams > 0).length,
      batchStatuses: batches.map((batch) => batch.status),
      evaluations: evals.length,
      status: formula.status,
      smellDateReached: smellDateReached(batches, today),
      evaluationsAfterSmell: countEvaluationsAfterSmell(evals, batches),
    });
    const versionNumber = latest?.version ?? 1;
    const editedAt = [formula.updated_at ?? formula.created_at, ...versions.map((v) => v.created_at), ...batches.map((b) => b.created_at), ...evals.map((e) => e.at)]
      .filter(Boolean)
      .reduce((a, b) => (a > b ? a : b), formula.created_at);
    return {
      id: formula.id,
      name: formula.name,
      code: formula.code,
      status: formula.status,
      statusLabel: statusLabel[formula.status] ?? formula.status,
      version: versionNumber,
      notes: lines.filter((line) => line.position).length,
      batches: batches.length,
      share: accordShare(lines),
      createdAt: formula.created_at,
      editedAt,
      next:
        step && formula.status !== 'archived'
          ? { label: NEXT_STEP_LABEL[step][nl ? 'nl' : 'en'], href: `/app/atelier/${formula.id}?tab=${nextStepTab(step)}&v=${versionNumber}` }
          : null,
    };
  });

  const filters = [['active', nl ? 'Lopend' : 'Active'] as const, ...STATUSES.map(([key, labelKey]) => [key, t(labelKey)] as const)].filter(
    ([key]) => key === 'active' || key === filter || count(key) > 0,
  );

  return (
    <>
      <PageHeader
        title={t('atTitle')}
        sub={nl ? 'Elk idee met zijn versies, batches en notenbalans.' : 'Every idea with its versions, batches and note balance.'}
        actions={
          rows.length > 0 ? (
            <NewIdeaLink className={buttonClass('primary')}>{t('ideaNew')}</NewIdeaLink>
          ) : undefined
        }
      />

      {rows.length ? (
        <>
          <nav aria-label={nl ? 'Filter op status' : 'Filter by status'} className={cx(segBar, 'mb-5')}>
            {filters.map(([key, label]) => (
              <Link
                key={key}
                href={key === 'active' ? '/app/atelier' : `/app/atelier?s=${key}`}
                aria-current={filter === key ? 'page' : undefined}
                className={segItem(filter === key)}
              >
                {label}
                <span className="text-xs text-muted tabular-nums">{count(key)}</span>
              </Link>
            ))}
          </nav>

          <IdeaGrid cards={cards} nl={nl} emptyLabel={nl ? 'Geen ideeën met deze status.' : 'No ideas with this status.'} />
        </>
      ) : (
        <Empty className="max-w-[560px]">
          <h2 className="text-ink">{lText(nl).lIdeasEmptyTitle}</h2>
          <p className="mt-1.5 text-muted">{lText(nl).lIdeasEmpty}</p>
          <NewIdeaLink className={buttonClass('primary', 'md', 'mt-4')}>{t('ideaNew')}</NewIdeaLink>
        </Empty>
      )}
    </>
  );
}
