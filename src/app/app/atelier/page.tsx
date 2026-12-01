import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import NewFormulaForm from '@/components/NewFormulaForm';
import { scentChoices } from '@/lib/scentFamilies';
import { STARTER } from '@/lib/starter';
import { ButtonLink, Empty, PageHeader, Pill, libraryCard, libraryList, meta } from '@/components/ui';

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
  const { t, l } = await getT();
  const supabase = await createClient();

  const [{ data }, { data: itemRows }, { data: batchRows }, { data: matRows }, { count: allergenCount }] = await Promise.all([
    supabase.from('formulas').select('id,code,name,status,formula_versions(id,version)').order('created_at', { ascending: false }),
    supabase.from('formula_items').select('version_id'),
    supabase.from('batches').select('id,formula_version_id'),
    supabase.from('materials').select('cas,ifra'),
    supabase.from('allergen_refs').select('id', { count: 'exact', head: true }),
  ]);

  const rows = (data ?? []) as unknown as Formula[];
  const itemsPer = new Map<string, number>();
  for (const item of itemRows ?? []) itemsPer.set(item.version_id as string, (itemsPer.get(item.version_id as string) ?? 0) + 1);

  const batchesPer = new Map<string, number>();
  for (const batch of batchRows ?? []) {
    const versionId = batch.formula_version_id as string | null;
    if (versionId) batchesPer.set(versionId, (batchesPer.get(versionId) ?? 0) + 1);
  }

  /* De bibliotheken horen bij de grondstoffen, maar hun status hoort hier zichtbaar te zijn. */
  const materials = (matRows ?? []) as { cas: string | null; ifra: Record<string, number> | null }[];
  const casSet = new Set(materials.map((material) => String(material.cas ?? '').trim()).filter(Boolean));
  const starterHave = STARTER.filter((material) => casSet.has(material.cas)).length;
  const ifraHave = materials.filter((material) => material.ifra && Object.keys(material.ifra).length).length;

  const statusLabel: Record<string, string> = {
    draft: t('stDraft'),
    testing: t('stTesting'),
    approved: t('stApproved'),
    archived: t('stArchived'),
  };

  const library = [
    [t('starterTitle'), starterHave ? t('libStarterHave').replace('{n}', String(starterHave)).replace('{total}', String(STARTER.length)) : t('libNotLoaded')],
    [t('ifraRefTitle'), materials.length ? t('libIfraCount').replace('{n}', String(ifraHave)).replace('{total}', String(materials.length)) : t('libNotLoaded')],
    [t('allergenLibTitle'), allergenCount ? t('allergenCount').replace('{n}', String(allergenCount)) : t('libNotLoaded')],
  ];

  return (
    <>
      <PageHeader
        title={t('atTitle')}
        sub={t('atelierHelp')}
        actions={
          <ButtonLink href="#new" variant="primary">
            {t('ideaNew')}
          </ButtonLink>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div>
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
            <Empty className="max-w-[520px]">
              <p>{t('fEmpty')}</p>
            </Empty>
          )}
        </div>

        <aside className="grid gap-4">
          <div id="new">
            <NewFormulaForm L={dict[l]} scents={scentChoices(l)} />
          </div>
          <section className={libraryCard} aria-labelledby="libs">
            <h2 id="libs" className="text-base">{t('sLibraries')}</h2>
            <p className="mt-0 text-[12px] text-muted">{t('sLibrariesHelp')}</p>
            <ul className={libraryList}>
              {library.map(([name, status]) => (
                <li key={name}>
                  <strong className="text-[13px] font-semibold">{name}</strong>
                  <span className="text-[12px] leading-snug text-muted">{status}</span>
                </li>
              ))}
            </ul>
            <ButtonLink href="/app/materials#bibliotheken" size="sm" className="mt-1.5 self-start">
              {t('libManage')}
            </ButtonLink>
          </section>
        </aside>
      </div>
    </>
  );
}
