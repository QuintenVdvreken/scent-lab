import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  nextSmell,
  addDays,
  brusselsDay,
  currentSmellPoint,
  daysBetween,
  drydownFlags,
  drydownWantsVersion,
  maturationStart,
  parseDrydown,
  smellSchedule,
  validateDrydown,
  type Drydown,
} from '../smell';
import { buildNotifications, type NotifyBatch } from '../notifications';
import { DEFAULT_PREFS } from '../prefs';

const dd = (day: number, extra: Partial<Drydown> = {}): Drydown => ({
  day,
  medium: 'blotter',
  opening: [],
  heart: [],
  drydown: [],
  longevityH: null,
  projection: null,
  rating: null,
  items: {},
  offNotes: '',
  verdict: null,
  ...extra,
});

/* 28 dagen rijpen tot 29 dec: begonnen op 1 dec. */
const b28 = { maturation_until: '2026-12-29', maturation_days: 28 };
const at = (iso: string) => new Date(`${iso}T10:00:00Z`);

test('datums: optellen en verschil over maandgrens en zomertijd', () => {
  assert.equal(addDays('2026-12-29', -28), '2026-12-01');
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(daysBetween('2026-12-01', '2027-01-01'), 31);
  assert.equal(maturationStart('2026-12-29', 28), '2026-12-01');
  assert.equal(maturationStart('2026-12-29', null, 14), '2026-12-15');
  assert.equal(maturationStart('2026-12-29', null), '2026-12-01');
});

test('Brussel: 23:30 UTC is al de volgende dag', () => {
  assert.equal(brusselsDay(new Date('2026-12-14T23:30:00Z')), '2026-12-15');
  assert.equal(brusselsDay(new Date('2026-07-14T22:30:00Z')), '2026-07-15');
  assert.equal(brusselsDay(new Date('2026-12-14T22:30:00Z')), '2026-12-14');
});

test('schema: dag 1, dag 7, dag 14 en einde uit maturation_until en maturation_days', () => {
  const pts = smellSchedule(b28, [], at('2026-11-30'));
  assert.deepEqual(
    pts.map((p) => [p.key, p.day, p.date, p.state]),
    [
      ['d1', 1, '2026-12-02', 'upcoming'],
      ['d7', 7, '2026-12-08', 'upcoming'],
      ['d14', 14, '2026-12-15', 'upcoming'],
      ['end', 28, '2026-12-29', 'upcoming'],
    ],
  );
});

test('schema: dag 14 alleen bij een rijping langer dan 14 dagen (F19)', () => {
  assert.deepEqual(smellSchedule({ maturation_until: '2026-12-29', maturation_days: 10 }, []).map((p) => p.key), ['d1', 'd7', 'end']);
  assert.deepEqual(smellSchedule({ maturation_until: '2026-12-29', maturation_days: 14 }, []).map((p) => p.key), ['d1', 'd7', 'end']);
  assert.deepEqual(smellSchedule({ maturation_until: '2026-12-29', maturation_days: 15 }, []).map((p) => p.key), ['d1', 'd7', 'd14', 'end']);
});

test('schema: zonder einddatum leeg (nog niet aan het rijpen)', () => {
  assert.deepEqual(smellSchedule({ maturation_until: null, maturation_days: 28 }, []), []);
});

test('schema: zonder maturation_days rekent het met de standaardduur', () => {
  const pts = smellSchedule({ maturation_until: '2026-12-29', maturation_days: null }, [], at('2026-12-01'), 14);
  assert.equal(pts[0].date, '2026-12-16');
  const fallback = smellSchedule({ maturation_until: '2026-12-29', maturation_days: null }, [], at('2026-12-01'));
  assert.equal(fallback[0].date, '2026-12-02');
});

test('schema: korte rijping laat dag 7 (en dag 1) weg', () => {
  assert.deepEqual(smellSchedule({ maturation_until: '2026-12-10', maturation_days: 5 }, []).map((p) => p.key), ['d1', 'end']);
  assert.deepEqual(smellSchedule({ maturation_until: '2026-12-10', maturation_days: 7 }, []).map((p) => p.key), ['d1', 'end']);
  assert.deepEqual(smellSchedule({ maturation_until: '2026-12-10', maturation_days: 1 }, []).map((p) => p.key), ['end']);
});

