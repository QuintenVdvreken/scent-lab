// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildIcs, downloadIcs, smellEvents } from '@/lib/batches/ics';
import { dict } from '@/lib/i18n/dict';

afterEach(() => vi.restoreAllMocks());

describe('ics', () => {
  test('whole-day events with escaped text, a stable uid and CRLF lines', () => {
    const text = buildIcs(
      [
        { date: '2026-12-31', title: 'Smell B-1, day 7; now', description: 'Line one\nback\\slash' },
        { date: '2027-01-21', title: 'End' },
      ],
      'b1',
      new Date('2026-12-18T09:05:07.123Z'),
    );
    const lines = text.split('\r\n');
    expect(lines.slice(0, 4)).toEqual(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Scent Lab//Smell schedule//EN', 'CALSCALE:GREGORIAN']);
    expect(lines).toContain('UID:b1-20261231@scentlab');
    expect(lines).toContain('DTSTAMP:20261218T090507Z');
    expect(lines).toContain('DTSTART;VALUE=DATE:20261231');
    expect(lines).toContain('DTEND;VALUE=DATE:20270101');
    expect(lines).toContain('SUMMARY:Smell B-1\\, day 7\\; now');
    expect(lines).toContain('DESCRIPTION:Line one\\nback\\\\slash');
    expect(lines.filter((l) => l.startsWith('DESCRIPTION'))).toHaveLength(1);
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(2);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  test('smell points become events with the notification sentences', () => {
    const events = smellEvents(
      [
        { key: 'd7', day: 7, date: '2026-12-24' },
        { key: 'end', day: 28, date: '2027-01-14' },
      ],
      'B-9',
      dict.en,
    );
    expect(events).toEqual([
      { date: '2026-12-24', title: 'Smell B-9: day 7', description: dict.en.fNotifyDayBody },
      { date: '2027-01-14', title: 'B-9 has finished maturing', description: dict.en.fNotifyEndBody },
    ]);
  });

  test('download goes through an object URL and a temporary link', () => {
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadIcs('b.ics', 'BEGIN:VCALENDAR');
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:x');
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
