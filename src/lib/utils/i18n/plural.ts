/** Kiest de enkelvoudsvorm (sleutel + '1') bij precies 1, en vult {n} in. */
export function plural(L: Record<string, string>, key: string, n: number): string {
  const text = (n === 1 && L[`${key}1`]) || L[key] || '';
  return text.replace('{n}', String(n));
}
