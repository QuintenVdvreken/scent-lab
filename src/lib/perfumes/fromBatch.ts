import type { createClient } from '@/lib/db/server';
import { buildBatchLabelSummary, type BatchLabelPayload } from '@/lib/batches/label';
import { COLORS, type PerfumeRow } from '@/lib/types';

type Db = Awaited<ReturnType<typeof createClient>>;

/** Een parfum-voorstel op basis van een batch: naam, huis, piramide, projectie en houdbaarheid. */
export async function perfumeDraftFromBatch(supabase: Db, batchId: string, ownHouse: string): Promise<PerfumeRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) return null;
  const [{ data: batch }, { data: itemRows }, { data: profile }] = await Promise.all([
    supabase
      .from('batches')
      .select('id,number,product_name,snapshot,label')
      .eq('id', batchId)
      .single(),
    supabase
      .from('batch_items')
      .select('planned_g,actual_g,materials(name,inci,dilution_pct,is_solvent,note_position,strength,tenacity_hours)')
      .eq('batch_id', batchId),
    supabase.from('profiles').select('display_name').single(),
  ]);

  if (batch) {
    const label = (batch.label ?? null) as BatchLabelPayload | null;
    const snapshot = (batch.snapshot ?? {}) as { formula_name?: string };
    const rows = (itemRows ?? []) as unknown as {
      planned_g: number;
      actual_g: number | null;
      materials: {
        name: string;
        inci: string | null;
        dilution_pct: number;
        is_solvent: boolean;
        note_position: 'top' | 'heart' | 'base' | null;
        strength: number | null;
        tenacity_hours: number | null;
      };
    }[];

    const computed = buildBatchLabelSummary(
      rows.map((it) => ({
        name: it.materials.name,
        inci: it.materials.inci,
        dilutionPct: Number(it.materials.dilution_pct ?? 100),
        isSolvent: Boolean(it.materials.is_solvent),
        grams: Number(it.actual_g ?? it.planned_g ?? 0),
        composition: null,
        notePosition: it.materials.note_position,
        strength: it.materials.strength == null ? null : Number(it.materials.strength),
        tenacityHours: it.materials.tenacity_hours == null ? null : Number(it.materials.tenacity_hours),
      })),
      [],
    );

    const pyramid = label?.pyramid ?? computed.pyramid;
    const projection = label?.projection ?? computed.projection;
    const longevityHours = label?.longevity_hours ?? computed.longevityHours;
    const longevityScore =
      longevityHours == null ? 3 : Math.min(5, Math.max(1, Math.round(longevityHours / 3)));

    return {
      id: '',
      name: String(batch.product_name ?? snapshot.formula_name ?? batch.number),
      house: profile?.display_name?.trim() || ownHouse,
      is_tester: false,
      color: COLORS[0],
      profile: [2, 2, 2, 2, 2, 2],
      projection: projection != null ? Math.min(5, Math.max(1, Math.round(projection))) : 3,
      longevity: longevityScore,
      pyramid: {
        top: (pyramid.top ?? []).slice(0, 6),
        heart: (pyramid.heart ?? []).slice(0, 6),
        base: (pyramid.base ?? []).slice(0, 6),
      },
      pyramid_src: 'user',
      note_check: false,
    };
  }

  return null;
}