test('toestanden: vandaag, te laat met herinnering binnen de marge, daarna stil', () => {
  const dueDay1 = smellSchedule(b28, [], at('2026-12-02'));
  assert.equal(dueDay1[0].state, 'due');
  assert.equal(dueDay1[0].remind, true);
  assert.equal(currentSmellPoint(dueDay1)?.key, 'd1');

  const twoLate = smellSchedule(b28, [], at('2026-12-04'));
  assert.equal(twoLate[0].state, 'late');
  assert.equal(twoLate[0].remind, true);

  const threeLate = smellSchedule(b28, [], at('2026-12-05'));
  assert.equal(threeLate[0].state, 'late');
  assert.equal(threeLate[0].remind, false);
  assert.equal(currentSmellPoint(threeLate)?.key, 'd1');

  /* Het einde blijft herinneren tot er beoordeeld is. */
  const endLate = smellSchedule(b28, [], at('2027-01-20'));
  assert.equal(endLate[3].state, 'late');
  assert.equal(endLate[3].remind, true);
  assert.equal(endLate[2].remind, false);
  assert.equal(endLate[1].remind, false);
});

test('gedaan: drydown-dag kiest het dichtstbijzijnde punt, gewone beoordeling telt op datum', () => {
  const withDrydown = smellSchedule(b28, [{ created_at: '2026-12-09T09:00:00Z', drydown: dd(6) }], at('2026-12-09'));
  assert.deepEqual(withDrydown.map((p) => p.state), ['late', 'done', 'upcoming', 'upcoming']);

  /* Gewone beoordeling op 3 dec (dag 2): telt voor dag 1. Eén op 30 nov (voor dag 1) telt nergens. */
  const plain = smellSchedule(
    b28,
    [
      { created_at: '2026-12-03T08:00:00Z' },
      { created_at: '2026-11-30T08:00:00Z' },
    ],
    at('2026-12-03'),
  );
  assert.deepEqual(plain.map((p) => p.state), ['done', 'upcoming', 'upcoming', 'upcoming']);

  const end = smellSchedule(b28, [{ created_at: '2026-12-30T08:00:00Z', drydown: dd(29) }], at('2026-12-30'));
  assert.equal(end[3].state, 'done');
  assert.equal(end[3].remind, false);
});

test('meldingen: dag 1 als smell-item met stabiele id; einde vervangt "klaar om te filteren"', () => {
  const batch = (id: string, until: string): NotifyBatch => ({ id, number: `B-${id}`, product_name: 'Zomerregen', status: 'maturing', maturation_until: until, maturation_days: 28 });
  const day1 = buildNotifications({ batches: [batch('a', '2026-12-29')], alerts: [], prefs: DEFAULT_PREFS.notify, today: at('2026-12-02'), nl: false });
  assert.deepEqual(day1.map((i) => i.id), ['smell:a:d1']);
  assert.equal(day1[0].kind, 'smell');
  assert.equal(day1[0].title, 'Smell Zomerregen (B-a): day 1');
  assert.equal(day1[0].href, '/app/batches/a#smell');

  /* Dag 14 (F19) herinnert ook. */
  const day14 = buildNotifications({ batches: [batch('a', '2026-12-29')], alerts: [], prefs: DEFAULT_PREFS.notify, today: at('2026-12-15'), nl: false });
  assert.deepEqual(day14.map((i) => i.id), ['smell:a:d14']);
  assert.equal(day14[0].title, 'Smell Zomerregen (B-a): day 14');

  const end = buildNotifications({ batches: [batch('a', '2026-12-29')], alerts: [], prefs: DEFAULT_PREFS.notify, today: at('2026-12-29'), nl: true });
  assert.deepEqual(end.map((i) => i.id), ['smell:a:end']);
  assert.equal(end[0].title, 'Zomerregen (B-a) is klaar met rijpen');

  /* "Bijna klaar" (heads-up) blijft; het blijft één melding per moment. */
  const soon = buildNotifications({ batches: [batch('a', '2026-12-29')], alerts: [], prefs: DEFAULT_PREFS.notify, today: at('2026-12-27'), nl: false });
  assert.deepEqual(soon.map((i) => i.id), ['mature-a-2026-12-29-soon']);

  /* Gedaan = geen melding. */
  const done = buildNotifications({
    batches: [batch('a', '2026-12-29')],
    alerts: [],
    prefs: DEFAULT_PREFS.notify,
    today: at('2026-12-02'),
    nl: false,
    evals: [{ batch_id: 'a', created_at: '2026-12-02T08:00:00Z', drydown: dd(1) }],
  });
  assert.equal(done.length, 0);
});

