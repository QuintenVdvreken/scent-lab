import type { MixInfo } from '@/components/batches/mix/mixInfo';
import { addText, readAdds, readBase } from '@/lib/batches/add';
import { LEFT_MIN, type Glass } from '@/lib/batches/mix';
import type { BatchSnapshot } from '@/lib/batches/snapshot';
import { DEFAULT_PCT } from '@/lib/formulas/product';
import type { ConcPreset } from '@/lib/prefs';

/** Wat de panelen "Toevoegen" en "Splitsen" over een batch moeten weten; voor de batchpagina en het overzicht van varianten. */
export function mixInfoOf(input: {
  batch: { id: string; number: string; status: string; ifra_category: string };
  items: number;
  glass: Glass;
  snap: BatchSnapshot;
  left: number;
  split: boolean;
  nameOf: (materialId: string) => string;
  presets: readonly ConcPreset[];
  formulaId: string | null;
  version: number | null;
  weighMode: string;
}): MixInfo {
  const { batch, glass, snap, left } = input;
  const carrier = glass.lines.find((line) => line.carrier);
  return {
    batchId: batch.id,
    number: batch.number,
    status: batch.status,
    items: input.items,
    glass: { ...glass, lines: glass.lines.map((line) => ({ material_id: line.material_id, name: input.nameOf(line.material_id), grams: line.grams, carrier: line.carrier })) },
    left,
    product: carrier ? { kind: snap.product?.kind ?? 'spray', carrierId: carrier.material_id } : null,
    category: String(batch.ifra_category),
    purpose: snap.purpose ?? 'me',
    specConfirmed: snap.preflight?.specConfirmed ?? [],
    presets: input.presets,
    defaultPct: input.presets.find((c) => /edp/i.test(c.label))?.pct ?? DEFAULT_PCT.spray,
    labHref: input.formulaId ? `/app/atelier/${input.formulaId}?tab=lab${input.version ? `&v=${input.version}` : ''}` : null,
    step: input.weighMode === 'g2' ? 0.01 : 0.001,
    canAdd: !input.split,
    canSplit: left >= LEFT_MIN,
  };
}

type LogRow = { material_id: string; planned_g: number; actual_g: number | null };

/** Wat je rook en veranderde voor de batch ging rijpen, van oud naar nieuw; bij een variant begint het met het verdelen. */
export function tuneLog(snap: BatchSnapshot, rows: ReadonlyMap<string, LogRow>, notes: { created_at: string; notes: string | null }[], nameOf: (materialId: string) => string, locale: 'nl' | 'en'): string[] {
  const adds = readAdds(snap);
  const base = readBase(snap);
  const known = new Set([...(base?.item_ids ?? []), ...adds.flatMap((add) => add.item_ids), ...(snap.items ?? []).flatMap((item) => (item.carrier && item.item_id ? [item.item_id] : []))]);
  const own = base ? [...rows.keys()].filter((id) => !known.has(id)) : [];
  const entries = [
    ...adds.map((add) => ({ at: add.at, text: addText(add, rows, nameOf, locale) })),
    ...notes.flatMap((note) => (note.notes ? [{ at: note.created_at, text: note.notes }] : [])),
  ];
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return [...(own.length ? [addText({ item_ids: own }, rows, nameOf, locale)] : []), ...entries.map((entry) => entry.text)];
}
