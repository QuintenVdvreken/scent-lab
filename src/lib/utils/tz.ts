import { headers } from 'next/headers';

export const DEFAULT_TZ = 'Europe/Brussels';

/** Is dit een tijdzone die de browser/Node kent? */
export function validTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** De tijdzone van de bezoeker (Vercel geeft die mee), anders die van het atelier. Servers draaien in UTC. */
export async function userTimeZone(): Promise<string> {
  const tz = (await headers()).get('x-vercel-ip-timezone');
  return validTimeZone(tz) ? tz : DEFAULT_TZ;
}

/** De kalenderdag (YYYY-MM-DD) van een tijdstip in een tijdzone. */
export function dayIn(iso: string | Date, tz: string): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Alleen een datum, zonder echt tijdstip (bv. een datumveld dat als middernacht UTC binnenkomt). */
export function isDateOnly(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) || /T00:00(:00(\.0+)?)?(Z|\+00(:?00)?)$/.test(iso);
}
