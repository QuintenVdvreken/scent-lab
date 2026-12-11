/** Blindtest: elke staal krijgt een willekeurige code, zodat je niet weet wat je ruikt. */

export interface BlindItem {
  code: string;
  label: string;
  kind: 'batch' | 'free';
  ref?: string;
}
export interface BlindRating {
  score: number | null;
  words: string;
}

/** Drie cijfers, zonder herhaling binnen één test en zonder “makkelijke” codes als 111 of 123. */
export function blindCodes(count: number, rand: () => number = Math.random): string[] {
  const out = new Set<string>();
  const easy = (code: string) => /^(\d)\1\1$/.test(code) || '0123456789'.includes(code) || '9876543210'.includes(code);
  while (out.size < count) {
    const code = String(100 + Math.floor(rand() * 900));
    if (!easy(code)) out.add(code);
  }
  return [...out];
}

/** Codes toekennen en de volgorde schudden, zodat de eerste staal niet de eerste keuze is. */
export function assignCodes<T extends { label: string }>(samples: T[], rand: () => number = Math.random): (T & { code: string })[] {
  const codes = blindCodes(samples.length, rand);
  const coded = samples.map((sample, index) => ({ ...sample, code: codes[index] }));
  for (let i = coded.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [coded[i], coded[j]] = [coded[j], coded[i]];
  }
  return coded;
}

/** Na het onthullen: van hoog naar laag, je favoriet bovenaan bij gelijke score. */
export function ranking(items: BlindItem[], ratings: Record<string, BlindRating>, winner: string | null) {
  return items
    .map((item) => ({ ...item, score: ratings[item.code]?.score ?? null, words: ratings[item.code]?.words ?? '' }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.code === winner ? -1 : b.code === winner ? 1 : 0));
}
