import { describe, expect, test } from 'vitest';
import { dict } from '@/lib/i18n/dict';
import { plural } from '@/lib/utils/i18n/plural';
import { makeFormat } from '@/lib/utils/format';
import { preflightText } from '@/components/batches/preflightText';
import type { PreflightCheck } from '@/lib/batches/preflight';

const L = dict.en as Record<string, string>;
const f = makeFormat('en');
const say = (c: Partial<PreflightCheck> & Pick<PreflightCheck, 'code'>) => preflightText({ level: 'warn', ...c } as PreflightCheck, L, f, '4');

describe('preflightText', () => {
  test('every code gets its sentence, with names, grams and percentages', () => {
    expect(say({ code: 'empty' })).toBe(L.bEmptyHelp);
    expect(say({ code: 'zero_lines', n: 2 })).toBe(plural(L, 'bPfZero', 2));
    expect(say({ code: 'zero_lines' })).toBe(plural(L, 'bPfZero', 0));
    expect(say({ code: 'stock', name: 'Iso', need: 5, have: 2 })).toBe(L.bPfStock.replace('{name}', 'Iso').replace('{need}', f.g(5)).replace('{have}', f.g(2)));
    expect(say({ code: 'carrier_stock' })).toBe(L.bPfCarrierStock.replace('{name}', '').replace('{need}', f.g(0)).replace('{have}', f.g(0)));
    expect(say({ code: 'stock_untracked', n: 3 })).toBe(plural(L, 'bPfUntracked', 3));
    expect(say({ code: 'stock_untracked' })).toBe(plural(L, 'bPfUntracked', 0));
    expect(say({ code: 'ifra_over', name: 'Oak', actual: 0.05, limit: 1.5 })).toBe(
      L.bPfOver.replace('{name}', 'Oak').replace('{actual}', f.pct(0.05, 4)).replace('{cat}', '4').replace('{limit}', f.pct(1.5, 2)),
    );
    expect(say({ code: 'ifra_cumulative', name: 'Citral' })).toBe(L.bPfCumulative.replace('{name}', 'Citral').replace('{actual}', f.pct(0, 4)).replace('{limit}', f.pct(0, 4)));
    expect(say({ code: 'ifra_prohibited', name: 'X' })).toBe(L.bPfProhibited.replace('{name}', 'X'));
    expect(say({ code: 'ifra_unverified', name: 'X' })).toBe(L.bPfUnverified.replace('{name}', 'X'));
    expect(say({ code: 'ifra_spec', name: 'X' })).toBe(L.bPfSpec.replace('{name}', 'X'));
    expect(say({ code: 'ifra_trial' })).toBe(L.bPfTrial);
    expect(say({ code: 'composition', name: 'X' })).toBe(L.bPfComposition.replace('{name}', 'X'));
    expect(say({ code: 'inci', name: 'X' })).toBe(L.bPfInci.replace('{name}', 'X'));
  });

  test('an unknown code (from an older snapshot) shows the code itself', () => {
    expect(say({ code: 'future_check' as PreflightCheck['code'] })).toBe('future_check');
  });
});
