import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import MaterialsTable from '@/components/materials/MaterialsTable';
import CsvImport from '@/components/materials/CsvImport';
import StarterPanel from '@/components/atelier/StarterPanel';
import IfraPanel from '@/components/materials/IfraPanel';
import AllergenPanel from '@/components/common/AllergenPanel';
import { STARTER } from '@/lib/materials/starter';
import { ButtonLink, Card, Notice, PageHeader, tabBar, tabItem } from '@/components/ui';

export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; q?: string; pos?: string; fam?: string; sort?: string; dir?: string }>;
}) {
  const { t, l } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data, error }, { data: profile }, { data: lots }, { count: allergenCount }] = await Promise.all([
    supabase.from('materials').select(MATERIAL_COLS).order('name'),
    supabase.from('profiles').select('ifra_category').single(),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('allergen_refs').select('id', { count: 'exact', head: true }),
  ]);

  const rows = (data ?? []) as unknown as MaterialRow[];
  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);

  const sort = sp.sort === 'strength' || sp.sort === 'price' ? sp.sort : 'name';

  /* De bibliotheken laten zien wat er al klaarstaat, zodat je niet hoeft te raden wat je nog moet laden. */
  const casSet = new Set(rows.map((row) => String(row.cas ?? '').trim()).filter(Boolean));
  const starterHave = STARTER.filter((material) => casSet.has(material.cas)).length;
  const ifraHave = rows.filter((row) => row.ifra && Object.keys(row.ifra).length).length;

  return (
    <>
      <div className={tabBar}>
        <Link href="/app/materials" aria-current="page" className={tabItem(true)}>
          {t('matTab')}
        </Link>
        <Link href="/app/stock" className={tabItem(false)}>
          {t('stockTab')}
        </Link>
      </div>

      <PageHeader
        title={t('matTitle')}
        actions={
          <>
            <ButtonLink href="/api/materials/export">{t('csvExport')}</ButtonLink>
            <ButtonLink href="/app/materials/edit/new" variant="primary">
              {t('matNew')}
            </ButtonLink>
          </>
        }
      />

      {sp.saved && (
        <Notice tone="ok" role="status">
          {t('perfumeSaved').replace('{name}', sp.saved)}
        </Notice>
      )}

      {!error && !rows.length ? (
        <StarterPanel L={dict[l]} total={STARTER.length} have={starterHave} prominent />
      ) : (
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
      )}

      <div className="mt-6">
        <CsvImport L={dict[l]} kind="materials" help={t('csvHelp')} />
      </div>

      <Card id="bibliotheken" title={t('sLibraries')} labelledBy="libs-h" className="mt-6">
        <p className="mt-0 mb-4 text-[12px] text-muted">{t('libsHelp')}</p>
        <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
          {rows.length > 0 && <StarterPanel L={dict[l]} total={STARTER.length} have={starterHave} />}
          <IfraPanel L={dict[l]} n={ifraHave} total={rows.length} />
          <AllergenPanel L={dict[l]} count={allergenCount ?? 0} />
        </div>
      </Card>
    </>
  );
}
