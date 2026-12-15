import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowStock, stockOverview, stockStatus } from '../formulas/stock';
import { currentStepIndex, nextIdeaStep } from '../formulas/ideaProgress';
import { activityDays, bestStreak, type ActivityEvent } from '../activity';
import { dayIn, isDateOnly } from '../utils/tz';

/* ---------- Voorraad: één regel voor “bijna op” ---------- */

test('voorraad: dezelfde status op elk scherm', () => {
  assert.equal(stockStatus(undefined, 0, 5), 'untracked');
  assert.equal(stockStatus(0, 0, 5), 'out');
  assert.equal(stockStatus(3, 4, 1), 'short');
  assert.equal(stockStatus(2, 0, 5), 'low');
  assert.equal(stockStatus(9, 0, 5), 'ok');
});

test('voorraad: inkooplijst neemt ook bijna op en op mee, met een verpakking als voorstel', () => {
  const lines = [
    { id: 'a', name: 'Ambroxan', pricePerG: 2, packG: 10 },
    { id: 'b', name: 'Bergamot', pricePerG: 0.5, packG: null },
    { id: 'c', name: 'Cedar', pricePerG: 1, limit: 1 },
    { id: 'd', name: 'Dihydro', pricePerG: 1 },
  ];
  const s = stockOverview(lines, { a: 2, b: 0, c: 2, d: 3 }, [{ material_id: 'd', grams: 5 }], 5);
  const by = Object.fromEntries(s.rows.map((r) => [r.id, r]));
  assert.equal(by.a.status, 'low');
  assert.equal(by.a.buy, 10);
  assert.equal(by.a.cost, 20);
  assert.equal(by.b.status, 'out');
  assert.equal(by.b.buy, null);
  assert.equal(by.c.status, 'ok', 'eigen drempel van 1 g');
  assert.equal(by.d.status, 'short');
  assert.equal(by.d.buy, 2);
  /* Tekorten eerst, daarna wat op is, daarna bijna op. */
  assert.deepEqual(s.shopping.map((r) => r.id), ['d', 'b', 'a']);
  assert.equal(s.unknownPrice, true);
  /* Dashboard en meldingen zeggen hetzelfde. */
  assert.deepEqual(lowStock(lines, { a: 2, b: 0, c: 2, d: 3 }, [{ material_id: 'd', grams: 5 }], 5).map((r) => [r.id, r.reason]), [['b', 'out'], ['d', 'short'], ['a', 'low']]);
});

/* ---------- Ideeën: de volgende stap ---------- */

test('idee: volgende stap volgt de reis', () => {
  const base = { hasIdea: false, notes: 0, lines: 0, batchStatuses: [] as string[], evaluations: 0, status: 'draft' };
  assert.equal(nextIdeaStep(base), 'idea');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true }), 'notes');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3 }), 'formula');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['planned'] }), 'batch');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['rejected', 'weighed'] }), 'mature');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['released'] }), 'evaluate');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['released'], evaluations: 1 }), 'done');
  assert.equal(nextIdeaStep({ ...base, status: 'approved' }), null);
});

test('idee: een overgeslagen stap trekt je niet terug', () => {
  const base = { hasIdea: false, notes: 0, lines: 0, batchStatuses: [] as string[], evaluations: 0, status: 'testing' };
  /* Geen zin geschreven, maar al een batch die rijpt: dan is beoordelen aan de beurt. */
  assert.equal(nextIdeaStep({ ...base, notes: 4, lines: 4, batchStatuses: ['maturing'] }), 'evaluate');
  /* Formule zonder gekozen noten: de proefbatch is aan de beurt, niet "beschrijf je idee". */
  assert.equal(nextIdeaStep({ ...base, lines: 3 }), 'batch');
  assert.equal(currentStepIndex([{ done: false }, { done: true }, { done: true }]), -1);
});

/* ---------- Logboek: tijdzone en reeks ---------- */

