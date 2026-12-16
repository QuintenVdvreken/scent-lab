import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNotifications, type NotifyBatch } from '../notifications';
import { buildDigestEmail, freshItems } from '../notifyEmail';
import { parseBoardQuestions, MAX_CUSTOM_QUESTIONS } from '../formulas/ideaBoard';
import { cleanTags, parseFamilies, tagCounts, MAX_TAGS } from '../materials/tags';
import { DEFAULT_DASHBOARD, moveSlot, parseDashboard, switchColumn } from '../dashboard';
import { makeFormat } from '../utils/format';
import { DEFAULT_CONCENTRATIONS, DEFAULT_PREFS, concLabel, lumenStyleRule, parseAccountPrefs, parseConcentrations, prefsFromForm } from '../prefs';

/* ---------- Meldingen ---------- */

const today = new Date('2026-12-11T10:00:00');
const batch = (id: string, until: string | null, status = 'maturing'): NotifyBatch => ({
  id,
  number: `B-${id}`,
  product_name: id === 'a' ? 'Zomerregen' : null,
  status,
  maturation_until: until,
});

test('meldingen: klaar, bijna klaar en te ver weg', () => {
  const items = buildNotifications({
    batches: [batch('a', '2026-12-10'), batch('b', '2026-12-13'), batch('c', '2026-12-30'), batch('d', '2026-12-10', 'planned')],
    alerts: [],
    prefs: { ...DEFAULT_PREFS.notify, smell: false }, // WP-F: ruikschema getest in smell.test.ts
    today,
    nl: true,
  });
  assert.deepEqual(
    items.map((i) => i.id),
    ['mature-a-2026-12-10-ready', 'mature-b-2026-12-13-soon'],
  );
  assert.match(items[0].body, /Zomerregen \(B-a\) is uitgerijpt/);
  assert.match(items[1].body, /over 2 dagen/);
});

test('meldingen: voorraad eerst bij "op", uitgeschakeld = niets', () => {
  const alerts = [
    { id: 'm1', name: 'Iso E Super', stock: 3, need: 0, reason: 'low' as const },
    { id: 'm2', name: 'Bergamot', stock: 0, need: 0, reason: 'out' as const },
  ];
  const items = buildNotifications({ batches: [], alerts, prefs: DEFAULT_PREFS.notify, today, nl: false });
  assert.deepEqual(
    items.map((i) => i.id),
    ['stock-m2-out', 'stock-m1-low'],
  );
  const none = buildNotifications({
    batches: [batch('a', '2026-12-10')],
    alerts,
    prefs: { ...DEFAULT_PREFS.notify, mature: false, stock: false, smell: false }, // WP-F
    today,
    nl: true,
  });
  assert.equal(none.length, 0);
});

test('e-mail: enkel nieuwe meldingen, HTML wordt ontsnapt', () => {
  const items = buildNotifications({ batches: [batch('a', '2026-12-10')], alerts: [{ id: 'x', name: '<b>Oud</b>', stock: 0, need: 0, reason: 'out' }], prefs: DEFAULT_PREFS.notify, today, nl: true });
  assert.equal(freshItems(items, ['stock-x-out']).length, 1);
  assert.equal(freshItems(items, 'kapot').length, 2);
  const mail = buildDigestEmail(items, { nl: true, name: 'Q', origin: 'https://example.test' });
  assert.ok(!mail.html.includes('<b>Oud</b>'));
  assert.ok(mail.html.includes('&lt;b&gt;Oud&lt;/b&gt;'));
  assert.ok(mail.text.includes('https://example.test/app/batches/a'));
});

/* ---------- Ideeënbord ---------- */

test('bordvragen: onbekende sleutels en lege vragen vallen weg', () => {
  const parsed = parseBoardQuestions({
    questions: {
      hidden: ['goal', 'nope', 'goal'],
      custom: [
        { id: 'c1', label: '', question: '  Welk seizoen?  ' },
        { id: 'c1', label: 'dubbel', question: 'Nog eens' },
        { id: 'c2', question: '' },
      ],
    },
  });
  assert.deepEqual(parsed.hidden, ['goal']);
  assert.deepEqual(parsed.custom, [{ id: 'c1', label: 'Welk seizoen?', question: 'Welk seizoen?' }]);
  assert.deepEqual(parseBoardQuestions(null), { hidden: [], custom: [] });
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, label: '', question: `Vraag ${i}` }));
  assert.equal(parseBoardQuestions({ questions: { custom: many } }).custom.length, MAX_CUSTOM_QUESTIONS);
});

/* ---------- Tags en families ---------- */

