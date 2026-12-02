import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict, type Key } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { stageOf } from '@/lib/batches/calc';
import { lowStock } from '@/lib/formulas/stock';
import { LEVEL_LABEL, isLevel } from '@/lib/experience';
import Notifications, { type AppNotification } from '@/components/Notifications';
import { ButtonLink, Card, Empty, PageHeader, Pill, listCard, listRow, muted } from '@/components/ui';

interface Batch {
  id: string;
  number: string;
  product_name: string | null;
  status: string;
  target_g: number | null;
  maturation_until: string | null;
  created_at: string;
  label?: { finished_at?: string | null } | null;
}
interface Formula {
  id: string;
  code: string;
  name: string;
  status: string;
  created_at: string;
}
interface Evaluation {
  id: string;
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
  batches: { id: string; number: string; product_name: string | null }[] | null;
}

const ACTIVE = ['planned', 'weighed', 'bottled', 'maturing', 'filtered'];
const STATUS_KEY: Record<string, Key> = {
  draft: 'stDraft',
  testing: 'stTesting',
  approved: 'stApproved',
  archived: 'stArchived',
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  maturing: 'bsMacerating',
  filtered: 'bsBottled',
  bottled: 'bsBottled',
  released: 'bsReview',
  finished: 'bsFinished',
  rejected: 'bsRejected',
};

const NEXT_ACTION: Record<string, Key> = {
  planned: 'dashActionWeigh',
  weighed: 'dashActionBottle',
  bottled: 'dashActionMacerate',
  macerating: 'dashActionReview',
};

const ONBOARD = [
  ['/app/materials', 'onboard1'],
  ['/app/atelier', 'onboard2'],
  ['/app/settings', 'onboard3'],
  ['/app/collection', 'onboard4'],
] as const;

const STATS = ['statMaterials', 'statFormulas', 'dashActive', 'dashReleased'] as const;

