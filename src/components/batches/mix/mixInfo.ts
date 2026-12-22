import type { ConcPreset } from '@/lib/prefs';
import type { BatchPurpose } from '@/lib/batches/preflight';
import type { ProductKind } from '@/lib/formulas/product';

/** Wat de batchpagina over het glas weet, voor de panelen "Toevoegen" en "Splitsen". */
export interface MixInfo {
  batchId: string;
  number: string;
  status: string;
  /** Aantal regels: zo merkt de server dat een ander tabblad iets veranderde. */
  items: number;
  glass: { oil: number; carrier: number; total: number; lines: { material_id: string; name: string; grams: number; carrier: boolean }[] };
  /** Wat er over is na de varianten. */
  left: number;
  product: { kind: ProductKind; carrierId: string } | null;
  category: string;
  purpose: BatchPurpose;
  specConfirmed: string[];
  presets: readonly ConcPreset[];
  /** De sterkte waar je mee begint als je alcohol toevoegt. */
  defaultPct: number;
  /** De versie in The Lab, om er een nieuwe van te maken. */
  labHref: string | null;
  /** Kleinste stap van je weegschaal in gram. */
  step: number;
  canAdd: boolean;
  canSplit: boolean;
}

export type MixOpen = { panel: 'add'; focus: 'material' | 'alcohol'; lines?: { materialId: string; g: string }[]; why?: string } | { panel: 'split'; last?: boolean } | { panel: 'bottle' };
const EVENT = 'scentlab:mix';

/** Opent een van de panelen, vanuit het Nu-paneel of het Meer-menu. */
export const openMix = (detail: MixOpen) => window.dispatchEvent(new CustomEvent<MixOpen>(EVENT, { detail }));
export function onMix(run: (detail: MixOpen) => void) {
  const listen = (event: Event) => run((event as CustomEvent<MixOpen>).detail);
  window.addEventListener(EVENT, listen);
  return () => window.removeEventListener(EVENT, listen);
}
