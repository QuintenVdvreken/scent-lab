import { describe, expect, test } from 'vitest';
import { matchMaterial, parseVoice } from '@/lib/lab/voice';

const mats = [
  { id: 'iso', name: 'Iso E Super' },
  { id: 'hed', name: 'Hedione' },
  { id: 'hed2', name: 'Hedione HC' },
  { id: 'lin', name: 'Linalool' },
  { id: 'amb', name: 'Ambrox (Ambroxan)' },
];

describe('matchMaterial', () => {
  test('too short, exact, inner name, prefix, preferred', () => {
    expect(matchMaterial('x', mats)).toBeNull();
    expect(matchMaterial('ambroxan', mats)!.id).toBe('amb');
    expect(matchMaterial('hedione', mats)!.id).toBe('hed');
    expect(matchMaterial('hedi', mats, new Set(['hed2']))!.id).toBe('hed2');
    expect(matchMaterial('linalol', mats)!.id).toBe('lin');
    expect(matchMaterial('qqqq', mats)).toBeNull();
  });
});

describe('parseVoice', () => {
  const p = (text: string) => parseVoice(text, mats);
  test('products and presets', () => {
    expect(p('concentratie 18 procent').commands).toEqual([{ t: 'product', pct: 18 }]);
    expect(p('maak er 20%').commands).toEqual([{ t: 'product', pct: 20 }]);
    expect(p('maak er een olieparfum van').commands).toEqual([{ t: 'product', kind: 'oil' }]);
    expect(p('make it an eau de toilette').commands).toEqual([{ t: 'product', kind: 'spray', preset: 'edt' }]);
    expect(p('maak er een extrait van').commands).toEqual([{ t: 'product', kind: 'spray', preset: 'extrait' }]);
    expect(p('maak er een cologne van').commands).toEqual([{ t: 'product', kind: 'spray', preset: 'edc' }]);
    expect(p('make it an oil').commands).toEqual([{ t: 'product', kind: 'oil' }]);
    expect(p('maak er een edp van').commands).toEqual([{ t: 'product', kind: 'spray', preset: 'edp' }]);
  });
  test('scale', () => {
    expect(p('schaal naar 50 gram').commands).toEqual([{ t: 'scale', grams: 50 }]);
    expect(p('scale everything to 500 mg').commands).toEqual([{ t: 'scale', grams: 0.5 }]);
    expect(p('schaal naar 0 gram').unknown).toEqual(['schaal naar 0 gram']);
  });
  test('remove, set and add', () => {
    expect(p('haal linalool weg').commands).toEqual([{ t: 'remove', id: 'lin' }]);
    expect(p('verwijder qqqq').unknown).toHaveLength(1);
    expect(p('zet hedione op 3 gram').commands).toEqual([{ t: 'set', id: 'hed', amount: 3, unit: 'g' }]);
    expect(p('hedione naar twee').commands).toEqual([{ t: 'set', id: 'hed', amount: 2, unit: 'g' }]);
    expect(p('qqqq naar 3 gram').unknown).toHaveLength(1);
    expect(p('voeg 2 druppels iso e super toe').commands).toEqual([{ t: 'add', id: 'iso', amount: 2, unit: 'drop' }]);
    expect(p('voeg 0 gram iso e super toe').unknown).toHaveLength(1);
    expect(p('hedione 3 milligram').commands).toEqual([{ t: 'add', id: 'hed', amount: 3, unit: 'mg' }]);
    expect(p('qqqq 3 gram').unknown).toHaveLength(1);
    expect(p('hedione 0 gram').unknown).toHaveLength(1);
    expect(p('voeg anderhalve gram linalool toe en dan een druppel hedione').commands).toEqual([
      { t: 'add', id: 'lin', amount: 1.5, unit: 'g' },
      { t: 'add', id: 'hed', amount: 1, unit: 'drop' },
    ]);
  });
});
