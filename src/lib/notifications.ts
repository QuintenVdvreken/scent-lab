import { baseIds } from '@/lib/batches/add';
import { stillToWeigh } from '@/lib/batches/mix';
import type { SupabaseClient } from '@supabase/supabase-js';
import { stageOf } from '@/lib/batches/calc';
import { LOW_STOCK_G, lowStock, type LowStockRow } from '@/lib/formulas/stock';
import { parseAccountPrefs, type NotifyPrefs } from '@/lib/prefs';
import { makeFormat } from '@/lib/utils/format';
import { brusselsDay, daysBetween, parseDrydown, smellSchedule, type Drydown } from '@/lib/smell';
import * as wpF from '@/lib/utils/i18n/wp/f';

/*
 * Meldingen: een batch die (bijna) klaar is om te filteren, het ruikschema (dag 1, dag 7, einde rijping)
 * en grondstoffen die op raken.
 * Eén bron voor de bel in de app en de dagelijkse e-mail, zodat ze altijd hetzelfde zeggen.
 */

export interface NotifyItem {
  /** Stabiel zolang de situatie niet verandert: wegklikken en e-mail onthouden op deze sleutel. */
  id: string;
  kind: 'mature' | 'stock' | 'smell';
  tone: 'bad' | 'warn' | 'info';
  title: string;
  body: string;
  href: string;
}

export interface NotifyBatch {
  id: string;
  number: string;
  product_name: string | null;
  status: string;
  label?: { finished_at?: string | null } | null;
  maturation_until: string | null;
  maturation_days?: number | null;
  base?: unknown;
}

/** Een beoordeling, genoeg om te zien welk ruikpunt al gedaan is. */
export interface NotifyEval {
  batch_id: string | null;
  created_at: string;
  drydown?: Drydown | null;
}

/* Kalenderdagen in België, niet in de tijdzone van de server (Vercel draait in UTC). */
const dayDiff = (date: string, today: Date) => daysBetween(brusselsDay(today), date.slice(0, 10));

