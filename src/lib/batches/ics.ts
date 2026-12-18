/*
 * Een agenda-bestand (.ics) met de ruikmomenten van een batch, in de browser gemaakt.
 * Zonder pushmeldingen is dit het seintje: dag 1, 7, 14 en het einde komen in je eigen agenda.
 * Hele dagen (VALUE=DATE), zodat de tijdzone niet uitmaakt.
 */

export interface IcsEvent {
  /** Kalenderdag, YYYY-MM-DD. */
  date: string;
  title: string;
  description?: string;
}

/** Tekst in een ICS-veld: backslash, komma, puntkomma en regeleinden ontsnappen (RFC 5545 §3.3.11). */
const esc = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const compact = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
const nextDay = (iso: string) => new Date(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** Bouwt de agenda. `uid` maakt elk moment uniek (bv. het batch-id), zodat een tweede import niet verdubbelt. */
export function buildIcs(events: IcsEvent[], uid: string, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Scent Lab//Smell schedule//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}-${compact(event.date)}@scentlab`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(event.date))}`,
      `SUMMARY:${esc(event.title)}`,
      ...(event.description ? [`DESCRIPTION:${esc(event.description)}`] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/** Laat de browser het bestand downloaden. */
export function downloadIcs(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** De ruikmomenten als agenda-afspraken, met dezelfde zinnen als de meldingen. */
export function smellEvents(points: { key: string; day: number; date: string }[], name: string, L: Record<string, string>): IcsEvent[] {
  return points.map((p) =>
    p.key === 'end'
      ? { date: p.date, title: L.fNotifyEnd.replace('{name}', name), description: L.fNotifyEndBody }
      : { date: p.date, title: L.fNotifyDay.replace('{name}', name).replace('{n}', String(p.day)), description: L.fNotifyDayBody },
  );
}
