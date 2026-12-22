import { z } from 'zod';

/**
 * Voorstellen van Lumen: een knop die een vooraf ingevuld paneel opent. Een voorstel schrijft nooit zelf;
 * dat doet pas de bevestiging in dat paneel. Mag in clientcode.
 */
const id = z.string().uuid();
const grams = z.number().min(0.001).max(1000).transform((g) => Math.round(g * 1000) / 1000);
const line = z.object({ materialId: id, g: grams });

export const OfferSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('new_idea'), name: z.string().trim().max(120), notes: z.string().trim().max(2000) }),
  z.object({ kind: z.literal('make_batch'), formulaId: id }),
  z.object({ kind: z.literal('add_to_batch'), batchId: id, lines: z.array(line).min(1).max(10) }),
  z.object({
    kind: z.literal('split_batch'),
    batchId: id,
    variants: z.array(z.object({ g: grams, label: z.string().trim().max(60).default(''), add: z.array(line).max(10).default([]) })).min(1).max(4),
  }),
  z.object({ kind: z.literal('make_dilution'), materialId: id, pct: z.number().gt(0).lt(100), g: grams }),
  z.object({ kind: z.literal('open'), path: z.string().max(200) }),
]);
export type Offer = z.infer<typeof OfferSchema>;
export type OfferOf<K extends Offer['kind']> = Extract<Offer, { kind: K }>;

/** Alleen pagina's van de app zelf, zonder id's: een pagina met een id komt uit de eigen lijst van het model. */
const PAGES = ['/app', '/app/atelier', '/app/materials', '/app/stock', '/app/batches', '/app/nose', '/app/collection', '/app/settings', '/app/log'];
const OPEN_KIND = { formula: '/app/atelier/', batch: '/app/batches/', material: '/app/materials/edit/' } as const;
export type RefKind = keyof typeof OPEN_KIND;

/** Het model ziet korte namen (m1, b1, f1) in plaats van echte id's; hier staat waar ze naar wijzen. */
export type Refs = Map<string, { kind: RefKind; id: string }>;

/**
 * Zet ruwe voorstellen van het model om: korte namen worden echte id's, wat onbekend of ongeldig is valt weg.
 * Hoogstens drie.
 */
export function resolveOffers(raw: unknown, refs: Refs): Offer[] {
  if (!Array.isArray(raw)) return [];
  const idOf = (alias: unknown, kind: RefKind) => {
    const hit = refs.get(String(alias));
    return hit?.kind === kind ? hit.id : undefined;
  };
  const linesOf = (value: unknown) => (Array.isArray(value) ? value.map((l) => ({ materialId: idOf(l?.material, 'material'), g: Number(l?.g) })) : value);
  const out: Offer[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    let candidate: unknown = null;
    switch (item?.kind) {
      case 'new_idea':
        candidate = { kind: 'new_idea', name: item.name, notes: item.notes };
        break;
      case 'make_batch':
        candidate = { kind: 'make_batch', formulaId: idOf(item.formula, 'formula') };
        break;
      case 'add_to_batch':
        candidate = { kind: 'add_to_batch', batchId: idOf(item.batch, 'batch'), lines: linesOf(item.lines) };
        break;
      case 'split_batch':
        candidate = {
          kind: 'split_batch',
          batchId: idOf(item.batch, 'batch'),
          variants: Array.isArray(item.variants) ? item.variants.map((v) => ({ g: Number(v?.g), label: v?.label, add: linesOf(v?.add) })) : [],
        };
        break;
      case 'make_dilution':
        candidate = { kind: 'make_dilution', materialId: idOf(item.material, 'material'), pct: Number(item.pct), g: Number(item.g) };
        break;
      case 'open': {
        const target = String(item.page);
        const ref = refs.get(target);
        const path = ref ? `${OPEN_KIND[ref.kind]}${ref.id}` : PAGES.find((page) => page === target);
        candidate = { kind: 'open', path };
        break;
      }
    }
    const parsed = OfferSchema.safeParse(candidate);
    if (parsed.success) out.push(parsed.data);
    if (out.length === 3) break;
  }
  return out;
}

const HASH = '#lumen=';

/** Waar een voorstel opengaat: de pagina, met het voorstel zelf in het anker. `new_idea` opent waar je bent. */
export function offerHref(offer: Exclude<Offer, { kind: 'new_idea' }>): string {
  switch (offer.kind) {
    case 'open':
      return offer.path;
    case 'make_batch':
      return `/app/atelier/${offer.formulaId}?tab=lab#make-batch`;
    case 'make_dilution':
      return `/app/materials/edit/${offer.materialId}${HASH}${encodeURIComponent(JSON.stringify(offer))}`;
    default:
      return `/app/batches/${offer.batchId}${HASH}${encodeURIComponent(JSON.stringify(offer))}`;
  }
}

/** Leest een voorstel terug uit het anker van de pagina. Alles wat niet klopt is null. */
export function offerFromHash(hash: string): Offer | null {
  if (!hash.startsWith(HASH)) return null;
  try {
    const parsed = OfferSchema.safeParse(JSON.parse(decodeURIComponent(hash.slice(HASH.length))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