export default async function Home() {
  const { t, l } = await getT();
  const supabase = await createClient();
  const locale = l === 'nl' ? 'nl-BE' : 'en-GB';
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const level = isLevel(user?.user_metadata?.experience) ? user.user_metadata.experience : null;

  const [
    { data: profile },
    { count: materialCount },
    { count: formulaCount },
    { data: formulas },
    { data: batches },
    { data: evals },
    { data: matRows },
    { data: lotRows },
  ] = await Promise.all([
      supabase.from('profiles').select('display_name').single(),
      supabase.from('materials').select('id', { count: 'exact', head: true }),
      supabase.from('formulas').select('id', { count: 'exact', head: true }),
      supabase.from('formulas').select('id,code,name,status,created_at').order('created_at', { ascending: false }).limit(4),
      supabase
        .from('batches')
        .select('id,number,product_name,status,target_g,maturation_until,created_at,label')
        .order('created_at', { ascending: false }),
      supabase
        .from('evaluations')
        .select('id,timepoint_min,intensity,notes,created_at,batches(id,number,product_name)')
        .order('created_at', { ascending: false })
        .limit(4),
      supabase.from('materials').select('id,name,low_stock_g').order('name'),
      supabase.from('material_lots').select('material_id,qty_g'),
    ]);

  const rows = (batches ?? []) as unknown as Batch[];
  const active = rows.filter((batch) => ACTIVE.includes(batch.status));
  const released = rows.filter((batch) => {
    const st = stageOf(batch.status, batch.label);
    return st === 'review' || st === 'finished';
  });
  const isEmpty = !materialCount && !formulaCount && !rows.length;

  /* Wat vraagt nu een handeling? Een batch staat op de eerste stap die nog open is. */
  const next = rows.flatMap((batch): { batch: Batch; key: Key }[] => {
    const key = NEXT_ACTION[stageOf(batch.status, batch.label) ?? ''];
    return key ? [{ batch, key }] : [];
  }).slice(0, 6);

  const stats = [materialCount ?? 0, formulaCount ?? 0, active.length, released.length];

  /* Voorraad: wat is op, bijna op of niet genoeg voor wat er gepland staat. */
  const plannedIds = rows.filter((batch) => batch.status === 'planned').map((batch) => batch.id);
  const { data: plannedItems } = plannedIds.length
    ? await supabase.from('batch_items').select('material_id,planned_g').in('batch_id', plannedIds)
    : { data: [] as { material_id: string; planned_g: number }[] };
  const stockByMaterial: Record<string, number> = {};
  for (const lot of lotRows ?? []) {
    const key = lot.material_id as string;
    stockByMaterial[key] = (stockByMaterial[key] ?? 0) + Number(lot.qty_g ?? 0);
  }
  const alerts = lowStock(
    (matRows ?? []).map((material) => ({ id: material.id as string, name: material.name as string, pricePerG: null, limit: material.low_stock_g == null ? null : Number(material.low_stock_g) })),
    stockByMaterial,
    (plannedItems ?? []).map((item) => ({ material_id: item.material_id as string, grams: Number(item.planned_g) })),
  );
  const grams = (value: number) => (Math.round(value * 100) / 100).toLocaleString(locale, { maximumFractionDigits: 2 });

  /* Meldingen rechtsonder: voorraad die aandacht vraagt en rijping die bijna klaar is. */
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = (date: string) => Math.round((new Date(`${date.slice(0, 10)}T00:00:00`).getTime() - today.getTime()) / 86400000);
  const notifications: AppNotification[] = alerts.slice(0, 8).map((alert) => ({
    id: `stock-${alert.id}-${alert.reason}`,
    title: alert.name,
    body: `${t('notifStockLeft').replace('{n}', grams(alert.stock))} · ${alert.reason === 'out' ? t('stockAlertOut') : alert.reason === 'short' ? t('stockAlertShort') : t('stockAlertLow')}`,
    href: `/app/materials/edit/${alert.id}`,
    tone: alert.reason === 'low' ? 'warn' : 'bad',
  }));
  for (const batch of rows) {
    if (batch.status !== 'maturing' || !batch.maturation_until) continue;
    const left = daysLeft(batch.maturation_until);
    if (left > 3) continue;
    notifications.push({
      id: `mature-${batch.id}-${batch.maturation_until}`,
      title: t('notifMatureTitle'),
      body: [batch.number, batch.product_name, left <= 0 ? t('notifMatureReady') : t('notifMatureDays').replace('{n}', String(left))].filter(Boolean).join(' · '),
      href: `/app/batches/${batch.id}`,
      tone: 'info',
    });
  }

  return (
    <>
      <PageHeader
        title={t('dashboard')}
        actions={
          <>
            <ButtonLink href="/app/atelier" variant="primary">
              {t('dashQuickAtelier')}
            </ButtonLink>
            <ButtonLink href="/app/materials">{t('dashQuickMaterials')}</ButtonLink>
          </>
        }
      />

      {!isEmpty && (
        <div className="mb-6 overflow-hidden rounded-shell border border-line bg-surface p-5 shadow-soft backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-medium text-muted">{t('welcomeKicker')}</p>
              <h2 className="mt-0.5 flex flex-wrap items-center gap-2 text-[1.25rem]">
                {profile?.display_name ? `${profile.display_name}` : t('welcome')}
                {level ? <Pill tone="accent">{t(LEVEL_LABEL[level])}</Pill> : null}
              </h2>
              <p className={`mt-1 text-[13px] ${muted}`}>{t('welcomeSub')}</p>
            </div>
            <ButtonLink href="/app/atelier" variant="primary">
              {t('dashQuickAtelier')}
            </ButtonLink>
          </div>
        </div>
      )}

      {isEmpty ? (
        <Empty>
          <h2 className="text-ink">{t('onboardTitle')}</h2>
          <ul className={`mt-4 ${listCard}`}>
            {ONBOARD.map(([href, key]) => (
              <li key={key} className={listRow}>
                <span>{t(key)}</span>
                <ButtonLink href={href} size="sm">
                  {t('onboardGo')}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </Empty>
      ) : (
        <>
          {!formulaCount && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 shadow-soft backdrop-blur-xl">
              <div>
                <p className="m-0 text-[13px] font-medium">{t('fEmptyTitle')}</p>
                <p className="m-0 text-[12px] text-muted">{t('fEmpty')}</p>
              </div>
              <ButtonLink href="/app/atelier/new" variant="primary">
                {t('startFormula')}
              </ButtonLink>
            </div>
          )}

          <div className="my-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4">
            {STATS.map((key, index) => (
              <div
                key={key}
                className="group rounded-card border border-line bg-surface p-4 shadow-soft backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
              >
                <b className="block text-[1.9rem] font-bold tracking-tight text-ink">{stats[index]}</b>
                <span className={`text-[12px] font-medium uppercase tracking-wide ${muted}`}>{t(key)}</span>
              </div>
            ))}
          </div>

          <Card title={t('dashNext')} labelledBy="nx" as="section">
            {next.length ? (
              <ul className={`m-0 ${listCard}`}>
                {next.map(({ batch, key }) => (
                  <li key={batch.id} className={`${listRow} flex-wrap`}>
                    <span>
                      <Link href={`/app/batches/${batch.id}`}>
                        <strong className="font-mono">{batch.number}</strong>
                      </Link>
                      {batch.product_name ? ` · ${batch.product_name}` : ''}
                      {batch.target_g ? ` · ${batch.target_g} g` : ''}
                    </span>
                    <span className="flex items-center gap-2">
                      <Pill tone="accent">{t(key)}</Pill>
                      <ButtonLink href={`/app/batches/${batch.id}`} size="sm">
                        {t('open')}
                      </ButtonLink>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`m-0 ${muted}`}>{t('dashNextNone')}</p>
            )}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title={t('dashRecentFormulas')} labelledBy="rf">
              {(formulas ?? []).length ? (
                <ul className={`m-0 ${listCard}`}>
                  {(formulas as unknown as Formula[]).map((formula) => (
                    <li key={formula.id} className={listRow}>
                      <Link href={`/app/atelier/${formula.id}`}>
                        <strong>{formula.name}</strong> <Pill>{formula.code}</Pill>
                      </Link>
                      <Pill>{t(STATUS_KEY[formula.status] ?? 'stDraft')}</Pill>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={`m-0 ${muted}`}>{t('dashNoFormulas')}</p>
              )}
            </Card>

            <Card title={t('dashRecentBatches')} labelledBy="rb">
              {rows.length ? (
                <ul className={`m-0 ${listCard}`}>
                  {rows.slice(0, 4).map((batch) => {
                    const st = stageOf(batch.status, batch.label);
                    const badgeKey = st === 'finished' ? 'bsFinished' : (STATUS_KEY[batch.status] ?? 'bsPlanned');
                    return (
                      <li key={batch.id} className={listRow}>
                        <Link href={`/app/batches/${batch.id}`}>
                          <strong className="font-mono">{batch.number}</strong>
                          {batch.product_name ? <span className={muted}> · {batch.product_name}</span> : null}
                        </Link>
                        <Pill>{t(badgeKey)}</Pill>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={`m-0 ${muted}`}>{t('dashNoBatches')}</p>
              )}
            </Card>
          </div>

          <Card title={t('dashRecentEvals')} labelledBy="re">
            {(evals ?? []).length ? (
              <ul className={`m-0 ${listCard}`}>
                {(evals as unknown as Evaluation[]).map((evaluation) => {
                  const batch = evaluation.batches?.[0];
                  const hours = Math.round((evaluation.timepoint_min / 60) * 10) / 10;
                  return (
                    <li key={evaluation.id} className={`${listRow} flex-wrap`}>
                      <span>
                        {batch ? (
                          <Link href={`/app/batches/${batch.id}`}>
                            <span className="font-mono">{batch.number}</span>
                          </Link>
                        ) : (
                          '—'
                        )}
                        {batch?.product_name ? ` · ${batch.product_name}` : ''}
                      </span>
                      <span className={muted}>
                        {t('evalAt').replace('{h}', String(hours))}
                        {evaluation.intensity != null ? ` · ${evaluation.intensity}/5` : ''}
                        {evaluation.notes ? ` · ${evaluation.notes.slice(0, 60)}` : ''} ·{' '}
                        {new Date(evaluation.created_at).toLocaleDateString(locale)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={`m-0 ${muted}`}>{t('dashEvalsNone')}</p>
            )}
          </Card>
        </>
      )}

      <Notifications items={notifications} L={dict[l]} footHref="/app/stock" footLabel={t('stockAlertsOpen')} />
    </>
  );
}
