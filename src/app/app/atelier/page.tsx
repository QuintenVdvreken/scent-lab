import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
import { ButtonLink, Empty, PageHeader, Pill, meta } from '@/components/ui';

interface Formula {
  id: string;
  code: string;
  name: string;
  status: string;
  formula_versions: { id: string; version: number }[];
}

const GROUPS = [
  ['draft', 'stDraft'],
  ['testing', 'stTesting'],
  ['approved', 'stApproved'],
  ['archived', 'stArchived'],
] as const;

const card = 'flex flex-col gap-1.5 rounded-card border border-line bg-surface p-4 text-ink no-underline transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:no-underline hover:shadow-lift';
const stageHead = 'mb-3 flex items-baseline gap-2.5';

export default async function Atelier() {
  const { t } = await getT();
  const supabase = await createClient();

  const [{ data }, { data: itemRows }, { data: batchRows }] = await Promise.all([
    supabase.from('formulas').select('id,code,name,status,formula_versions(id,version)').order('created_at', { ascending: false }),
    supabase.from('formula_items').select('version_id'),
    supabase.from('batches').select('id,formula_version_id'),
  ]);

  const rows = (data ?? []) as unknown as Formula[];
  const itemsPer = new Map<string, number>();
  for (const item of itemRows ?? []) itemsPer.set(item.version_id as string, (itemsPer.get(item.version_id as string) ?? 0) + 1);

  const batchesPer = new Map<string, number>();
  for (const batch of batchRows ?? []) {
    const versionId = batch.formula_version_id as string | null;
    if (versionId) batchesPer.set(versionId, (batchesPer.get(versionId) ?? 0) + 1);
  }

  const statusLabel: Record<string, string> = {
    draft: t('stDraft'),
    testing: t('stTesting'),
    approved: t('stApproved'),
    archived: t('stArchived'),
  };

  return (
    <>
      <PageHeader
        title={t('atTitle')}
        sub={t('atelierHelp')}
        actions={
          <ButtonLink href="/app/atelier/new" variant="primary">
            {t('ideaNew')}
          </ButtonLink>
        }
      />

      {rows.length ? (
        <div className="flex flex-col gap-6">
          {GROUPS.map(([key, labelKey]) => {
            const list = rows.filter((formula) => formula.status === key);
            if (!list.length) return null;
            return (
              <section key={key} aria-label={t(labelKey)}>
                <div className={stageHead}>
                  <h2 className="text-[1.02rem]">{t(labelKey)}</h2>
                  <span className="text-[13px] text-muted">{list.length}</span>
                </div>
                <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
                  {list.map((formula) => {
                    const latest = formula.formula_versions.slice().sort((a, b) => b.version - a.version)[0];
                    const ingredientCount = latest ? (itemsPer.get(latest.id) ?? 0) : 0;
                    const batchCount = formula.formula_versions.reduce((total, version) => total + (batchesPer.get(version.id) ?? 0), 0);
                    return (
                      <Link className={card} href={`/app/atelier/${formula.id}`} key={formula.id}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={meta}>{formula.code}</span>
                          <Pill>{statusLabel[formula.status] ?? formula.status}</Pill>
                        </div>
                        <strong className="text-base leading-snug">{formula.name}</strong>
                        <span className="text-[12px] text-muted">
                          {t('version')} {latest?.version ?? 1} · {ingredientCount} {t('materials').toLowerCase()} · {batchCount} {t('batches').toLowerCase()}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <Empty className="max-w-[560px]">
          <h2 className="text-ink">{t('fEmptyTitle')}</h2>
          <p className="mt-1.5 text-muted">{t('fEmpty')}</p>
          <ButtonLink href="/app/atelier/new" variant="primary" className="mt-4">
            {t('startFormula')}
          </ButtonLink>
        </Empty>
      )}
    </>
  );
}
