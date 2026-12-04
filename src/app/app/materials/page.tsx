import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import MaterialsTable from '@/components/materials/MaterialsTable';
import CsvImport from '@/components/materials/CsvImport';
import StarterPanel from '@/components/atelier/StarterPanel';
import { STARTER } from '@/lib/materials/starter';
import RouteTabs from '@/components/ui/RouteTabs';
import SavedToast from '@/components/ui/SavedToast';
import { ButtonLink, PageHeader } from '@/components/ui';

export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; q?: string; pos?: string; fam?: string; sort?: string; dir?: string }>;
}) {
  const { t, l } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data, error }, { data: profile }, { data: lots }] = await Promise.all([
    supabase.from('materials').select(MATERIAL_COLS).order('name'),
    supabase.from('profiles').select('ifra_category').single(),
    supabase.from('material_lots').select('material_id,qty_g'),
  ]);

  const rows = (data ?? []) as unknown as MaterialRow[];
  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);

  const sort = sp.sort === 'strength' || sp.sort === 'price' ? sp.sort : 'name';

  const casSet = new Set(rows.map((row) => String(row.cas ?? '').trim()).filter(Boolean));
  const starterHave = STARTER.filter((material) => casSet.has(material.cas)).length;

  return (
    <RouteTabs
      items={[
        { href: '/app/materials', label: t('matTab') },
        { href: '/app/stock', label: t('stockTab') },
      ]}
    >
      <SavedToast message={sp.saved ? t('perfumeSaved').replace('{name}', sp.saved) : null} />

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
      />

      {!error && !rows.length ? (
        <div className="grid gap-4">
          <CsvImport L={dict[l]} locale={l} kind="materials" help={t('csvFlexHelp')} prominent />
          <StarterPanel L={dict[l]} total={STARTER.length} have={starterHave} prominent />
        </div>
      ) : (
        <>
          <MaterialsTable
            rows={rows}
            L={dict[l]}
            locale={l}
            category={profile?.ifra_category ?? '4'}
            stock={stock}
            loadError={Boolean(error)}
            initial={{
              q: sp.q ?? '',
              pos: ['top', 'heart', 'base'].includes(sp.pos ?? '') ? sp.pos! : '',
              fam: sp.fam ?? '',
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