test('meldingen: opt-out smell valt terug op de oude "klaar"-melding', () => {
  const batch: NotifyBatch = { id: 'a', number: 'B-a', product_name: null, status: 'maturing', maturation_until: '2026-12-29', maturation_days: 28 };
  const off = { ...DEFAULT_PREFS.notify, smell: false };
  assert.equal(buildNotifications({ batches: [batch], alerts: [], prefs: off, today: at('2026-12-02'), nl: false }).length, 0);
  assert.deepEqual(
    buildNotifications({ batches: [batch], alerts: [], prefs: off, today: at('2026-12-29'), nl: false }).map((i) => i.id),
    ['mature-a-2026-12-29-ready'],
  );
});

test('validatie: dag 0-365 heel, houdbaarheid 0-48 uur, komma mag', () => {
  assert.deepEqual(validateDrydown({ day: '7', longevityH: '6,5' }), {});
  assert.deepEqual(validateDrydown({ day: 0, longevityH: null }), {});
  assert.deepEqual(validateDrydown({ day: '366', longevityH: '' }), { day: 'range' });
  assert.deepEqual(validateDrydown({ day: '1.5', longevityH: '' }), { day: 'range' });
  assert.deepEqual(validateDrydown({ day: '', longevityH: '' }), { day: 'range' });
  assert.deepEqual(validateDrydown({ day: '3', longevityH: '49' }), { longevityH: 'range' });
  assert.deepEqual(validateDrydown({ day: '3', longevityH: '-1' }), { longevityH: 'range' });
});

test('drydown: teruglezen, markeringen voor de volgende versie', () => {
  const parsed = parseDrydown({ day: 7, medium: 'skin', opening: ['citrus', 3], items: { m1: { balance: 'too_strong' }, m2: { balance: 'x' }, m3: { balance: 'balanced' } }, projection: 9, verdict: 'adjust' });
  assert.ok(parsed);
  assert.equal(parsed.medium, 'skin');
  assert.deepEqual(parsed.opening, ['citrus']);
  assert.equal(parsed.projection, null);
  assert.deepEqual(parsed.items, { m1: { balance: 'too_strong' }, m3: { balance: 'balanced' } });
  assert.deepEqual(drydownFlags(parsed), { m1: 'strong', m3: null });
  assert.equal(drydownWantsVersion(parsed), true);
  assert.equal(drydownWantsVersion(dd(7, { verdict: 'keep', items: { m3: { balance: 'balanced' } } })), false);
  assert.equal(parseDrydown(null), null);
  assert.equal(parseDrydown({ medium: 'skin' }), null);
});

test('nextSmell: het moment dat nu aan de beurt is, anders het eerstvolgende, anders niets', () => {
  const p = (key: 'd1' | 'd7' | 'end', date: string, state: 'upcoming' | 'due' | 'done' | 'late', remind = false) => ({ key, day: key === 'd1' ? 1 : key === 'd7' ? 7 : 28, date, state, remind });
  const today = '2026-12-10';
  assert.deepEqual(nextSmell([p('d1', '2026-12-04', 'done'), p('d7', '2026-12-10', 'due', true), p('end', '2027-01-01', 'upcoming')], today), { point: p('d7', '2026-12-10', 'due', true), due: true });
  assert.deepEqual(nextSmell([p('d1', '2026-12-04', 'late'), p('d7', '2026-12-11', 'upcoming')], today), { point: p('d7', '2026-12-11', 'upcoming'), due: false });
  assert.equal(nextSmell([p('d1', '2026-12-04', 'done')], today), null);
  assert.equal(nextSmell([], today), null);
});
