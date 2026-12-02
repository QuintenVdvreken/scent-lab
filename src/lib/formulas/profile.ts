import type { Pyramid } from '@/lib/perfumes/blend';
const KW = [/fresh|citrus|aquatic|marine|green|mint|aromatic|lemon|bergamot|grapefruit|lime|ozonic|cool/g, /fruit|apple|pineapple|berry|peach|pear|plum|cherry|tropical|passion|mango|currant|coconut/g, /sweet|vanilla|gourmand|caramel|honey|tonka|sugar|candy|praline|chocolate/g, /wood|cedar|vetiver|sandal|patchouli|oud|agarwood|birch|cypress|guaiac|oak/g, /spic|pepper|cinnamon|ginger|cardamom|saffron|clove|nutmeg|cumin|incense|smok/g, /musk|amber|powder|ambrox|iris|suede|leather/g];
export interface DbPerfume { accords?: string[]; key_notes?: string[]; pyramid?: Partial<Pyramid>; projection?: number; longevity?: number }
const cl = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
/** Leid een geurprofiel (6 assen, 0-5) af uit accords en noten van de 10ML-databank. Een schatting, geen meting. */
export function profileFromDb(p: DbPerfume): number[] {
  const a = (p.accords ?? []).join(' ').toLowerCase();
  const n = [...(p.key_notes ?? []), ...Object.values(p.pyramid ?? {}).flat()].join(' ').toLowerCase();
  return KW.map((re) => cl((a.match(re) ?? []).length * 2 + (n.match(re) ?? []).length * 0.8, 0, 5));
}
export const listFrom = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12);
