import type { NotifyItem } from '@/lib/notifications';

/* De dagelijkse e-mail met meldingen: pure opbouw, zodat hij te testen is zonder iets te versturen. */

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildDigestEmail(items: NotifyItem[], { nl, name, origin }: { nl: boolean; name?: string | null; origin: string }) {
  const mature = items.filter((item) => item.kind === 'mature' || item.kind === 'smell'); // WP-F: ruikschema hoort bij de batches
  const stock = items.filter((item) => item.kind === 'stock');
  const subject =
    mature.length && stock.length
      ? nl
        ? `${mature.length} batch${mature.length === 1 ? '' : 'es'} en ${stock.length} grondstof${stock.length === 1 ? '' : 'fen'} vragen aandacht`
        : `${mature.length} batch${mature.length === 1 ? '' : 'es'} and ${stock.length} material${stock.length === 1 ? '' : 's'} need attention`
      : mature.length
        ? nl
          ? mature.length === 1
            ? `${mature[0].title}: ${mature[0].body}`
            : `${mature.length} batches zijn (bijna) klaar`
          : mature.length === 1
            ? `${mature[0].title}: ${mature[0].body}`
            : `${mature.length} batches are (almost) ready`
        : nl
          ? `${stock.length} grondstof${stock.length === 1 ? '' : 'fen'} raken op`
          : `${stock.length} material${stock.length === 1 ? '' : 's'} running low`;

  const hello = name ? (nl ? `Dag ${name},` : `Hi ${name},`) : nl ? 'Dag,' : 'Hi,';
  const intro = nl ? 'Dit vraagt vandaag aandacht in je lab:' : 'This needs attention in your lab today:';
  const section = (title: string, list: NotifyItem[]) =>
    list.length
      ? `<h2 style="margin:24px 0 8px;font-size:15px;color:#1d1d1f">${esc(title)}</h2>` +
        list
          .map(
            (item) =>
              `<a href="${esc(origin + item.href)}" style="display:block;padding:12px 14px;margin:0 0 8px;border:1px solid #e5e5ea;border-radius:12px;color:#1d1d1f;text-decoration:none">` +
              `<strong style="display:block;font-size:14px">${esc(item.title)}</strong>` +
              `<span style="display:block;font-size:13px;color:#6e6e73;margin-top:2px">${esc(item.body)}</span></a>`,
          )
          .join('')
      : '';

  const html =
    `<!doctype html><html><body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif">` +
    `<div style="max-width:520px;margin:0 auto;padding:32px 20px">` +
    `<p style="margin:0 0 4px;font-size:15px;font-weight:600;color:#1d1d1f">Scent Lab</p>` +
    `<div style="background:#fff;border-radius:16px;padding:24px;margin-top:12px">` +
    `<p style="margin:0;font-size:15px;color:#1d1d1f">${esc(hello)}</p>` +
    `<p style="margin:8px 0 0;font-size:14px;color:#6e6e73">${esc(intro)}</p>` +
    section(nl ? 'Rijping' : 'Maturation', mature) +
    section(nl ? 'Voorraad' : 'Stock', stock) +
    `</div>` +
    `<p style="margin:16px 4px 0;font-size:12px;color:#6e6e73">${esc(nl ? 'Je krijgt deze e-mail omdat meldingen per e-mail aanstaan.' : 'You get this email because email notifications are on.')} ` +
    `<a href="${esc(`${origin}/app/settings#meldingen`)}" style="color:#6e6e73">${esc(nl ? 'Instellingen' : 'Settings')}</a></p>` +
    `</div></body></html>`;

  const text = [
    hello,
    '',
    intro,
    ...items.map((item) => `- ${item.title}: ${item.body} ${origin}${item.href}`),
    '',
    `${nl ? 'Instellingen' : 'Settings'}: ${origin}/app/settings#meldingen`,
  ].join('\n');

  return { subject, html, text };
}

/** Wat nog niet gemaild werd. `sent` bevat de sleutels van de vorige keer. */
export function freshItems(items: NotifyItem[], sent: unknown): NotifyItem[] {
  const seen = new Set(Array.isArray(sent) ? sent.filter((id): id is string => typeof id === 'string') : []);
  return items.filter((item) => !seen.has(item.id));
}

/** Is e-mail op deze server ingesteld? Zonder sleutels tonen we dat eerlijk in de instellingen. */
export const emailConfigured = () =>
  Boolean(process.env.RESEND_API_KEY && process.env.NOTIFY_FROM_EMAIL && process.env.SUPABASE_SERVICE_ROLE_KEY);
