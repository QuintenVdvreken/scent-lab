import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DEFAULT_GLASS, DEFAULT_PREFS, parseAccountPrefs, parseGlass, prefsFromForm, withAccountDefaults } from '../prefs';

test('leeg of ongeldig profiel valt terug op de standaard', () => {
  assert.deepEqual(parseAccountPrefs(null), DEFAULT_PREFS);
  assert.deepEqual(parseAccountPrefs({ prefs: { accent: 'neon', density: 'tiny', look: 'chrome', startPage: 'x', defaultTargetG: -4 } }), DEFAULT_PREFS);
});

test('formulier: lege getallen worden "geen standaard", schakelaar uit wordt false', () => {
  const fd = new FormData();
  fd.set('accent', 'rose');
  fd.set('density', 'compact');
  fd.set('look', 'liquid');
  fd.set('start_page', 'atelier');
  fd.set('default_target_g', '50');
  fd.set('default_bottle_ml', '');
  fd.set('tolerance_pct', '0,5');
  const prefs = prefsFromForm(fd);
  assert.equal(prefs.accent, 'rose');
  assert.equal(prefs.density, 'compact');
  assert.equal(prefs.look, 'liquid');
  assert.equal(prefs.startPage, 'atelier');
  assert.equal(prefs.playful, false);
  assert.equal(prefs.defaultTargetG, 50);
  assert.equal(prefs.defaultBottleMl, null);
  assert.equal(prefs.tolerancePct, 0.5);
  assert.deepEqual(parseAccountPrefs({ prefs }), prefs);
});

test('instelling per idee wint van de accountstandaard', () => {
  const account = { ...DEFAULT_PREFS, defaultTargetG: 50, defaultMaturationDays: 28 };
  const merged = withAccountDefaults({ defaultTargetG: 20, defaultMaturationDays: null }, account);
  assert.equal(merged.defaultTargetG, 20);
  assert.equal(merged.defaultMaturationDays, 28);
});

/* ---- WP-D: opmaak, telefoonvolgorde dashboard, module aanzetten ---- */
import { makeFormat } from '../utils/format';
import { DEFAULT_DASHBOARD, PHONE_ORDER, parseDashboard, phoneOrder, switchColumn } from '../dashboard';
import { enableModule } from '../modules';

test('makeFormat en: punt als decimaalteken, groepering pas vanaf 5 cijfers, korte datum', () => {
  const f = makeFormat('en');
  assert.equal(f.g(2400.5), '2400.5 g');
  assert.equal(f.g(12400), '12,400 g');
  assert.equal(f.g(0.1234), '0.123 g');
  assert.equal(f.signed(0.1, 'g'), '+0.1 g');
  assert.equal(f.signed(-2, '%'), '−2%');
  assert.equal(f.money(3.84), '€3.84');
  assert.equal(f.money(null), '–');
  assert.equal(f.pct(22.5), '22.5%');
  assert.equal(f.date('2026-12-27'), '27 Dec 2026');
  assert.equal(f.dayMonth('2026-12-27'), '27 Dec');
  assert.equal(f.money(12, 'USD'), 'US$12.00');
});

test('makeFormat nl: komma als decimaalteken, punt als groepering, kleine maand', () => {
  const f = makeFormat('nl');
  assert.equal(f.g(2400.5), '2400,5 g');
  assert.equal(f.g(12400), '12.400 g');
  assert.equal(f.signed(0.1, 'g'), '+0,1 g');
  assert.equal(f.money(3.84).replace(/\s/g, ' '), '€ 3,84');
  assert.equal(f.date('2026-12-27'), '27 dec 2026');
  assert.equal(f.g(Number.NaN), '0 g');
});

test('makeFormat: gram met vaste decimalen en afwijking in procent (nooit −0%)', () => {
  const en = makeFormat('en');
  assert.equal(en.signed(0.21, 'g', 3, true), '+0.210 g');
  assert.equal(en.signed(0.21, 'g', 3), '+0.21 g');
  assert.equal(en.dev(0.04), '0.0%');
  assert.equal(en.dev(-0.04), '0.0%');
  assert.equal(en.dev(0.06), '+0.1%');
  assert.equal(en.dev(-6.04), '−6.0%');
  assert.equal(en.dev(9.96), '+10%');
  assert.equal(en.dev(-12.4), '−12%');
  assert.equal(en.dev(Number.NaN), '0.0%');
  assert.equal(makeFormat('nl').dev(1.25), '+1,3%');
});

test('dashboard op telefoon: standaardindeling volgt PHONE_ORDER, verbergen telt niet als verplaatsen', () => {
  assert.deepEqual(phoneOrder(DEFAULT_DASHBOARD), PHONE_ORDER);
  const hidden = DEFAULT_DASHBOARD.map((slot) => (slot.key === 'stock' ? { ...slot, hidden: true } : slot));
  assert.deepEqual(phoneOrder(hidden), PHONE_ORDER);
  assert.equal(phoneOrder(DEFAULT_DASHBOARD)[1], 'continue');
  assert.equal(phoneOrder(DEFAULT_DASHBOARD)[4], 'kpis');
});

test('dashboard op telefoon: wie zelf verplaatste, krijgt zijn eigen volgorde', () => {
  const moved = switchColumn(DEFAULT_DASHBOARD, 'today');
  const order = phoneOrder(moved);
  assert.deepEqual(order.slice(0, 2), ['start', 'kpis']);
  assert.equal(order[order.length - 1], 'today');
});

test('dashboard: oude indeling zonder activiteit krijgt het nieuwe blok op zijn standaardplek', () => {
  const old = DEFAULT_DASHBOARD.filter((slot) => slot.key !== 'activity');
  const parsed = parseDashboard({ dashboard: old });
  assert.equal(parsed[parsed.length - 1].key, 'activity');
  assert.deepEqual(phoneOrder(parsed), PHONE_ORDER);
});

test('module aanzetten: Mixlab zet Collectie mee aan en laat Neus zoals het was', () => {
  assert.deepEqual(enableModule({ nose: false, collection: false, mixlab: false }, 'mixlab'), { nose: false, collection: true, mixlab: true });
  assert.deepEqual(enableModule({ nose: true, collection: true, mixlab: false }, 'nose'), { nose: true, collection: true, mixlab: false });
});

test('glassterkte: geheel getal tussen 0 en 100, anders de standaard', () => {
  assert.equal(parseGlass(undefined), DEFAULT_GLASS);
  assert.equal(parseGlass('abc'), DEFAULT_GLASS);
  assert.equal(parseGlass(''), DEFAULT_GLASS);
  assert.equal(parseGlass('40'), 40);
  assert.equal(parseGlass(72.4), 72);
  assert.equal(parseGlass(-5), 0);
  assert.equal(parseGlass(250), 100);
  const fd = new FormData();
  fd.set('glass', '85');
  assert.equal(prefsFromForm(fd).glass, 85);
  assert.equal(parseAccountPrefs({ prefs: { glass: 30 } }).glass, 30);
});
