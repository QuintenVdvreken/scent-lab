import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import NewFormulaForm from '@/components/NewFormulaForm';

interface F { id: string; code: string; name: string; status: string; formula_versions: { id: string; version: number }[] }

export default async function Atelier() {
  const { t, l } = await getT(); const s = await createClient();
  const [{ data }, { data: itemRows }, { data: batchRows }] = await Promise.all([
    s.from('formulas').select('id,code,name,status,formula_versions(id,version)').order('created_at', { ascending: false }),
    s.from('formula_items').select('version_id'),
    s.from('batches').select('id,formula_version_id'),
  ]);
  const rows = (data ?? []) as unknown as F[];
  const itemsPer = new Map<string, number>();
  for (const it of itemRows ?? []) itemsPer.set(it.version_id as string, (itemsPer.get(it.version_id as string) ?? 0) + 1);
  const batchesPer = new Map<string, number>();
  for (const b of batchRows ?? []) { const v = b.formula_version_id as string | null; if (v) batchesPer.set(v, (batchesPer.get(v) ?? 0) + 1); }
  const st: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };
  const groups: [string, string][] = [['draft', t('stDraft')], ['testing', t('stTesting')], ['approved', t('stApproved')], ['archived', t('stArchived')]];

  const card = (f: F) => {
    const v = f.formula_versions.slice().sort((x, y) => y.version - x.version)[0];
    const n = v ? itemsPer.get(v.id) ?? 0 : 0;
    const b = f.formula_versions.reduce((sum, x) => sum + (batchesPer.get(x.id) ?? 0), 0);
    return (
      <Link className="bcard" href={`/app/atelier/${f.id}`} key={f.id}>
        <div className="bcard-top"><span className="bno">{f.code}</span><span className="tag">{st[f.status] ?? f.status}</span></div>
        <strong>{f.name}</strong>
        <span className="meta">{t('version')} {v?.version ?? 1} · {n} {t('materials').toLowerCase()} · {b} {t('batches').toLowerCase()}</span>
      </Link>
    );
  };

  return (
    <>
      <div className="head">
        <div><h1>{t('atTitle')}</h1><p className="slate" style={{ margin: '4px 0 0' }}>{t('atelierHelp')}</p></div>
        <a className="btn primary" href="#new">{t('ideaNew')}</a>
      </div>
      <div className="idea-grid">
      <div>
      {rows.length ? (
        <div className="board">
          {groups.map(([key, label]) => {
            const list = rows.filter((f) => f.status === key);
            if (!list.length) return null;
            return (
              <section key={key} aria-label={label}>
                <div className="stage-head"><h2>{label}</h2><span className="count">{list.length}</span></div>
                <div className="stage-list">{list.map(card)}</div>
              </section>
            );
          })}
        </div>
      ) : <div className="empty board-empty"><p>{t('fEmpty')}</p></div>}
      </div>
      <aside className="idea-side">
        <div id="new"><NewFormulaForm L={dict[l]} /></div>
        <section className="section"><h2>{t('sLibraries')}</h2><p className="slate">{t('starterTitle')}</p>
          <p className="help">{t('sLibrariesHelp')}</p>
          <Link className="btn" href="/app/materials">{t('materials')}</Link></section>
      </aside>
      </div>
    </>
  );
}
