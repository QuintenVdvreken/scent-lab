import Link from 'next/link';
import { getT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { stageOf } from '@/lib/batchcalc';
import { LEVEL_LABEL, isLevel } from '@/lib/experience';

interface B { id: string; number: string; product_name: string | null; status: string; target_g: number | null; maturation_until: string | null; created_at: string }
interface F { id: string; code: string; name: string; status: string; created_at: string }
interface E { id: string; timepoint_min: number; intensity: number | null; notes: string | null; created_at: string; batches: { id: string; number: string; product_name: string | null }[] | null }
const ACTIVE = ['planned', 'weighed', 'bottled', 'maturing', 'filtered'];

export default async function Home() {
  const { t, l } = await getT();
  const s = await createClient();
  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const { data: { user } } = await s.auth.getUser();
  const level = isLevel(user?.user_metadata?.experience) ? user.user_metadata.experience : null;
  const [{ data: prof }, { count: matCount }, { count: fCount }, { data: formulas }, { data: batches }, { data: evals }] = await Promise.all([
    s.from('profiles').select('display_name').single(),
    s.from('materials').select('id', { count: 'exact', head: true }),
    s.from('formulas').select('id', { count: 'exact', head: true }),
    s.from('formulas').select('id,code,name,status,created_at').order('created_at', { ascending: false }).limit(4),
    s.from('batches').select('id,number,product_name,status,target_g,maturation_until,created_at').order('created_at', { ascending: false }),
    s.from('evaluations').select('id,timepoint_min,intensity,notes,created_at,batches(id,number,product_name)').order('created_at', { ascending: false }).limit(4),
  ]);
  const rows = (batches ?? []) as unknown as B[];
  const active = rows.filter((b) => ACTIVE.includes(b.status));
  const released = rows.filter((b) => stageOf(b.status) === 'review');
  const empty = !matCount && !fCount && !rows.length;

  /* Wat vraagt nu een handeling? Een batch staat op de eerste stap die nog open is. */
  const next: { b: B; key: Key }[] = rows.flatMap((b): { b: B; key: Key }[] => {
    const stage = stageOf(b.status);
    if (stage === 'planned') return [{ b, key: 'dashActionWeigh' }];
    if (stage === 'weighed') return [{ b, key: 'dashActionBottle' }];
    if (stage === 'bottled') return [{ b, key: 'dashActionMacerate' }];
    if (stage === 'macerating') return [{ b, key: 'dashActionReview' }];
    return [];
  }).slice(0, 6);

  const statusKey: Record<string, Key> = { draft: 'stDraft', testing: 'stTesting', approved: 'stApproved', archived: 'stArchived', planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMacerating', filtered: 'bsBottled', bottled: 'bsBottled', released: 'bsReview', rejected: 'bsRejected' };

  return (
    <>
      <div className="head">
        <div>
          <h1>{t('dashboard')}</h1>
          <p className="slate" style={{ margin: '4px 0 0', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{prof?.display_name ? `${t('welcome')}, ${prof.display_name}` : t('welcome')}{level && <span className="pill">{t(LEVEL_LABEL[level])}</span>}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn primary" href="/app/atelier">{t('dashQuickAtelier')}</Link>
          <Link className="btn" href="/app/materials">{t('dashQuickMaterials')}</Link>
        </div>
      </div>

      {empty ? (
        <section className="empty" aria-labelledby="ob">
          <h2 id="ob" style={{ color: 'var(--ink)' }}>{t('onboardTitle')}</h2>
          <ul className="plain" style={{ marginTop: 16 }}>
            {([['/app/materials', 'onboard1'], ['/app/atelier', 'onboard2'], ['/app/settings', 'onboard3'], ['/app/collection', 'onboard4']] as const).map(([href, k]) => (
              <li key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                <span>{t(k)}</span><Link className="btn sm" href={href}>{t('onboardGo')}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <div className="stats">
            <div><b>{matCount ?? 0}</b><span className="slate">{t('statMaterials')}</span></div>
            <div><b>{fCount ?? 0}</b><span className="slate">{t('statFormulas')}</span></div>
            <div><b>{active.length}</b><span className="slate">{t('dashActive')}</span></div>
            <div><b>{released.length}</b><span className="slate">{t('dashReleased')}</span></div>
          </div>

          <section className="section" aria-labelledby="nx">
            <h2 id="nx">{t('dashNext')}</h2>
            {next.length ? (
              <ul className="plain" style={{ margin: 0 }}>
                {next.map(({ b, key }) => (
                  <li key={b.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                                          <span><Link href={`/app/batches/${b.id}`}><strong className="mono" style={{ background: 'none', padding: 0 }}>{b.number}</strong></Link>{b.product_name ? ` · ${b.product_name}` : ''}{b.target_g ? ` · ${b.target_g} g` : ''}</span>
                    <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="tag" style={{ background: 'var(--tint)', color: 'var(--blue-ink)' }}>{t(key)}</span><Link className="btn sm" href={`/app/batches/${b.id}`}>{t('open')}</Link></span>
                  </li>
                ))}
              </ul>
            ) : <p className="slate" style={{ margin: 0 }}>{t('dashNextNone')}</p>}
          </section>

          <div className="two">
            <section className="section" aria-labelledby="rf">
              <h2 id="rf">{t('dashRecentFormulas')}</h2>
              {(formulas ?? []).length ? (
                <ul className="plain" style={{ margin: 0 }}>
                  {(formulas as unknown as F[]).map((f) => (
                    <li key={f.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <Link href={`/app/atelier/${f.id}`}><strong>{f.name}</strong> <span className="tag">{f.code}</span></Link>
                      <span className="tag">{t(statusKey[f.status] ?? 'stDraft')}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="slate" style={{ margin: 0 }}>{t('dashNoFormulas')}</p>}
            </section>

            <section className="section" aria-labelledby="rb">
              <h2 id="rb">{t('dashRecentBatches')}</h2>
              {rows.length ? (
                <ul className="plain" style={{ margin: 0 }}>
                  {rows.slice(0, 4).map((b) => (
                    <li key={b.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <Link href={`/app/batches/${b.id}`}><strong className="mono" style={{ background: 'none', padding: 0 }}>{b.number}</strong>{b.product_name ? <span className="slate"> · {b.product_name}</span> : null}</Link>
                      <span className="tag">{t(statusKey[b.status] ?? 'bsPlanned')}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="slate" style={{ margin: 0 }}>{t('dashNoBatches')}</p>}
            </section>
          </div>

          <section className="section" aria-labelledby="re">
            <h2 id="re">{t('dashRecentEvals')}</h2>
            {(evals ?? []).length ? (
              <ul className="plain" style={{ margin: 0 }}>
                {(evals as unknown as E[]).map((e) => {
                  const batch = e.batches?.[0];
                  const h = Math.round((e.timepoint_min / 60) * 10) / 10;
                  return (
                    <li key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <span>{batch ? <Link href={`/app/batches/${batch.id}`}><span className="mono" style={{ background: 'none', padding: 0 }}>{batch.number}</span></Link> : '—'}{batch?.product_name ? ` · ${batch.product_name}` : ''}</span>
                      <span className="slate">{t('evalAt').replace('{h}', String(h))}{e.intensity != null ? ` · ${e.intensity}/5` : ''}{e.notes ? ` · ${e.notes.slice(0, 60)}` : ''} · {new Date(e.created_at).toLocaleDateString(loc)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="slate" style={{ margin: 0 }}>{t('dashEvalsNone')}</p>}
          </section>
        </>
      )}
    </>
  );
}
