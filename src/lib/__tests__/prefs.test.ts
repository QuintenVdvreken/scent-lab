import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PREFS, parseAccountPrefs, prefsFromForm, withAccountDefaults } from '../prefs';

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
