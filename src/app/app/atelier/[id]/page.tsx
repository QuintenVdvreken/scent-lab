import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { MATERIAL_COLS, analyse, resolveMaterials, type Line, type MaterialRow } from '@/lib/calc/atelier';
import { COLORS } from '@/lib/types';
import IdeaBrief from '@/components/IdeaBrief';
import BatchBoard, { type BoardItem } from '@/components/BatchBoard';
import { parseBoard } from '@/lib/batchcalc';

export default async function IdeaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await createClient();
  const { data: f } = await s.from('formulas').select('id,code,name,status,created_at').eq('id', id).single(); if (!f) notFound();
  const { data: vs } = await s.from('formula_versions').select('id,version,notes,ifra_category,created_at').eq('formula_id', id).order('version');
  const versions = (vs ?? []) as { id: string; version: number; notes: string | null; ifra_category: string; created_at: string }[];
  if (!versions.length) notFound();
  const want = Number(sp.v); const v = versions.find((x) => x.version === want) ?? versions[versions.length - 1];
  const versionIds = versions.map((x) => x.id);
  const [{ data: items }, { data: mats }, { data: refs }, { data: batchRows }, { data: evalRows }, { data: prof }] = await Promise.all([
    s.from('formula_items').select('material_id,grams,flag').eq('version_id', v.id).order('position'),
    s.from('materials').select(MATERIAL_COLS),
    s.from('allergen_refs').select('cas,inci,threshold_leave_on,threshold_rinse_off'),
    s.from('batches').select('id,number,status,target_g,created_at,snapshot').in('formula_version_id', versionIds).order('created_at', { ascending: false }).limit(40),
    s.from('evaluations').select('timepoint_min,intensity,notes,created_at').in('formula_version_id', versionIds).order('created_at', { ascending: false }).limit(3),
    s.from('profiles').select('currency,layout').single(),
  ]);
  const by = new Map(resolveMaterials((mats ?? []) as unknown as MaterialRow[]).map((m) => [m.id, m]));
  const lines: Line[] = (items ?? []).flatMap((i) => {
    const m = by.get(i.material_id as string);
    return m ? [{ key: i.material_id as string, material: m, grams: Number(i.grams), flag: (i.flag as 'strong' | 'weak' | null) ?? null }] : [];
  });
  const a = analyse(lines, v.ifra_category, (refs ?? []).map((r) => ({ cas: r.cas as string, inci: r.inci as string, thresholdLeaveOn: Number(r.threshold_leave_on), thresholdRinseOff: Number(r.threshold_rinse_off) })));
  const t2 = a.totals; const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (n: number, d = 2) => n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
  const when = (min: number) => { const h = min / 60; if (h >= 24) { const d = Math.round((h / 24) * 10) / 10; return `${d} ${d === 1 ? t('day') : t('days')}`; } return `${Math.round(h * 10) / 10} ${t('hours')}`; };
  const money = (n: number, d = 2) => { try { return new Intl.NumberFormat(loc, { style: 'currency', currency: (prof?.currency as string) ?? 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(n); } catch { return fmt(n, d); } };
  const over = a.ifra.results.filter((r) => r.status === 'over').length;
  const warn = a.ifra.results.filter((r) => r.status === 'warn').length;
  const unknown = a.ifra.results.filter((r) => r.status === 'unknown').length;
  const statusLabel: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };
  const tiers = [['top', 'noteTop'], ['heart', 'noteHeart'], ['base', 'noteBase']] as const;
  const sorted = lines.filter((x) => x.grams > 0).sort((x, y) => y.grams - x.grams);
  const color = (k: string) => COLORS[Math.max(0, sorted.findIndex((x) => x.key === k)) % COLORS.length];
  const batches = (batchRows ?? []) as { id: string; number: string; status: string; target_g: number | null; created_at: string; snapshot: { version?: number } | null }[];
  const batchIds = batches.map((b) => b.id);
  const { data: biData } = batchIds.length ? await s.from('batch_items').select('batch_id,actual_g').in('batch_id', batchIds) : { data: [] as { batch_id: string; actual_g: number | null }[] };
  const batchProgress = new Map<string, { done: number; total: number }>();
  for (const x of (biData ?? []) as unknown as { batch_id: string; actual_g: number | null }[]) {
    const p = batchProgress.get(x.batch_id) ?? { done: 0, total: 0 };
    p.total += 1; if (x.actual_g != null) p.done += 1; batchProgress.set(x.batch_id, p);
  }
  const boardItems: BoardItem[] = batches.filter((b) => b.status !== 'rejected').map((b) => {
    const p = batchProgress.get(b.id);
    return { id: b.id, number: b.number, name: f.name, version: b.snapshot?.version, status: b.status, target: b.target_g == null ? null : Number(b.target_g), done: p?.done ?? 0, total: p?.total ?? 0 };
  });
  const evals = (evalRows ?? []) as { timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];

  return (
    <>
      <div className="head">
        <div><p className="slate" style={{ margin: 0 }}><Link href="/app/atelier">{t('atTitle')}</Link></p>
          <h1>{f.name} <span className="tag">{f.code}</span></h1>
          <p className="slate" style={{ margin: '4px 0 0' }}>{statusLabel[f.status] ?? f.status} · {t('version')} {v.version} · {new Date(v.created_at).toLocaleDateString(loc)}</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn" href={`/app/atelier/${f.id}/edit?v=${v.version}#make-batch`}>{t('batchNew')}</Link>
          <Link className="btn primary" href={`/app/atelier/${f.id}/edit?v=${v.version}`}>{t('openEditor')}</Link>
        </div>
      </div>
      <div className="idea-grid">
        <div>
          <IdeaBrief versionId={v.id} initial={v.notes ?? ''} L={dict[l]} />
          <section className="section" aria-labelledby="sc">
            <div className="rail-head"><h2 id="sc">{t('scentsTitle')}</h2><span className="pill">{lines.length}</span></div>
            {lines.length ? <>
              <div className="pyramid">
                {tiers.map(([k, lab]) => <div className={`tier ${k}`} key={k}><small>{t(lab)}</small>{a.pyramid[k].length ? a.pyramid[k].map((n) => <span key={n.key} className="note" style={{ borderColor: color(n.key) }}>{n.name}</span>) : <span className="slate" style={{ fontSize: '.86rem' }}>{t('noNotes')}</span>}</div>)}
              </div>
              <table className="mini scent-table">
                <thead><tr><th>{t('colMaterial')}</th><th>{t('colGrams')}</th><th>{t('concentrate')}</th></tr></thead>
                <tbody>{sorted.slice(0, 10).map((x) => <tr key={x.key}>
                  <td><span className="dot" style={{ background: color(x.key) }} aria-hidden="true" />{x.material.name}{x.material.dilutionPct < 100 && <span className="slate"> · {x.material.dilutionPct}%</span>}</td>
                  <td>{fmt(x.grams, 2)} g</td>
                  <td>{t2.totalGrams > 0 ? `${fmt((x.grams / t2.totalGrams) * 100, 1)}%` : '—'}</td>
                </tr>)}</tbody>
              </table>
              {sorted.length > 10 && <p className="help">+{sorted.length - 10} · <Link href={`/app/atelier/${f.id}/edit?v=${v.version}`}>{t('openEditor')}</Link></p>}
            </> : <div className="empty"><p>{t('noScents')}</p><Link className="btn primary" href={`/app/atelier/${f.id}/edit`}>{t('openEditor')}</Link></div>}
          </section>
        </div>
        <aside>
          <section className="section"><h2>{t('factsTitle')}</h2>
            <dl className="facts">
              <div><dt>{t('concentrate')}</dt><dd>{fmt(t2.concentratePct, 1)}%</dd></div>
              <div><dt>{t('totalGrams')}</dt><dd>{fmt(t2.totalGrams, 1)} g</dd></div>
              <div><dt>{t('costPerMl')}</dt><dd>{a.cost.perMl != null ? money(a.cost.perMl, 3) : '—'}</dd></div>
              <div><dt>{t('costTitle')}</dt><dd>{money(a.cost.total)}</dd></div>
            </dl>
            <div className="ifra-mini">
              <p style={{ margin: '12px 0 6px' }}><strong>{t('ifraTitle')}</strong> <span className="pill">{v.ifra_category}</span></p>
              {a.ifra.results.length ? <p className={over ? 'err' : warn ? 'st-warn' : 'slate'} style={{ margin: 0 }}>
                {over ? `${over} ${t('ifraOver').toLowerCase()}` : warn ? `${warn} ${t('ifraWarn').toLowerCase()}` : unknown ? `${unknown} ?` : '✓'} · <Link href={`/app/atelier/${f.id}/edit?v=${v.version}`}>{t('openEditor')}</Link>
              </p> : <p className="slate" style={{ margin: 0 }}>{t('ifraNone')}</p>}
            </div>
          </section>
          <section className="section"><h2>{t('evalTitle')}</h2>
            {evals.length ? <ul className="rows">{evals.map((e, i) => <li key={i}><div className="grow"><span>{when(e.timepoint_min)}</span>{e.notes && <small className="slate" style={{ display: 'block' }}>{e.notes}</small>}</div>{e.intensity != null && <strong>{e.intensity}/5</strong>}</li>)}</ul> : <p className="slate">{t('evalEmpty')}</p>}
          </section>
          {versions.length > 1 && <section className="section"><h2>{t('version')}</h2>
            <ul className="rows">{versions.slice().reverse().map((x) => <li key={x.id}><Link href={`/app/atelier/${f.id}?v=${x.version}`} className="grow">{t('version')} {x.version}</Link>{x.id === v.id && <span className="pill">●</span>}</li>)}</ul>
          </section>}
        </aside>
      </div>
      <section className="section" style={{ marginTop: 'var(--s5)' }} aria-labelledby="bf">
        <div className="rail-head"><h2 id="bf">{t('iterations')}</h2><Link className="btn sm" href="/app/batches">{t('batchesTitle')}</Link></div>
        <p className="help" style={{ marginTop: 0 }}>{t('iterationsHelp')}</p>
        {boardItems.length ? <BatchBoard items={boardItems} L={dict[l]} loc={loc} variant="idea" board={parseBoard(prof?.layout)} /> : <p className="slate">{t('noBatchesFormula')}</p>}
      </section>
    </>
  );
}
