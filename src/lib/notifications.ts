import type { SupabaseClient } from '@supabase/supabase-js';
import { stageOf } from '@/lib/batches/calc';
import { LOW_STOCK_G, lowStock, type LowStockRow } from '@/lib/formulas/stock';
import { parseAccountPrefs, type NotifyPrefs } from '@/lib/prefs';

/*
 * Meldingen: een batch die (bijna) klaar is om te filteren en grondstoffen die op raken.
 * Eén bron voor de bel in de app en de dagelijkse e-mail, zodat ze altijd hetzelfde zeggen.
 */

export interface NotifyItem {
  /** Stabiel zolang de situatie niet verandert: wegklikken en e-mail onthouden op deze sleutel. */
  id: string;
  kind: 'mature' | 'stock';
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
}

const dayDiff = (date: string, today: Date) => {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${date.slice(0, 10)}T00:00:00`).getTime() - start.getTime()) / 86400000);
};

const fmtG = (v: number, nl: boolean) => (Math.round(v * 100) / 100).toLocaleString(nl ? 'nl-BE' : 'en-GB', { maximumFractionDigits: 2 });

/** Puur: maakt de meldingen uit batches en voorraadwaarschuwingen. */
export function buildNotifications({
  batches,
  alerts,
  prefs,
  today = new Date(),
  nl,
}: {
  batches: NotifyBatch[];
  alerts: LowStockRow[];
  prefs: NotifyPrefs;
  today?: Date;
  nl: boolean;
}): NotifyItem[] {
  const items: NotifyItem[] = [];

  if (prefs.mature) {
    for (const batch of batches) {
      if (stageOf(batch.status, batch.label) !== 'macerating' || !batch.maturation_until) continue;
      const left = dayDiff(batch.maturation_until, today);
      if (left > prefs.soonDays) continue;
      const name = batch.product_name ? `${batch.product_name} (${batch.number})` : batch.number;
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
      const left = fmtG(alert.stock, nl);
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
                ? `Nog ${left} g, te weinig voor je geplande batches (${fmtG(alert.need, nl)} g nodig).`
                : `${left} g left, not enough for planned batches (${fmtG(alert.need, nl)} g needed).`
              : nl
                ? `Bijna op: nog ${left} g.`
                : `Running low: ${left} g left.`,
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
  const batchQuery = s.from('batches').select('id,number,product_name,status,label,maturation_until').in('status', ['planned', 'maturing']);
  const [{ data: profile }, { data: mats }, { data: lots }, { data: batches }] = await Promise.all([
    uid ? profileQuery.eq('id', uid).single() : profileQuery.single(),
    uid ? matQuery.eq('user_id', uid) : matQuery,
    uid ? lotQuery.eq('user_id', uid) : lotQuery,
    uid ? batchQuery.eq('user_id', uid) : batchQuery,
  ]);
  const prefs = parseAccountPrefs(profile?.layout).notify;
  if (!prefs.mature && !prefs.stock) return [];

  const rows = (batches ?? []) as NotifyBatch[];
  const plannedIds = rows.filter((b) => b.status === 'planned').map((b) => b.id);
  const { data: planned } =
    prefs.stock && plannedIds.length ? await s.from('batch_items').select('material_id,planned_g').in('batch_id', plannedIds) : { data: [] };

  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[String(lot.material_id)] = (stock[String(lot.material_id)] ?? 0) + Number(lot.qty_g ?? 0);

  const defaultLimit = profile?.low_stock_g != null ? Number(profile.low_stock_g) : LOW_STOCK_G;
  const alerts = prefs.stock
    ? lowStock(
        (mats ?? []).map((m) => ({ id: String(m.id), name: String(m.name), pricePerG: null, limit: m.low_stock_g == null ? null : Number(m.low_stock_g) })),
        stock,
        (planned ?? []).map((item) => ({ material_id: String(item.material_id), grams: Number(item.planned_g) })),
        defaultLimit,
      )
    : [];

  return buildNotifications({ batches: rows, alerts, prefs, nl });
}
