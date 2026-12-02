export interface BatchTokens { date: Date; code: string; seq: number }
const pad = (n: number, w: number) => String(n).padStart(w, '0');
/** Tokens: {YY} {YYYY} {MM} {DD} {CODE} {NN} {NNN} */
export function formatBatchNumber(format: string, { date, code, seq }: BatchTokens) {
  return format.replace(/\{(YYYY|YY|MM|DD|CODE|NNN|NN)\}/g, (_, k: string) => ({
    YYYY: String(date.getFullYear()), YY: pad(date.getFullYear() % 100, 2), MM: pad(date.getMonth() + 1, 2), DD: pad(date.getDate(), 2),
    CODE: code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), NN: pad(seq, 2), NNN: pad(seq, 3),
  }[k] as string));
}
/** Eerstvolgende vrije batchnummer voor een datum en formulecode. */
export function nextBatchNumber(format: string, date: Date, code: string, existing: Iterable<string>) {
  const taken = new Set(existing);
  for (let seq = 1; seq < 1000; seq++) { const n = formatBatchNumber(format, { date, code, seq }); if (!taken.has(n)) return n; }
  throw new Error('Geen vrij batchnummer meer voor vandaag');
}
export const addDays = (d: Date, days: number) => { const x = new Date(d); x.setDate(x.getDate() + days); return x; };
