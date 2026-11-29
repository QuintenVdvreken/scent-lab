import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import NewFormulaForm from '@/components/NewFormulaForm';
import AllergenPanel from '@/components/AllergenPanel';
import IfraPanel from '@/components/IfraPanel';
import StarterPanel from '@/components/StarterPanel';
interface F { id: string; code: string; name: string; status: string; formula_versions: { version: number }[] }
export default async function Atelier() {
  const { t, l } = await getT(); const s = await createClient();
  const [{ data }, { count }] = await Promise.all([s.from('formulas').select('id,code,name,status,formula_versions(version)').order('created_at', { ascending: false }), s.from('allergen_refs').select('id', { count: 'exact', head: true })]);
  const rows = (data ?? []) as unknown as F[];
  const st: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };
  return (
    <>
      <div className="head"><h1>{t('atTitle')}</h1><span className="slate">{t('fCount').replace('{n}', String(rows.length))}</span></div>
      {rows.length ? <div className="list" style={{ marginBottom: 24 }}>{rows.map((f) => (
        <div className="row" key={f.id} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><div className="nm"><Link href={`/app/atelier/${f.id}`}><strong>{f.name}</strong></Link><span className="tag">{f.code}</span><small>{t('version')} {Math.max(...f.formula_versions.map((v) => v.version), 1)}</small></div><span className="tag">{st[f.status] ?? f.status}</span></div>))}</div>
        : <div className="empty" style={{ marginBottom: 24 }}><p>{t('fEmpty')}</p></div>}
      <div style={{ maxWidth: 640 }}><StarterPanel L={dict[l]} kind="example" /></div>
      <div style={{ maxWidth: 640 }}><NewFormulaForm L={dict[l]} /><IfraPanel L={dict[l]} /><AllergenPanel L={dict[l]} count={count ?? 0} /></div>
    </>
  );
}
