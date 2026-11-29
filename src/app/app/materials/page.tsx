import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { MATERIAL_COLS, type MaterialRow } from '@/lib/calc/atelier';
import MaterialsTable from '@/components/MaterialsTable';
import CsvImport from '@/components/CsvImport';
import StarterPanel from '@/components/StarterPanel';
import IfraPanel from '@/components/IfraPanel';
import AllergenPanel from '@/components/AllergenPanel';
import { STARTER } from '@/lib/starter';
export default async function MaterialsPage({ searchParams }: { searchParams: Promise<{ saved?: string; q?: string; pos?: string; fam?: string; sort?: string; dir?: string }> }) {
  const { t, l } = await getT(); const sp = await searchParams; const s = await createClient();
  const [{ data, error }, { data: prof }, { data: lots }, { count: allergenCount }] = await Promise.all([s.from('materials').select(MATERIAL_COLS).order('name'), s.from('profiles').select('ifra_category').single(), s.from('material_lots').select('material_id,qty_g'), s.from('allergen_refs').select('id', { count: 'exact', head: true })]);
  const rows = (data ?? []) as unknown as MaterialRow[];
  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);
  const sort = sp.sort === 'strength' || sp.sort === 'price' ? sp.sort : 'name';
  /* De bibliotheken laten zien wat er al klaarstaat, zodat je niet hoeft te raden wat je nog moet laden. */
  const casSet = new Set(rows.map((r) => String(r.cas ?? '').trim()).filter(Boolean));
  const starterHave = STARTER.filter((x) => casSet.has(x.cas)).length;
  const ifraHave = rows.filter((r) => r.ifra && Object.keys(r.ifra).length).length;
  return (
    <>
      <div className="tabs"><Link href="/app/materials" aria-current="page" className="on">{t('matTab')}</Link><Link href="/app/stock">{t('stockTab')}</Link></div>
      <div className="head"><h1>{t('matTitle')}</h1><div style={{ display: 'flex', gap: 8 }}><a className="btn" href="/api/materials/export">{t('csvExport')}</a><Link className="btn primary" href="/app/materials/edit/new">{t('matNew')}</Link></div></div>
      {sp.saved && <div className="note-ok" role="status">{t('perfumeSaved').replace('{name}', sp.saved)}</div>}
      {!error && !rows.length ? <StarterPanel L={dict[l]} total={STARTER.length} have={starterHave} prominent /> : <MaterialsTable rows={rows} L={dict[l]} locale={l} category={prof?.ifra_category ?? '4'} stock={stock} loadError={!!error} initial={{ q: sp.q ?? '', pos: ['top', 'heart', 'base'].includes(sp.pos ?? '') ? sp.pos! : '', fam: sp.fam ?? '', sort, dir: sp.dir === 'desc' ? 'desc' : 'asc' }} />}
      <div style={{ height: 24 }} /><CsvImport L={dict[l]} kind="materials" help={t('csvHelp')} />
      <div style={{ height: 24 }} />
      <section id="bibliotheken" className="section libs" aria-labelledby="libs-h">
        <h2 id="libs-h">{t('sLibraries')}</h2>
        <p className="help" style={{ margin: '0 0 16px' }}>{t('libsHelp')}</p>
        <div className="lib-grid">
          {rows.length > 0 && <StarterPanel L={dict[l]} total={STARTER.length} have={starterHave} />}
          <IfraPanel L={dict[l]} n={ifraHave} total={rows.length} />
          <AllergenPanel L={dict[l]} count={allergenCount ?? 0} />
        </div>
      </section>
    </>
  );
}