test('logboek: dagen in de tijdzone van de gebruiker en beste reeks', () => {
  assert.equal(dayIn('2026-12-10T23:30:00Z', 'Europe/Brussels'), '2026-12-11');
  assert.equal(dayIn('2026-12-10T23:30:00Z', 'UTC'), '2026-12-10');
  assert.equal(isDateOnly('2026-12-10'), true);
  assert.equal(isDateOnly('2026-12-10T00:00:00+00:00'), true);
  assert.equal(isDateOnly('2026-12-10T14:03:11.120Z'), false);
  const ev = (at: string): ActivityEvent => ({ id: at, kind: 'idea', at, title: 'x' });
  const days = activityDays([ev('2026-12-01T10:00:00Z'), ev('2026-12-02T10:00:00Z'), ev('2026-12-03T10:00:00Z'), ev('2026-12-10T23:30:00Z')], 14, new Date('2026-12-11T08:00:00Z'), (iso) => dayIn(iso, 'Europe/Brussels'));
  assert.equal(days[days.length - 1].count, 1, 'late avond in UTC is vandaag in Brussel');
  assert.equal(bestStreak(days), 3);
});

/* ---------- Verdunningen ---------- */

import { dilutionName, planDilution, takePlan } from '../stock/dilution';

test('verdunning: afwegen, naam en voorraad afnemen per lot', () => {
  assert.deepEqual(planDilution(10, 10), { pureG: 1, solventG: 9 });
  assert.deepEqual(planDilution(25, 1), { pureG: 0.25, solventG: 24.75 });
  assert.equal(planDilution(10, 100), null);
  assert.equal(planDilution(0, 10), null);
  assert.equal(dilutionName('Ambroxan', 10, 'ethanol'), 'Ambroxan 10% in ethanol');
  assert.equal(dilutionName('Ambroxan', 0.5, 'DPG'), 'Ambroxan 0.5% in DPG');
  const plan = takePlan([{ id: 'a', qty_g: 0.4 }, { id: 'b', qty_g: 2 }, { id: 'c', qty_g: 5 }], 1);
  assert.deepEqual(plan.updates, [{ id: 'a', qty_g: 0 }, { id: 'b', qty_g: 1.4 }]);
  assert.equal(plan.short, 0);
  assert.equal(takePlan([{ id: 'a', qty_g: 0.5 }], 2).short, 1.5);
});

/* ---------- Blindtest ---------- */

import { assignCodes, blindCodes, ranking } from '../blind/codes';
import { mediaPath, ownsMediaPath } from '../media/paths';

test('blindtest: unieke, niet-voor-de-hand-liggende codes en een geschudde volgorde', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const codes = blindCodes(6, rand);
  assert.equal(new Set(codes).size, 6);
  for (const code of codes) {
    assert.match(code, /^[1-9]\d{2}$/);
    assert.ok(!/^(\d)\1\1$/.test(code) && !'0123456789'.includes(code));
  }
  const coded = assignCodes([{ label: 'A' }, { label: 'B' }, { label: 'C' }], rand);
  assert.deepEqual(coded.map((c) => c.label).sort(), ['A', 'B', 'C']);
  const items = coded.map((c) => ({ ...c, kind: 'free' as const }));
  const r = ranking(items, { [items[0].code]: { score: 2, words: '' }, [items[1].code]: { score: 5, words: 'mooi' } }, items[2].code);
  assert.equal(r[0].score, 5);
  assert.equal(r[2].score, null);
});

test('media: paden blijven in de map van de gebruiker', () => {
  const path = mediaPath('u1', 'journal', 'image/jpeg');
  assert.match(path, /^u1\/journal\/[0-9a-f-]{36}\.jpg$/);
  assert.equal(ownsMediaPath('u1', path), true);
  assert.equal(ownsMediaPath('u2', path), false);
  assert.equal(ownsMediaPath('u1', 'u1/../u2/x.jpg'), false);
  assert.equal(ownsMediaPath('u1', null), false);
});

/* ---------- Neustraining ---------- */

