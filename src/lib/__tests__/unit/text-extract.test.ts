import { describe, expect, test } from 'vitest';
import { extractFromDescription, inferScentProfileFromMeta } from '@/lib/materials/textExtract';

const c = (name: string, cas = '0-00-0') => ({ name, cas, pct: 1, isAllergen: false }) as any;

describe.each(['nl', 'en'] as const)('inferScentProfileFromMeta (%s)', (locale) => {
  const nl = locale === 'nl';
  test('nothing to go on', () => {
    expect(inferScentProfileFromMeta(null, [], locale)).toEqual({ family: null, note_position: null, strength: null, odor_desc: null });
    expect(inferScentProfileFromMeta('  ', [], locale).family).toBeNull();
  });
  test('oud with constituents', () => {
    const r = inferScentProfileFromMeta('Oud Royal', [c('Linalool', '78-70-6'), c('Linalool', '78-70-6'), c('qq myrrhol'), c('qq santalol'), c('qq cedrene'), c('qq nerolidol'), c('extra')], locale);
    expect(r.family).toBe(nl ? 'Houtig' : 'Woody');
    expect(r.note_position).toBe('base');
    expect(r.strength).toBe(4);
    expect(r.odor_desc!.split(', ')[0]).toBe(nl ? 'oudh' : 'oud');
    expect(r.odor_desc!.split(', ').length).toBe(4);
  });
  test('rule descriptions when nothing else describes it', () => {
    const r = inferScentProfileFromMeta('Lemon Rose', [c('Unknown qq')], locale);
    expect(r).toEqual({
      family: 'Citrus',
      note_position: 'top',
      strength: 3,
      odor_desc: nl ? 'fris citrus, sprankelend, bloemig, zacht boeket' : 'crisp sparkling citrus, floral, soft petals',
    });
  });
  test('no family hits', () => {
    expect(inferScentProfileFromMeta('Zzz base', [], locale)).toEqual({ family: null, note_position: 'base', strength: null, odor_desc: null });
    expect(inferScentProfileFromMeta(null, [c('qq')], locale).family).toBeNull();
    expect(inferScentProfileFromMeta('Zzz', [], locale)).toEqual({ family: null, note_position: null, strength: null, odor_desc: null });
  });
});

describe.each(['nl', 'en'] as const)('extractFromDescription (%s)', (locale) => {
  const nl = locale === 'nl';
  test('explicit fields', () => {
    const r = extractFromDescription('Ambroxan\r\nBase note, strength: 2. Lasts 3 days.\nOdour: warm ambery wood\n10% in DPG\nby Firmenich', locale);
    expect(r).toMatchObject({ family: 'Amber', note_position: 'base', strength: 2, tenacity_hours: 72, odor_desc: 'warm ambery wood', dilution_pct: 10, solvent: 'DPG', supplier: 'Firmenich' });
  });
  test.each([
    ['A heart note that is very strong, 48 hours', 'heart', 4, 48],
    ['A top note, strong and rich, 99 days', 'top', 3, null],
    ['Something moderate 5000 hours', null, 2, null],
    ['Something subtle', null, 1, null],
    ['Something plain', null, null, null],
    ['Rose stuff', 'heart', null, null],
  ])('%s', (text, pos, strength, hours) => {
    const r = extractFromDescription(text, locale);
    expect(r.note_position).toBe(pos);
    expect(r.strength).toBe(strength);
    expect(r.tenacity_hours).toBe(hours);
  });
  test('odour from the first useful line, or from families', () => {
    expect(extractFromDescription('CAS 78-70-6 is here\n- A lovely fresh lemon zest', locale).odor_desc).toBe('A lovely fresh lemon zest');
    expect(extractFromDescription('lemon', locale).odor_desc).toBe(nl ? 'fris citrus, sprankelend' : 'crisp sparkling citrus');
    expect(extractFromDescription('qq', locale).odor_desc).toBeNull();
  });
  test('dilution out of range keeps the solvent', () => {
    const r = extractFromDescription('Musk 0% in Ethanol', locale);
    expect(r.dilution_pct).toBeNull();
    expect(r.solvent).toBe('Ethanol');
  });
  test('explicit supplier line wins', () => {
    expect(extractFromDescription('Supplier: Acme\nGivaudan quality', locale).supplier).not.toBe('Givaudan');
  });
});
