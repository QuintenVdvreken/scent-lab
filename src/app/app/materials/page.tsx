import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import { materialsHaveTags, parseFamilies } from '@/lib/materials/tags';
import type { MaterialRow } from '@/lib/types/materials';
import { findDuplicateGroups } from '@/lib/materials/duplicates';
import { ifraCoverage, withEffectiveIfra } from '@/lib/ifra/effective';
import { ifraStrings } from '@/lib/ifra/effectiveTypes';
import { makeFormat } from '@/lib/utils/format';
import { STARTER } from '@/lib/materials/starter';
import { fill } from '@/lib/i18n/wp/k';
import { lText } from '@/lib/i18n/wp/l';
import StarterLoad from '@/components/materials/StarterLoad';
import Link from 'next/link';
import { cookies } from 'next/headers';
import MaterialsTable from '@/components/materials/MaterialsTable';
import DuplicatesPanel from '@/components/materials/DuplicatesPanel';
import CsvImport from '@/components/materials/CsvImport';
import RouteTabs from '@/components/ui/RouteTabs';
import HashScroll from '@/components/ui/HashScroll';
import SavedToast from '@/components/ui/SavedToast';
import { ButtonLink, PageHeader } from '@/components/ui';

export const generateMetadata = titled('matTitle');

export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    q?: string;
    pos?: string;
    fam?: string;
    tag?: string;
    filter?: string;
    sort?: string;
    dir?: string;
    view?: string;
  }>;
}) {
  const { t, l } = await getT();
  const nl = l === 'nl';
  const T = lText(nl);
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data, error }, { data: profile }, { data: lots }] = await Promise.all([
    supabase.from('materials').select(MATERIAL_COLS).order('name'),
    supabase.from('profiles').select('ifra_category,layout,solvent').single(),
    supabase.from('material_lots').select('material_id,qty_g'),
  ]);

  /* Effectieve IFRA op de server: de IFRA 51-dataset blijft hier, de client krijgt alleen `eff_ifra`. */
  const rows = withEffectiveIfra((data ?? []) as unknown as MaterialRow[]);
  /* Tags apart ophalen: zo werkt de lijst ook op een database zonder de tags-kolom. */
  const tags: Record<string, string[]> = {};
  if (await materialsHaveTags(supabase)) {
    const { data: tagRows } = await supabase.from('materials').select('id,tags');
    for (const row of (tagRows ?? []) as { id: string; tags: string[] | null }[]) if (row.tags?.length) tags[row.id] = row.tags;
  }
  const category = profile?.ifra_category ?? '4';
  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) {
    stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);
  }

  /* Hetzelfde getal als op het dashboard: één functie, ifraCoverage. */
  const coverage = ifraCoverage(rows);
  const A = ifraStrings(l);
  const f = makeFormat(l);
  const dupGroups = findDuplicateGroups(rows, stock, category, l);

  /* De weergave die je het laatst koos. Een link met een statusfilter toont de lijst: daar staat die status. */
  const lastView = sp.filter ? 'list' : (await cookies()).get('materials-view')?.value;

  const sort =
    sp.sort === 'strength' || sp.sort === 'price' || sp.sort === 'stock' || sp.sort === 'ifra'
      ? sp.sort
      : 'name';
  const filter =
    sp.filter === 'missing_ifra' || sp.filter === 'low_stock' ? sp.filter : 'all';

  return (
    <RouteTabs
      items={[
        { href: '/app/materials', label: t('matTab') },
        { href: '/app/stock', label: t('stockTab') },
      ]}
      header={
        <PageHeader
          title={t('matTitle')}
          actions={
            <>
              {rows.length > 0 && <ButtonLink href="/api/materials/export">{t('csvExport')}</ButtonLink>}
              <ButtonLink href="/app/materials/edit/new" variant={rows.length || error ? 'primary' : 'secondary'}>
                {t('matNew')}
              </ButtonLink>
            </>
          }
          sub={
            rows.length > 0 && (
              <span className="tabular-nums">
                {A.aMatCount.replace('{n}', f.num(coverage.total))}
                {' · '}
                {A.aCovTitle.replace('{verified}', f.num(coverage.verified)).replace('{total}', f.num(coverage.total))}
                {coverage.estimated > 0 && <> · {A.aCovEstimated.replace('{n}', f.num(coverage.estimated))}</>}
                {coverage.notVerified > 0 && (
                  <>
                    {' · '}
                    <span className="text-warn-ink">{A.aCovNotVerified.replace('{n}', f.num(coverage.notVerified))}</span>{' '}
                    <Link href="/app/materials?filter=missing_ifra" className="inline-flex min-h-6 items-center font-medium text-accent-ink">
                      {A.aCovShow}
                    </Link>
                  </>
                )}
              </span>
            )
          }
        />
      }
    >
      <HashScroll />
      <SavedToast message={sp.saved ? t('perfumeSaved').replace('{name}', sp.saved) : null} />

      {!error && !rows.length ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <section className="card rounded-shell p-6" aria-labelledby="starter-h">
            <h2 id="starter-h" className="m-0 text-md font-semibold text-ink">
              {T.lLibTitle}
            </h2>
            <p className="m-0 mt-1 mb-4 max-w-[62ch] text-base text-muted">{fill(T.lLibHelp, { n: STARTER.length })}</p>
            <div className="flex flex-wrap gap-2">
              <StarterLoad L={dict[l]} nl={nl} count={STARTER.length} />
            </div>
          </section>
          <div id="own-list" className="scroll-mt-16">
            <CsvImport L={dict[l]} locale={l} kind="materials" help={t('csvFlexHelp')} prominent />
          </div>
        </div>
      ) : (
        <>
          <DuplicatesPanel groups={dupGroups} nl={nl} category={category} />
          <MaterialsTable
            solvent={profile?.solvent || undefined}
            key={filter}
            rows={rows}
            L={dict[l]}
            locale={l}
            category={category}
            stock={stock}
            loadError={Boolean(error)}
            tags={tags}
            ownFamilies={parseFamilies(profile?.layout)}
            initial={{
              q: sp.q ?? '',
              pos: ['top', 'heart', 'base'].includes(sp.pos ?? '') ? sp.pos! : '',
              fam: sp.fam ?? '',
              tag: sp.tag ?? '',
              filter,
              sort,
              dir: sp.dir === 'desc' ? 'desc' : 'asc',
              view: (sp.view ?? lastView) === 'photos' ? 'photos' : 'list',
            }}
          />

          <div className="mt-6">
            <CsvImport L={dict[l]} locale={l} kind="materials" help={t('csvHelp')} />
          </div>
        </>
      )}
    </RouteTabs>
  );
}