import { choicesFor, familyScores, isRight, modeForLevel, nextCodes, pickRound, weightFor } from '../training/pick';

test('neustraining: niveau, codes, keuzes en spreiding in de tijd', () => {
  assert.equal(modeForLevel('starter'), 'family');
  assert.equal(modeForLevel(null), 'family');
  assert.equal(modeForLevel('pro'), 'name');
  const codes = nextCodes(['K7'], 30);
  assert.equal(new Set(codes).size, 30);
  for (const code of codes) assert.match(code, /^[A-HJ-NP-Z][2-9]$/);
  assert.ok(!codes.includes('K7'));

  const mats = [
    { id: 'a', name: 'Bergamotolie', family: 'Citrus', code: 'A2' },
    { id: 'b', name: 'Linalool', family: 'Bloemig', code: 'B3' },
    { id: 'c', name: 'Hedione', family: 'Bloemig', code: 'C4' },
    { id: 'd', name: 'Iso E Super', family: 'Houtig', code: 'D5' },
    { id: 'e', name: 'Vanilline', family: 'Gourmand', code: 'E6' },
  ];
  const fam = choicesFor(mats[1], mats, 'family');
  assert.equal(fam.length, 4);
  assert.ok(fam.includes('Bloemig'));
  const names = choicesFor(mats[1], mats, 'name');
  assert.equal(names.length, 4);
  assert.ok(names.includes('Linalool') && names.includes('Hedione'), 'liefst uit dezelfde familie');

  assert.equal(isRight('bloemig', mats[1], 'family'), true);
  assert.equal(isRight('iso e', mats[3], 'free'), false);
  assert.equal(isRight('isoesuper', mats[3], 'free'), true);
  assert.equal(isRight('Hedion', mats[2], 'name'), true);

  const now = Date.parse('2026-12-11T12:00:00Z');
  const ans = [
    { material_id: 'a', correct: true, created_at: '2026-12-05T10:00:00Z' },
    { material_id: 'a', correct: true, created_at: '2026-12-06T10:00:00Z' },
    { material_id: 'b', correct: false, created_at: '2026-12-06T10:00:00Z' },
  ];
  assert.ok(weightFor('b', ans, now) > weightFor('c', ans, now) - 1, 'fout komt vaak terug');
  assert.ok(weightFor('a', ans, now) < weightFor('c', ans, now), 'goed gekend zakt weg');
  const round = pickRound(mats, ans, 5, Math.random, now);
  assert.equal(new Set(round.map((m) => m.id)).size, 5);
  assert.deepEqual(familyScores(mats, ans).find((s) => s.family === 'Citrus'), { family: 'Citrus', right: 2, total: 2 });
});

/* ---------- Moodboard op het ideeënbord ---------- */
import { boardLines, cleanUrl, hasOwnWords, isMusicUrl } from '../formulas/ideaBoard';

test('moodboard: alleen gewone webadressen', () => {
  assert.equal(cleanUrl('youtube.com/watch?v=1'), 'https://youtube.com/watch?v=1');
  assert.equal(cleanUrl('http://example.org'), 'http://example.org/');
  assert.equal(cleanUrl('javascript:alert(1)'), null);
  assert.equal(cleanUrl('data:text/html,hi'), null);
  assert.equal(cleanUrl('localhost'), null);
  assert.equal(cleanUrl('   '), null);
  assert.ok(isMusicUrl('https://open.spotify.com/track/x'));
  assert.ok(isMusicUrl('https://youtu.be/x'));
  assert.ok(!isMusicUrl('https://notspotify.com/x'));
});

test('moodboard: een foto of kleur is ook jouw inbreng', () => {
  const swatch = { id: 's', text: '', x: 10, y: 10, color: 'sun' as const, kind: 'swatch' as const, hex: '#c9a27e' };
  assert.ok(hasOwnWords({ notes: [swatch] }));
  assert.deepEqual(boardLines({ notes: [{ ...swatch, text: 'huid' }] }, true), ['Kleur #c9a27e: huid']);
  assert.ok(!hasOwnWords({ notes: [] }));
});

