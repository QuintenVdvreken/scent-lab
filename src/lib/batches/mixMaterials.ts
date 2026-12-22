import type { MaterialLookup } from '@/lib/batches/preflight';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import type { Tier } from '@/lib/types/materials';

/** Een grondstof zoals de panelen "Toevoegen" en "Splitsen" ze nodig hebben: om te kiezen en om na te kijken. */
export interface MixMaterial {
  id: string;
  name: string;
  dilutionPct: number;
  isSolvent: boolean;
  /** Voorraad in gram; null = niet bijgehouden. */
  stock: number | null;
  inci: string | null;
  cas: string | null;
  odor: string | null;
  family: string | null;
  position: Tier | null;
  eff: EffectiveIfra | null;
  composition: { cas: string; pct: number; name?: string }[] | null;
}

export function lookupIn(materials: MixMaterial[]): MaterialLookup {
  const byId = new Map(materials.map((m) => [m.id, m]));
  return {
    line: (materialId, grams) => {
      const m = byId.get(materialId);
      return { materialId, name: m?.name ?? '', grams, dilutionPct: m?.dilutionPct ?? 100, isSolvent: m?.isSolvent ?? false, stock: m?.stock ?? null, eff: m?.eff ?? null, composition: m?.composition ?? null };
    },
    carrier: (id) => {
      const m = id ? byId.get(id) : undefined;
      return m ? { materialId: m.id, name: m.name, stock: m.stock, inci: m.inci } : null;
    },
  };
}
