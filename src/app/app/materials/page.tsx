import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import { materialsHaveTags, parseFamilies } from '@/lib/materials/tags';
import type { MaterialRow } from '@/lib/types/materials';
import { findDuplicateGroups, hasIfraLimits } from '@/lib/materials/duplicates';
import MaterialsTable from '@/components/materials/MaterialsTable';
import DuplicatesPanel from '@/components/materials/DuplicatesPanel';
import CsvImport from '@/components/materials/CsvImport';
import RouteTabs from '@/components/ui/RouteTabs';
import SavedToast from '@/components/ui/SavedToast';
import { ButtonLink, PageHeader } from '@/components/ui';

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
  }>;
}) {
  const { t, l } = await getT();
  const nl = l === 'nl';
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data, error }, { data: profile }, { data: lots }] = await Promise.all([
    supabase.from('materials').select(MATERIAL_COLS).order('name'),
    supabase.from('profiles').select('ifra_category,layout').single(),
    supabase.from('material_lots').select('material_id,qty_g'),
  ]);

  const rows = (data ?? []) as unknown as MaterialRow[];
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

  const byId = new Map(rows.map((r) => [r.id, r]));
  const ifraCovered = rows.filter((r) => {
    const parent = r.parent_id ? byId.get(r.parent_id) : undefined;
    const effIfra = r.ifra ?? parent?.ifra ?? null;
    const effAmend = r.ifra_amendment ?? parent?.ifra_amendment ?? null;
    return effIfra?.[category] != null || (!hasIfraLimits(effIfra) && (effAmend === 'none' || r.is_solvent));
  }).length;
  const ifraMissing = rows.length - ifraCovered;
  const dupGroups = findDuplicateGroups(rows, stock, category, l);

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
              <ButtonLink href="/app/materials/edit/new" variant="primary">
                {t('matNew')}
              </ButtonLink>
            </>
          }
          sub={
            rows.length > 0 && (
              <span className="tabular-nums">
            {nl ? `${rows.length} grondstoffen` : `${rows.length} materials`}
            <span aria-hidden="true"> · </span>
            {nl
              ? `${ifraCovered} IFRA ${category} gedekt`
              : `${ifraCovered} IFRA ${category} covered`}
            {ifraMissing > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#B25E00]">
                  {nl ? `${ifraMissing} onbekend` : `${ifraMissing} unknown`}
                </span>
              </>
            )}
              </span>
            )
          }
        />
      }
    >
      <SavedToast message={sp.saved ? t('perfumeSaved').replace('{name}', sp.saved) : null} />

      {!error && !rows.length ? (
        <CsvImport L={dict[l]} locale={l} kind="materials" help={t('csvFlexHelp')} prominent />
      ) : (
        <>
          <DuplicatesPanel groups={dupGroups} nl={nl} category={category} />
          <MaterialsTable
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