/* ---------- Concentraat en eindproduct ---------- */
import { carrierGrams, carrierKind, carrierOptions, concentrateFor, maxSafeInConcentrate, maxSafePct, splitFormula } from '../formulas/product';

const mats = new Map([
  ['eth', { id: 'eth', name: 'Ethanol (parfumalcohol)', isSolvent: true }],
  ['dpg', { id: 'dpg', name: 'Dipropyleenglycol (DPG)', isSolvent: true }],
  ['jojoba', { id: 'jojoba', name: 'Jojobaolie', isSolvent: true }],
  ['lin', { id: 'lin', name: 'Linalool', isSolvent: false }],
  ['hed', { id: 'hed', name: 'Hedione', isSolvent: false }],
]);

test('product: dragers per soort', () => {
  assert.equal(carrierKind('Ethanol (parfumalcohol)'), 'spray');
  assert.equal(carrierKind('Jojobaolie'), 'oil');
  assert.equal(carrierKind('Dipropyleenglycol (DPG)'), null);
  const all = [...mats.values()].filter((m) => m.isSolvent);
  assert.deepEqual(carrierOptions('spray', all).map((m) => m.id), ['eth']);
  assert.deepEqual(carrierOptions('home', all).map((m) => m.id), ['eth', 'dpg', 'jojoba']);
});

test('product: oude formule met alcohol wordt concentraat plus keuze', () => {
  const items = [
    { material_id: 'lin', grams: 1 },
    { material_id: 'hed', grams: 3 },
    { material_id: 'eth', grams: 16 },
  ];
  const r = splitFormula(items, mats, { pct: null, kind: null, carrier: 'ethanol' }, 18);
  assert.deepEqual(r.concentrate.map((i) => i.material_id), ['lin', 'hed']);
  assert.deepEqual(r.product, { kind: 'spray', pct: 20, carrierId: 'eth' });
  assert.deepEqual(r.converted, { name: 'Ethanol (parfumalcohol)', grams: 16 });
});

test('product: DPG is een grondstof en blijft in de formule', () => {
  const r = splitFormula([{ material_id: 'lin', grams: 2 }, { material_id: 'dpg', grams: 8 }], mats, { pct: null, kind: null, carrier: null }, 18);
  assert.equal(r.concentrate.length, 2);
  assert.equal(r.converted, null);
  assert.deepEqual(r.product, { kind: 'spray', pct: 18, carrierId: 'eth' });
});

test('product: nieuwe versie leest de bewaarde keuze', () => {
  const items = [{ material_id: 'lin', grams: 2 }, { material_id: 'dpg', grams: 0.5 }];
  const r = splitFormula(items, mats, { pct: 22, kind: 'oil', carrier: 'jojoba' }, 18);
  assert.equal(r.concentrate.length, 2, 'DPG als verdunner blijft in het concentraat');
  assert.deepEqual(r.product, { kind: 'oil', pct: 22, carrierId: 'jojoba' });
  assert.equal(r.converted, null);
  assert.equal(splitFormula([], mats, { pct: null, kind: null, carrier: null }, 18).product.pct, 18);
  // Een oude versie met een percentage maar zonder soort wordt nog omgezet.
  const legacy = splitFormula([{ material_id: 'lin', grams: 2 }, { material_id: 'eth', grams: 8 }], mats, { pct: 18, kind: null, carrier: 'ethanol' }, 18);
  assert.equal(legacy.concentrate.length, 1);
  assert.equal(legacy.product.pct, 20);
});

