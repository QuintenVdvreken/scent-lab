import { plural } from '@/lib/utils/i18n/plural';
import type { PreflightCheck } from '@/lib/batches/preflight';
import type { Fmt } from '@/lib/utils/format';

/** De zin bij een controle "Voor je weegt", in de taal van de gebruiker. */
export function preflightText(c: PreflightCheck, L: Record<string, string>, f: Fmt, category: string): string {
  const name = c.name ?? '';
  const pct = (v: number | undefined) => f.pct(v ?? 0, (v ?? 0) < 0.1 ? 4 : 2);
  const g = (v: number | undefined) => f.g(v ?? 0);
  switch (c.code) {
    case 'empty':
      return L.bEmptyHelp;
    case 'zero_lines':
      return plural(L, 'bPfZero', c.n ?? 0);
    case 'stock':
      return L.bPfStock.replace('{name}', name).replace('{need}', g(c.need)).replace('{have}', g(c.have));
    case 'carrier_stock':
      return L.bPfCarrierStock.replace('{name}', name).replace('{need}', g(c.need)).replace('{have}', g(c.have));
    case 'stock_untracked':
      return plural(L, 'bPfUntracked', c.n ?? 0);
    case 'ifra_over':
      return L.bPfOver.replace('{name}', name).replace('{actual}', pct(c.actual)).replace('{cat}', category).replace('{limit}', pct(c.limit));
    case 'ifra_prohibited':
      return L.bPfProhibited.replace('{name}', name);
    case 'ifra_cumulative':
      return L.bPfCumulative.replace('{name}', name).replace('{actual}', pct(c.actual)).replace('{limit}', pct(c.limit));
    case 'ifra_unverified':
      return L.bPfUnverified.replace('{name}', name);
    case 'ifra_spec':
      return L.bPfSpec.replace('{name}', name);
    case 'ifra_trial':
      return L.bPfTrial;
    case 'composition':
      return L.bPfComposition.replace('{name}', name);
    case 'inci':
      return L.bPfInci.replace('{name}', name);
    default:
      return c.code;
  }
}