test('tags: trimmen, dubbels weg, maximum', () => {
  assert.deepEqual(cleanTags(' zomer, Zomer ,  , citrus   fris'), ['zomer', 'citrus fris']);
  assert.equal(cleanTags(Array.from({ length: 30 }, (_, i) => `t${i}`)).length, MAX_TAGS);
  assert.deepEqual(cleanTags(null), []);
  assert.deepEqual(tagCounts([{ tags: ['a', 'B'] }, { tags: ['b'] }, { tags: null }]), [
    { tag: 'B', count: 2 },
    { tag: 'a', count: 1 },
  ]);
});

test('families: standaardfamilies en dubbels worden niet bewaard', () => {
  const fams = parseFamilies({
    families: [
      { label: 'Zeezout', color: '#123abc' },
      { label: 'zeezout', color: '#000000' },
      { label: 'Citrus', color: '#ffffff' },
      { label: 'Rook', color: 'rood' },
    ],
  });
  assert.deepEqual(
    fams.map((f) => f.label),
    ['Zeezout', 'Rook'],
  );
  assert.equal(fams[0].color, '#123abc');
  assert.match(fams[1].color, /^#[0-9a-f]{6}$/i);
});

/* ---------- Dashboard ---------- */

test('dashboard: standaard, nieuwe blokken achteraan, cijfers blijven bovenaan', () => {
  assert.deepEqual(parseDashboard(null), DEFAULT_DASHBOARD);
  const parsed = parseDashboard({ dashboard: [{ key: 'stock', col: 'main', hidden: true }, { key: 'kpis', col: 'side' }, { key: 'nope' }] });
  assert.deepEqual(parsed[0], { key: 'stock', col: 'main', hidden: true });
  assert.deepEqual(parsed[1], { key: 'kpis', col: 'top', hidden: false });
  assert.equal(parsed.length, DEFAULT_DASHBOARD.length);
});

test('dashboard: verplaatsen binnen de kolom en wisselen van kolom', () => {
  const up = moveSlot(DEFAULT_DASHBOARD, 'evals', -1);
  assert.deepEqual(
    up.filter((s) => s.col === 'main').map((s) => s.key),
    ['today', 'evals', 'maturation'],
  );
  assert.equal(moveSlot(DEFAULT_DASHBOARD, 'today', -1), DEFAULT_DASHBOARD);
  const moved = switchColumn(DEFAULT_DASHBOARD, 'stock');
  assert.deepEqual(moved.at(-1), { key: 'stock', col: 'main', hidden: false });
  assert.equal(switchColumn(DEFAULT_DASHBOARD, 'kpis'), DEFAULT_DASHBOARD);
});

/* ---------- Lumen en meldingen in de voorkeuren ---------- */

test('voorkeuren: Lumen-stijl en meldingen uit het formulier', () => {
  const fd = new FormData();
  fd.set('lumen_length', 'detailed');
  fd.set('lumen_style', 'evocative');
  fd.set('lumen_initiative', 'quiet');
  fd.set('notify_stock', 'on');
  fd.set('notify_soon_days', '7');
  const prefs = prefsFromForm(fd);
  assert.deepEqual(prefs.lumen, { length: 'detailed', style: 'evocative', initiative: 'quiet' });
  assert.deepEqual(prefs.notify, { mature: false, stock: true, soonDays: 7, email: false, smell: false }); // WP-F
  assert.deepEqual(parseAccountPrefs({ prefs: { lumen: { length: 'x' }, notify: { soonDays: 99 } } }).lumen, DEFAULT_PREFS.lumen);
  assert.equal(parseAccountPrefs({ prefs: { notify: { soonDays: 99 } } }).notify.soonDays, DEFAULT_PREFS.notify.soonDays);
  const rule = lumenStyleRule({ length: 'short', style: 'technical', initiative: 'quiet' });
  assert.match(rule, /ongevraagde/);
});

/* ---------- Speelse starters en eigen woorden ---------- */

import { PAIR_ROUNDS, SPARKS, drawSpark, hasOwnWords, pickPairs } from '../formulas/ideaBoard';

test('eigen woorden: leeg bord, getrokken kaartje en vraag van Lumen tellen niet', () => {
  const empty = { notes: [] };
  assert.equal(hasOwnWords(empty), false);
  assert.equal(hasOwnWords({ notes: [{ id: 'a', text: '', ask: 'Een kleur?', src: 'spark' as const, x: 1, y: 1, color: 'sun' as const }] }), false);
  assert.equal(hasOwnWords({ notes: [{ id: 'b', text: '', ask: 'Is "zee" koud?', src: 'lumen' as const, x: 1, y: 1, color: 'lilac' as const }] }), false);
  assert.equal(hasOwnWords({ notes: [{ id: 'c', text: 'Oranje', ask: 'Een kleur?', src: 'spark' as const, x: 1, y: 1, color: 'sun' as const }] }), true);
  assert.equal(hasOwnWords({ notes: [{ id: 'd', text: '', ask: 'Mijn eigen vraag', x: 1, y: 1, color: 'lilac' as const }] }), true);
  assert.equal(hasOwnWords({ notes: [], answers: { goal: 'rust' } }), true);
  assert.equal(hasOwnWords(empty, 'Een zomeravond'), true);
});

test('kaartje trekken: geen dubbel zolang er nog nieuwe zijn', () => {
  const first = SPARKS[0].nl;
  const board = { notes: [{ id: 'a', text: '', ask: first, src: 'spark' as const, x: 1, y: 1, color: 'sun' as const }] };
  for (let i = 0; i < 20; i++) assert.notEqual(drawSpark(board, true, () => i / 20), first);
  assert.equal(drawSpark({ notes: [] }, false, () => 0), SPARKS[0].en);
});

test('dit of dat: vijf verschillende paren', () => {
  const pairs = pickPairs(() => 0.3);
  assert.equal(pairs.length, PAIR_ROUNDS);
  assert.equal(new Set(pairs.map((pair) => pair.nl[0])).size, PAIR_ROUNDS);
});

/* ---------- Eigen concentraties in The Lab ---------- */

test('concentraties: eigen knoppen uit het formulier, gesorteerd en zonder dubbels', () => {
  const fd = new FormData();
  fd.set('conc_0_label', 'Parfum');
  fd.set('conc_0_pct', '22,5');
  fd.set('conc_1_label', '  Cologne  ');
  fd.set('conc_1_pct', '5');
  fd.set('conc_2_label', 'Dubbel');
  fd.set('conc_2_pct', '5');
  fd.set('conc_3_label', 'Leeg');
  fd.set('conc_3_pct', '');
  fd.set('conc_4_label', '');
  fd.set('conc_4_pct', '15');
  const prefs = prefsFromForm(fd);
  assert.deepEqual(prefs.concentrations, [
    { label: 'Cologne', pct: 5 },
    { label: '', pct: 15 },
    { label: 'Parfum', pct: 22.5 },
  ]);
  assert.equal(concLabel(prefs.concentrations[2], makeFormat('nl')), 'Parfum 22,5%');
  assert.equal(concLabel(prefs.concentrations[2], makeFormat('en')), 'Parfum 22.5%');
  assert.equal(concLabel(prefs.concentrations[1], makeFormat('en')), '15%');
});

test('concentraties: leeg of ongeldig valt terug op EDT, EDP en Extrait', () => {
  assert.deepEqual(parseConcentrations([]), DEFAULT_CONCENTRATIONS);
  assert.deepEqual(parseConcentrations([{ label: 'X', pct: 0 }, { label: 'Y', pct: 140 }]), DEFAULT_CONCENTRATIONS);
  assert.deepEqual(parseAccountPrefs(null).concentrations, DEFAULT_CONCENTRATIONS);
  assert.deepEqual(parseAccountPrefs({ prefs: { concentrations: [{ label: 'Mist', pct: 4 }] } }).concentrations, [{ label: 'Mist', pct: 4 }]);
  assert.equal(parseConcentrations(Array.from({ length: 9 }, (_, i) => ({ label: '', pct: i + 1 }))).length, 6);
});

/* ---------- Etiketten op ware grootte ---------- */

import { LABEL_SIZES, clampMm, layoutLabel, perA4, sizeForBottle } from '../batches/labelLayout';

test('etiket: maat volgt het flesje, alles blijft binnen het etiket', () => {
  assert.equal(sizeForBottle(5).id, 'vial');
  assert.equal(sizeForBottle(10).id, 'ml10');
  assert.equal(sizeForBottle(30).id, 'ml30');
  assert.equal(sizeForBottle(100).id, 'ml100');
  assert.equal(clampMm(3), 10);
  assert.equal(clampMm(42.3), 42.5);
  const content = { name: 'Zomeravond aan zee', conc: 'EAU DE PARFUM · 18%', ml: '10 ml', batch: 'v2 · GL-261201-ZOM-02', qr: true };
  for (const s of [...LABEL_SIZES, { id: 'tall', nl: '', en: '', w: 25, h: 60 }]) {
    const lay = layoutLabel(s.w, s.h, content);
    for (const t of [lay.conc, lay.name, lay.ml, lay.batch]) {
      if (!t) continue;
      assert.ok(t.y > 0 && t.y <= s.h, `${s.id}: ${t.text} valt buiten de hoogte (${t.y})`);
      const width = t.text.length * t.size * 0.6;
      const left = t.anchor === 'middle' ? t.x - width / 2 : t.x;
      assert.ok(left >= 0 && left + width <= s.w + 0.5, `${s.id}: ${t.text} valt buiten de breedte`);
    }
    if (lay.qr) assert.ok(lay.qr.x >= 0 && lay.qr.y >= 0 && lay.qr.x + lay.qr.size <= s.w && lay.qr.y + lay.qr.size <= s.h, `${s.id}: QR valt buiten het etiket`);
  }
  assert.equal(layoutLabel(40, 14, content).qrTooSmall, false);
  assert.equal(layoutLabel(30, 10, content).qrTooSmall, true);
  assert.equal(layoutLabel(50, 30, { ...content, qr: false }).qr, null);
  assert.deepEqual(perA4(50, 30), { cols: 3, rows: 8, total: 24 });
});

/* ---------- Etiketeditor: velden, schalen en vastklikken ---------- */

import { autoDesign, designIssues, fillText, fromLocalTokens, parseDesign, rescaleDesign, snapDelta, templatize, toLocalTokens } from '../batches/labelDesign';

const VALS = { name: 'Zomeravond', conc: 'Eau de Parfum · 18%', ml: '30 ml', batch: 'v2 · GL-01', code: 'GL-01', date: '11-12-2026' };

test('etiketeditor: velden invullen en vertalen', () => {
  assert.equal(fillText('{name}\n{ml}', VALS), 'Zomeravond\n30 ml');
  assert.equal(fillText('{conc} · {ml}', { ...VALS, conc: '' }), '30 ml');
  assert.equal(fillText('{onbekend}', VALS), '{onbekend}');
  assert.equal(toLocalTokens('Batch {code} op {date}', true), 'Batch {code} op {datum}');
  assert.equal(fromLocalTokens('{naam} – {Inhoud} {datum}'), '{name} – {ml} {date}');
});

test('etiketeditor: automatische schikking, nieuwe maat en standaard bewaren', () => {
  const d = autoDesign(50, 30, VALS);
  assert.deepEqual(d.els.map((e) => e.id), ['conc', 'name', 'ml', 'batch', 'qr']);
  const big = rescaleDesign(d, 100, 60);
  const name = big.els.find((e) => e.id === 'name')!;
  const name0 = d.els.find((e) => e.id === 'name')!;
  assert.ok(name.kind === 'text' && name0.kind === 'text' && Math.abs(name.size - name0.size * 2) < 0.02);
  const literal = { ...d, els: d.els.map((e) => (e.id === 'name' && e.kind === 'text' ? { ...e, text: 'Zomeravond eau' } : e)) };
  const tpl = templatize(literal, VALS);
  assert.equal((tpl.els.find((e) => e.id === 'name') as { text: string }).text, '{name} eau');
  assert.deepEqual(parseDesign(JSON.parse(JSON.stringify(d))), d);
  assert.equal(parseDesign({ v: 2, els: [] }), null);
  const bad = parseDesign({ v: 1, w: 500, h: 2, els: [{ id: 'a', kind: 'text', text: 'x', size: 999 }, { id: 'a', kind: 'qr' }, { kind: 'qr' }] })!;
  assert.equal(bad.w, 150);
  assert.equal(bad.h, 10);
  assert.equal(bad.els.length, 1);
});

test('etiketeditor: vastklikken aan het midden en waarschuwingen', () => {
  const s = snapDelta({ x: 10, y: 5, w: 10, h: 4 }, 4.6, 0, [], 50, 30, 3, 1);
  assert.ok(Math.abs(s.dx - 5) < 1e-9);
  assert.equal(s.guideX, 25);
  const free = snapDelta({ x: 10, y: 10, w: 2, h: 2 }, 3, 3, [], 50, 30, 3, 0.5);
  assert.equal(free.guideX, null);
  /* Het standaardontwerp verbergt een te kleine QR (geen eigen waarschuwing bij openen); zichtbaar gemaakt wordt hij wel gemeld. */
  const auto = autoDesign(30, 10, VALS);
  assert.deepEqual(designIssues(auto, {}), []);
  const d = { ...auto, els: auto.els.map((e) => ({ ...e, hidden: false })) };
  const issues = designIssues(d, { name: { x: -2, y: 1, w: 10, h: 3 } }).map((i) => i.kind);
  assert.ok(issues.includes('qr-small'));
  assert.ok(issues.includes('outside'));
});