test('product: rekenen en IFRA op het eindproduct', () => {
  assert.equal(carrierGrams(2, 20), 8);
  assert.equal(concentrateFor(50, 18), 9);
  // Limiet 1% in het product; in een EdP van 20% mag de stof dus 5% van het concentraat zijn.
  const m = { isSolvent: false, dilutionPct: 100, ifra: { '4': 1 } };
  const info = maxSafeInConcentrate(m, '4', 19, 20);
  assert.ok(info && Math.abs(info.maxGrams - 1) < 0.001, `max ${info?.maxGrams}`);
  assert.equal(maxSafeInConcentrate(m, '4', 19, 0.5), null, 'bij 0,5% is er geen grens meer');
  assert.equal(maxSafePct((p) => p <= 12.34), 12.3);
  assert.equal(maxSafePct(() => true), 40);
  assert.equal(maxSafePct(() => false), 0);
});

/* ---------- Spraak op de weegschaal ---------- */
import { matchMaterial, normalizeSpeech, parseVoice } from '../lab/voice';

const lib = [
  { id: 'iso', name: 'Iso E Super (OTNE)' },
  { id: 'hed', name: 'Hedione (methyldihydrojasmonaat)' },
  { id: 'lin', name: 'Linalool' },
  { id: 'lim', name: 'Limoneen' },
  { id: 'amb', name: 'Ambroxan' },
  { id: 'van10', name: 'Vanilline 10%' },
];

test('spraak: getallen uit gesproken taal', () => {
  assert.equal(normalizeSpeech('twee komma vijf gram'), '2.5 gram');
  assert.equal(normalizeSpeech('anderhalve gram'), '1.5 gram');
  assert.equal(normalizeSpeech('een halve gram'), '0.5 gram');
  assert.equal(normalizeSpeech('voeg een druppel toe'), 'voeg 1 druppel toe');
  assert.equal(normalizeSpeech('maak er een EDP van'), 'maak er een edp van');
  assert.equal(normalizeSpeech('2,5 g'), '2.5 g');
});

test('spraak: grondstof herkennen, ook als het net anders klinkt', () => {
  assert.equal(matchMaterial('iso e super', lib)?.id, 'iso');
  assert.equal(matchMaterial('hedion', lib)?.id, 'hed');
  assert.equal(matchMaterial('ambrox', lib)?.id, 'amb');
  assert.equal(matchMaterial('vanilline', lib)?.id, 'van10');
  assert.equal(matchMaterial('otne', lib)?.id, 'iso');
  assert.equal(matchMaterial('citroen', lib), null);
});

test('spraak: opdrachten', () => {
  const r = parseVoice('Voeg 2 gram Iso E Super en drie druppels hedione toe', lib);
  assert.deepEqual(r.commands, [
    { t: 'add', id: 'iso', amount: 2, unit: 'g' },
    { t: 'add', id: 'hed', amount: 3, unit: 'drop' },
  ]);
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(parseVoice('zet linalool op 1,5 gram', lib).commands, [{ t: 'set', id: 'lin', amount: 1.5, unit: 'g' }]);
  assert.deepEqual(parseVoice('hedione naar 4 gram', lib).commands, [{ t: 'set', id: 'hed', amount: 4, unit: 'g' }]);
  assert.deepEqual(parseVoice('haal limoneen weg', lib).commands, [{ t: 'remove', id: 'lim' }]);
  assert.deepEqual(parseVoice('doe er nog een halve gram ambroxan bij', lib).commands, [{ t: 'add', id: 'amb', amount: 0.5, unit: 'g' }]);
  assert.deepEqual(parseVoice('200 milligram linalool', lib).commands, [{ t: 'add', id: 'lin', amount: 200, unit: 'mg' }]);
  assert.deepEqual(parseVoice('maak er een EDT van', lib).commands, [{ t: 'product', kind: 'spray', preset: 'edt' }]);
  assert.deepEqual(parseVoice('concentratie op 20 procent', lib).commands, [{ t: 'product', pct: 20 }]);
  assert.deepEqual(parseVoice('schaal naar 10 gram', lib).commands, [{ t: 'scale', grams: 10 }]);
  const mixed = parseVoice('voeg 1 gram linalool toe en maak het wat frisser', lib);
  assert.equal(mixed.commands.length, 1);
  assert.deepEqual(mixed.unknown, ['maak het wat frisser']);
});