/** Puur: maakt de meldingen uit batches en voorraadwaarschuwingen. */
export function buildNotifications({
  batches,
  alerts,
  prefs,
  today = new Date(),
  nl,
  evals = [],
  defaultDays = null,
}: {
  batches: NotifyBatch[];
  alerts: LowStockRow[];
  prefs: NotifyPrefs;
  today?: Date;
  nl: boolean;
  evals?: NotifyEval[];
  defaultDays?: number | null;
}): NotifyItem[] {
  const items: NotifyItem[] = [];
  const f = makeFormat(nl ? 'nl' : 'en');
  const T = nl ? wpF.nl : wpF.en;
  const nameOf = (batch: NotifyBatch) => (batch.product_name ? `${batch.product_name} (${batch.number})` : batch.number);
  /* Batches waarvan het ruikschema het einde al meldt: daar geen tweede "klaar"-melding. */
  const endBySmell = new Set<string>();

  if (prefs.smell !== false) {
    for (const batch of batches) {
      if (stageOf(batch.status, batch.label) !== 'macerating' || !batch.maturation_until) continue;
      const points = smellSchedule(
        { maturation_until: batch.maturation_until, maturation_days: batch.maturation_days ?? null },
        evals.filter((e) => e.batch_id === batch.id),
        today,
        defaultDays ?? undefined,
      );
      for (const point of points) {
        if (point.key === 'end' && point.date <= brusselsDay(today)) endBySmell.add(batch.id);
        if (!point.remind) continue;
        const name = nameOf(batch);
        items.push({
          id: `smell:${batch.id}:${point.key}`,
          kind: 'smell',
          tone: 'info',
          title: point.key === 'end' ? T.fNotifyEnd.replace('{name}', name) : T.fNotifyDay.replace('{name}', name).replace('{n}', String(point.day)),
          body: point.key === 'end' ? T.fNotifyEndBody : T.fNotifyDayBody,
          href: `/app/batches/${batch.id}#smell`,
        });
      }
    }
  }

  if (prefs.mature) {
    for (const batch of batches) {
      if (stageOf(batch.status, batch.label) !== 'macerating' || !batch.maturation_until) continue;
      const left = dayDiff(batch.maturation_until, today);
      if (left > prefs.soonDays) continue;
      if (left <= 0 && endBySmell.has(batch.id)) continue;
      const name = nameOf(batch);
      items.push({
        id: `mature-${batch.id}-${batch.maturation_until.slice(0, 10)}-${left <= 0 ? 'ready' : 'soon'}`,
        kind: 'mature',
        tone: 'info',
        title: left <= 0 ? (nl ? 'Klaar om te filteren' : 'Ready to filter') : nl ? 'Bijna klaar met rijpen' : 'Almost done maturing',
        body:
          left <= 0
            ? nl
              ? `${name} is uitgerijpt.`
              : `${name} has finished maturing.`
            : nl
              ? `${name} is over ${left} ${left === 1 ? 'dag' : 'dagen'} klaar.`
              : `${name} is ready in ${left} ${left === 1 ? 'day' : 'days'}.`,
        href: `/app/batches/${batch.id}`,
      });
    }
  }

  if (prefs.stock) {
    for (const alert of alerts) {
      const left = f.g(alert.stock, { dp: 2 });
      items.push({
        id: `stock-${alert.id}-${alert.reason}`,
        kind: 'stock',
        tone: alert.reason === 'low' ? 'warn' : 'bad',
        title: alert.name,
        body:
          alert.reason === 'out'
            ? nl
              ? 'Op. Tijd om bij te bestellen.'
              : 'Out of stock. Time to reorder.'
            : alert.reason === 'short'
              ? nl
                ? `Nog ${left}, te weinig voor je geplande batches (${f.g(alert.need, { dp: 2 })} nodig).`
                : `${left} left, not enough for planned batches (${f.g(alert.need, { dp: 2 })} needed).`
              : nl
                ? `Bijna op: nog ${left}.`
                : `Running low: ${left} left.`,
        href: `/app/materials/edit/${alert.id}`,
      });
    }
  }

  const rank = { bad: 0, info: 1, warn: 2 };
  return items.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

/**
 * Haalt alles op en bouwt de meldingen. Met `userId` (dagelijkse e-mail, service-rol) filtert het op die gebruiker;
 * zonder werkt het binnen de sessie en zorgt RLS daarvoor.
 */
export async function loadNotifications(s: SupabaseClient, { nl, userId }: { nl: boolean; userId?: string }): Promise<NotifyItem[]> {
  /* Met de service-rol is er geen RLS: dan filteren we zelf op de gebruiker. */
  const uid = userId ?? null;
  const profileQuery = s.from('profiles').select('low_stock_g,layout');
  const matQuery = s.from('materials').select('id,name,low_stock_g');
  const lotQuery = s.from('material_lots').select('material_id,qty_g');
  const batchSelect = (cols: string) => {
    const q = s.from('batches').select(cols).in('status', ['planned', 'maturing']);
    return uid ? q.eq('user_id', uid) : q;
  };
  const [{ data: profile }, { data: mats }, { data: lots }, batchRes] = await Promise.all([
    uid ? profileQuery.eq('id', uid).single() : profileQuery.single(),
    uid ? matQuery.eq('user_id', uid) : matQuery,
    uid ? lotQuery.eq('user_id', uid) : lotQuery,
    batchSelect('id,number,product_name,status,label,maturation_until,maturation_days,base:snapshot->base'),
  ]);
  /* Oudere databases zonder maturation_days: dan rekent het schema met de standaardduur. */
  const { data: batches } = batchRes.error ? await batchSelect('id,number,product_name,status,label,maturation_until,base:snapshot->base') : batchRes;
  const accountPrefs = parseAccountPrefs(profile?.layout);
  const prefs = accountPrefs.notify;
  const smellOn = prefs.smell !== false;
  if (!prefs.mature && !prefs.stock && !smellOn) return [];

  const rows = (batches ?? []) as unknown as NotifyBatch[];
  const maturingIds = rows.filter((b) => b.status === 'maturing').map((b) => b.id);
  let evals: NotifyEval[] = [];
  if (smellOn && maturingIds.length) {
    const evalSelect = (cols: string) => {
      const q = s.from('evaluations').select(cols).in('batch_id', maturingIds);
      return uid ? q.eq('user_id', uid) : q;
    };
    let res = await evalSelect('batch_id,created_at,drydown');
    /* Zonder migratie 0020 is er geen drydown-kolom: dan tellen we op datum. */
    if (res.error) res = await evalSelect('batch_id,created_at');
    evals = ((res.data ?? []) as unknown as { batch_id: string | null; created_at: string; drydown?: unknown }[]).map((e) => ({
      batch_id: e.batch_id,
      created_at: e.created_at,
      drydown: parseDrydown(e.drydown),
    }));
  }
  const plannedIds = rows.filter((b) => b.status === 'planned').map((b) => b.id);
  const { data: planned } =
    prefs.stock && plannedIds.length ? await s.from('batch_items').select('id,material_id,planned_g,actual_g').in('batch_id', plannedIds) : { data: [] };

  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[String(lot.material_id)] = (stock[String(lot.material_id)] ?? 0) + Number(lot.qty_g ?? 0);

  const defaultLimit = profile?.low_stock_g != null ? Number(profile.low_stock_g) : LOW_STOCK_G;
  const alerts = prefs.stock
    ? lowStock(
        (mats ?? []).map((m) => ({ id: String(m.id), name: String(m.name), pricePerG: null, limit: m.low_stock_g == null ? null : Number(m.low_stock_g) })),
        stock,
        stillToWeigh(planned ?? [], baseIds(rows)),
        defaultLimit,
      )
    : [];

  return buildNotifications({ batches: rows, alerts, prefs, nl, evals, defaultDays: accountPrefs.defaultMaturationDays });
}
