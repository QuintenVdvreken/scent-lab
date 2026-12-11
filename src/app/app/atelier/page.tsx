import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { AccordStrip, accordShare } from '@/components/atelier/AccordStrip';
import { buttonClass, Empty, PageHeader, cx } from '@/components/ui';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';

interface Formula {
  id: string;
  code: string;
  name: string;
  status: string;
  created_at: string;
  formula_versions: { id: string; version: number }[];
}

const STATUSES = [
  ['draft', 'stDraft'],
  ['testing', 'stTesting'],
  ['approved', 'stApproved'],
  ['archived', 'stArchived'],
] as const;

const STATUS_DOT: Record<string, string> = {
  draft: 'bg-muted/50',
  testing: 'bg-warn',
  approved: 'bg-success',
  archived: 'bg-line',
};

export default async function Atelier({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { t, l } = await getT();
  const { s } = await searchParams;
  const filter = STATUSES.some(([key]) => key === s) ? (s as string) : 'active';
  const supabase = await createClient();

  const [{ data }, { data: itemRows }, { data: batchRows }, { data: materialRows }] = await Promise.all([
    supabase.from('formulas').select('id,code,name,status,created_at,formula_versions(id,version)').order('created_at', { ascending: false }),
    supabase.from('formula_items').select('version_id,material_id,grams'),
    supabase.from('batches').select('id,formula_version_id'),
    supabase.from('materials').select('id,note_position'),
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

  const batchesPer = new Map<string, number>();
  for (const batch of batchRows ?? []) {
    const versionId = batch.formula_version_id as string | null;
    if (versionId) batchesPer.set(versionId, (batchesPer.get(versionId) ?? 0) + 1);
  }

  const nl = l === 'nl';
  const statusLabel = Object.fromEntries(STATUSES.map(([key, labelKey]) => [key, t(labelKey)])) as Record<string, string>;
  const count = (key: string) => rows.filter((row) => (key === 'active' ? row.status !== 'archived' : row.status === key)).length;
  const visible = rows.filter((row) => (filter === 'active' ? row.status !== 'archived' : row.status === filter));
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
          <nav aria-label={nl ? 'Filter op status' : 'Filter by status'} className="mb-5 inline-flex max-w-full overflow-x-auto rounded-[10px] bg-fill p-0.5">
            {filters.map(([key, label]) => (
              <Link
                key={key}
                href={key === 'active' ? '/app/atelier' : `/app/atelier?s=${key}`}
                aria-current={filter === key ? 'page' : undefined}
                className={cx(
                  'flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[13px] whitespace-nowrap no-underline transition-colors hover:no-underline',
                  filter === key ? 'bg-solid font-medium text-ink shadow-soft' : 'text-muted hover:text-ink',
                )}
              >
                {label}
                <span className="text-[12px] text-muted tabular-nums">{count(key)}</span>
              </Link>
            ))}
          </nav>

          {visible.length ? (
            <ul className="m-0 grid list-none gap-3 p-0 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
              {visible.map((formula) => {
                const latest = formula.formula_versions.slice().sort((a, b) => b.version - a.version)[0];
                const lines = latest ? (linesPer.get(latest.id) ?? []) : [];
                const notes = lines.filter((line) => line.position).length;
                const batchCount = formula.formula_versions.reduce((total, version) => total + (batchesPer.get(version.id) ?? 0), 0);
                const versionNumber = latest?.version ?? 1;
                return (
                  <li key={formula.id} className="animate-enter">
                    <Link
                      href={`/app/atelier/${formula.id}?v=${versionNumber}`}
                      className="group flex h-full flex-col gap-3 rounded-card border border-line bg-solid p-4 text-ink no-underline shadow-soft transition-[box-shadow,border-color] duration-300 hover:border-accent/30 hover:no-underline hover:shadow-lift focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <AccordStrip share={accordShare(lines)} />
                      <div className="min-w-0">
                        <h2 className="m-0 truncate text-[16px] font-semibold tracking-tight text-ink group-hover:text-accent-ink">{formula.name}</h2>
                        <p className="m-0 mt-1 flex items-center gap-2 text-[12.5px] text-muted">
                          <span className={cx('size-1.5 rounded-full', STATUS_DOT[formula.status] ?? 'bg-line')} aria-hidden="true" />
                          {statusLabel[formula.status] ?? formula.status}
                          <span className="ml-auto tabular-nums">{formula.code}</span>
                        </p>
                      </div>
                      <dl className="m-0 mt-auto grid grid-cols-3 gap-2 border-t border-line pt-3 text-[12px] text-muted">
                        <div>
                          <dt>{nl ? 'Versie' : 'Version'}</dt>
                          <dd className="m-0 text-[14px] font-medium text-ink tabular-nums">{versionNumber}</dd>
                        </div>
                        <div>
                          <dt>{nl ? 'Noten' : 'Notes'}</dt>
                          <dd className="m-0 text-[14px] font-medium text-ink tabular-nums">{notes}</dd>
                        </div>
                        <div>
                          <dt>{t('batches')}</dt>
                          <dd className="m-0 text-[14px] font-medium text-ink tabular-nums">{batchCount}</dd>
                        </div>
                      </dl>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted">{nl ? 'Geen ideeën met deze status.' : 'No ideas with this status.'}</p>
          )}
        </>
      ) : (
        <Empty className="max-w-[560px]">
          <h2 className="text-ink">{t('fEmptyTitle')}</h2>
          <p className="mt-1.5 text-muted">{t('fEmpty')}</p>
          <NewIdeaLink className={buttonClass('primary', 'md', 'mt-4')}>{t('startFormula')}</NewIdeaLink>
        </Empty>
      )}
    </>
  );
}
