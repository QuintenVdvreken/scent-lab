import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import NewFormulaForm from '@/components/NewFormulaForm';
import { scentChoices } from '@/lib/scentFamilies';
import { STARTER } from '@/lib/starter';

interface F { id: string; code: string; name: string; status: string; formula_versions: { id: string; version: number }[] }

export default async function Atelier() {
  const { t, l } = await getT(); const s = await createClient();
  const [{ data }, { data: itemRows }, { data: batchRows }, { data: matRows }, { count: allergenCount }] = await Promise.all([
    s.from('formulas').select('id,code,name,status,formula_versions(id,version)').order('created_at', { ascending: false }),
    s.from('formula_items').select('version_id'),
    s.from('batches').select('id,formula_version_id'),
    s.from('materials').select('cas,ifra'),
    s.from('allergen_refs').select('id', { count: 'exact', head: true }),
  ]);
  const rows = (data ?? []) as unknown as F[];
  const itemsPer = new Map<string, number>();
  for (const it of itemRows ?? []) itemsPer.set(it.version_id as string, (itemsPer.get(it.version_id as string) ?? 0) + 1);
  const batchesPer = new Map<string, number>();
  for (const b of batchRows ?? []) { const v = b.formula_version_id as string | null; if (v) batchesPer.set(v, (batchesPer.get(v) ?? 0) + 1); }
  /* De bibliotheken horen bij de grondstoffen, maar hun status hoort hier zichtbaar te zijn. */
  const mats = (matRows ?? []) as { cas: string | null; ifra: Record<string, number> | null }[];
  const casSet = new Set(mats.map((m) => String(m.cas ?? '').trim()).filter(Boolean));
  const starterHave = STARTER.filter((x) => casSet.has(x.cas)).length;
  const ifraHave = mats.filter((m) => m.ifra && Object.keys(m.ifra).length).length;
  const st: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };
  const groups: [string, string][] = [['draft', t('stDraft')], ['testing', t('stTesting')], ['approved', t('stApproved')], ['archived', t('stArchived')]];

  const lib = (name: string, status: string) => (
    <li key={name}><strong>{name}</strong><span>{status}</span></li>
  );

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
        <div id="new"><NewFormulaForm L={dict[l]} scents={scentChoices(l)} /></div>
        <section className="section lib-card" aria-labelledby="libs">
          <h2 id="libs">{t('sLibraries')}</h2>
          <p className="help" style={{ marginTop: 0 }}>{t('sLibrariesHelp')}</p>
          <ul className="lib-list">
            {lib(t('starterTitle'), starterHave ? t('libStarterHave').replace('{n}', String(starterHave)).replace('{total}', String(STARTER.length)) : t('libNotLoaded'))}
            {lib(t('ifraRefTitle'), mats.length ? t('libIfraCount').replace('{n}', String(ifraHave)).replace('{total}', String(mats.length)) : t('libNotLoaded'))}
            {lib(t('allergenLibTitle'), allergenCount ? t('allergenCount').replace('{n}', String(allergenCount)) : t('libNotLoaded'))}
          </ul>
          <Link className="btn" href="/app/materials#bibliotheken">{t('libManage')}</Link>
        </section>
      </aside>
      </div>
    </>
  );
}
