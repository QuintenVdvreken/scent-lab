import type { Locale } from '@/lib/utils/i18n/dict';

/**
 * Eén manier om getallen, gewichten, geld en datums te tonen, per taal.
 * Engels: 2400.5 g, 12,400 g, €3.84, 27 Dec 2026. Nederlands: 2400,5 g, 12.400 g, € 3,84, 27 dec 2026.
 * Gebruik dit in plaats van toFixed, toLocaleString of toLocaleDateString in schermen.
 */
export interface Fmt {
  locale: Locale;
  /** Gewoon getal met hoogstens `maxDp` decimalen. */
  num(v: number, maxDp?: number): string;
  /** Gewicht met eenheid. Zonder `dp`: onder 10 g tot 3 decimalen, onder 1000 g tot 2, anders tot 1. `fixed` toont altijd `dp` decimalen. */
  g(v: number, opts?: { dp?: number; fixed?: boolean }): string;
  /** Percentage met eenheid, standaard tot 2 decimalen. */
  pct(v: number, dp?: number): string;
  /** Met teken (+/−), voor afwijkingen. `fixed` toont altijd `dp` decimalen (gram op de resolutie van de weegschaal). */
  signed(v: number, unit: 'g' | '%', dp?: number, fixed?: boolean): string;
  /** Afwijking in procent: één decimaal onder 10 %, daarboven geen; wat op nul afrondt is 0,0% (nooit −0%). */
  dev(v: number): string;
  /** Geld, standaard in euro (of de valuta uit je instellingen); null wordt een liggend streepje. */
  money(v: number | null | undefined, currency?: string): string;
  /** 27 Dec 2026 */
  date(d: string | Date): string;
  /** 27 Dec 2026, 14:05 */
  dateTime(d: string | Date): string;
  /** 27 Dec (zonder jaar) */
  dayMonth(d: string | Date): string;
  /** maandag 27 december / Monday 27 December (dagkop in het logboek) */
  weekday(d: string | Date): string;
  /** 14:05 */
  time(d: string | Date, timeZone?: string): string;
}

const TAG: Record<Locale, string> = { en: 'en-GB', nl: 'nl-BE' };
const cache = new Map<Locale, Fmt>();

function toDate(d: string | Date): Date {
  if (d instanceof Date) return d;
  /* Een kale datum (2026-12-27) is een kalenderdag: niet laten verschuiven door de tijdzone. */
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
}

export function makeFormat(locale: Locale): Fmt {
  const hit = cache.get(locale);
  if (hit) return hit;
  const tag = TAG[locale] ?? 'en-GB';
  const nf = new Map<string, Intl.NumberFormat>();
  const number = (min: number, max: number) => {
    const key = `${min}:${max}`;
    let f = nf.get(key);
    if (!f) {
      f = new Intl.NumberFormat(tag, {
        minimumFractionDigits: min,
        maximumFractionDigits: max,
        useGrouping: 'min2',
      } as Intl.NumberFormatOptions);
      nf.set(key, f);
    }
    return f;
  };
  const safe = (v: number) => (Number.isFinite(v) ? v : 0);
  const autoDp = (v: number) => (Math.abs(v) < 10 ? 3 : Math.abs(v) < 1000 ? 2 : 1);
  const moneyFmt = new Map<string, Intl.NumberFormat>();
  const money = (currency: string) => {
    const code = /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : 'EUR';
    let m = moneyFmt.get(code);
    if (!m) {
      m = new Intl.NumberFormat(tag, { style: 'currency', currency: code });
      moneyFmt.set(code, m);
    }
    return m;
  };
  const date = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', year: 'numeric' });
  const dateTime = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dayMonth = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short' });
  const weekday = new Intl.DateTimeFormat(tag, { weekday: 'long', day: 'numeric', month: 'long' });
  const timeFmt = new Map<string, Intl.DateTimeFormat>();
  const time = (timeZone?: string) => {
    const key = timeZone ?? '';
    let t = timeFmt.get(key);
    if (!t) {
      t = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) });
      timeFmt.set(key, t);
    }
    return t;
  };
  const clean = (s: string) => s.replace(/\.$/, '');

  const fmt: Fmt = {
    locale,
    num: (v, maxDp = 2) => number(0, maxDp).format(safe(v)),
    g: (v, opts) => {
      const dp = opts?.dp ?? autoDp(safe(v));
      return `${number(opts?.fixed ? dp : 0, dp).format(safe(v))} g`;
    },
    pct: (v, dp = 2) => `${number(0, dp).format(safe(v))}%`,
    signed: (v, unit, dp, fixed = false) => {
      const n = safe(v);
      const d = dp ?? (unit === 'g' ? autoDp(n) : 2);
      const body = number(fixed ? d : 0, d).format(Math.abs(n));
      const sign = n > 0 ? '+' : n < 0 ? '−' : '±';
      return unit === 'g' ? `${sign}${body} g` : `${sign}${body}%`;
    },
    dev: (v) => {
      const n = safe(v);
      const d = Math.abs(n) < 9.95 ? 1 : 0;
      const r = Number(Math.abs(n).toFixed(d));
      const body = number(d, d).format(r);
      return r === 0 ? `${body}%` : `${n > 0 ? '+' : '−'}${body}%`;
    },
    money: (v, currency = 'EUR') => (v == null || !Number.isFinite(v) ? '–' : money(currency).format(v)),
    date: (d) => clean(date.format(toDate(d))),
    dateTime: (d) => dateTime.format(toDate(d)),
    dayMonth: (d) => clean(dayMonth.format(toDate(d))),
    weekday: (d) => weekday.format(toDate(d)),
    time: (d, timeZone) => time(timeZone).format(toDate(d)),
  };
  cache.set(locale, fmt);
  return fmt;
}
