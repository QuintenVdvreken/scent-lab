'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { dilutionName, planDilution, takePlan } from '@/lib/stock/dilution';

async function me() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  return { s, user };
}
type Db = Awaited<ReturnType<typeof createClient>>;

/** Neem grammen af van de loten van een grondstof. Null = voorraad niet bijgehouden. */
async function take(s: Db, materialId: string, grams: number): Promise<number | null> {
  const { data: lots } = await s
    .from('material_lots')
    .select('id,qty_g')
    .eq('material_id', materialId)
    .order('expires_on', { ascending: true, nullsFirst: false });
  if (!lots?.length) return null;
  const plan = takePlan(lots as { id: string; qty_g: number }[], grams);
  for (const update of plan.updates) await s.from('material_lots').update({ qty_g: update.qty_g }).eq('id', update.id);
  return plan.short;
}

const Prepare = z.object({
  materialId: z.string().uuid(),
  pct: z.number().gt(0).lt(100),
  totalG: z.number().gt(0).max(100000),
  solventId: z.string().uuid().nullable(),
  solventName: z.string().trim().min(1).max(60),
});

export type PrepareResult =
  | { ok: false }
  | {
      ok: true;
      id: string;
      name: string;
      created: boolean;
      /** Tekort aan pure grondstof of oplosmiddel, als die voorraad bijgehouden wordt. */
      shortPure: number;
      shortSolvent: number;
    };

/**
 * Maak een verdunning aan of bij: zoek of maak de verdunde grondstof, zet het gemaakte
 * flesje op voorraad en haal pure grondstof en oplosmiddel van je voorraad af.
 */
export async function prepareDilution(input: z.input<typeof Prepare>): Promise<PrepareResult> {
  const { s } = await me();
  const p = Prepare.safeParse(input);
  if (!p.success) return { ok: false };
  const { materialId, pct, totalG, solventId, solventName } = p.data;
  /* The schema already keeps pct strictly between 0 and 100 and totalG above 0, so there is always a plan. */
  const plan = planDilution(totalG, pct)!;

  const { data: root } = await s.from('materials').select('id,name,parent_id,is_solvent,supplier_name').eq('id', materialId).single();
  if (!root || root.parent_id || root.is_solvent) return { ok: false };

  let solventLabel = solventName;
  if (solventId) {
    const { data: solvent } = await s.from('materials').select('id,name,is_solvent').eq('id', solventId).single();
    if (!solvent) return { ok: false };
    solventLabel = String(solvent.name);
  }

  const { data: kids } = await s.from('materials').select('id,name,dilution_pct,solvent').eq('parent_id', materialId);
  const same = (kids ?? []).find(
    (kid) => Math.abs(Number(kid.dilution_pct) - pct) < 0.001 && String(kid.solvent ?? '').toLowerCase() === solventLabel.toLowerCase(),
  );
  let id = same?.id as string | undefined;
  let name = (same?.name as string | undefined) ?? dilutionName(String(root.name), pct, solventLabel);
  const created = !id;
  if (!id) {
    const { data: inserted, error } = await s
      .from('materials')
      .insert({ name, parent_id: materialId, dilution_pct: pct, solvent: solventLabel, supplier_name: root.supplier_name })
      .select('id,name')
      .single();
    if (error || !inserted) return { ok: false };
    id = inserted.id as string;
    name = inserted.name as string;
  }

  const today = new Date().toISOString().slice(0, 10);
  const { error: lotError } = await s.from('material_lots').insert({
    material_id: id,
    qty_g: Math.round(totalG * 1000) / 1000,
    lot_code: `VD-${today.slice(2).replaceAll('-', '')}`,
    received_on: today,
    opened_on: today,
  });
  if (lotError) return { ok: false };

  const shortPure = await take(s, materialId, plan.pureG);
  const shortSolvent = solventId ? await take(s, solventId, plan.solventG) : null;

  revalidatePath('/app/materials', 'layout');
  revalidatePath('/app/stock');
  return { ok: true, id, name, created, shortPure: shortPure ?? 0, shortSolvent: shortSolvent ?? 0 };
}

/* ---------- Indrukken per verdunning en tijd ---------- */

const Impression = z.object({
  materialId: z.string().uuid(),
  dilutionPct: z.number().gt(0).max(100),
  minutes: z.number().int().min(0).max(100000),
  intensity: z.number().int().min(1).max(5).nullable(),
  words: z.string().trim().max(600),
});

export async function saveImpression(input: z.input<typeof Impression>): Promise<{ ok: boolean; id?: string }> {
  const { s } = await me();
  const p = Impression.safeParse(input);
  if (!p.success || (!p.data.words && p.data.intensity == null)) return { ok: false };
  const { data, error } = await s
    .from('material_impressions')
    .insert({ material_id: p.data.materialId, dilution_pct: p.data.dilutionPct, minutes: p.data.minutes, intensity: p.data.intensity, words: p.data.words })
    .select('id')
    .single();
  revalidatePath('/app/materials', 'layout');
  return { ok: !error, id: data?.id as string | undefined };
}

export async function deleteImpression(id: string): Promise<{ ok: boolean }> {
  const { s } = await me();
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { error } = await s.from('material_impressions').delete().eq('id', id);
  revalidatePath('/app/materials', 'layout');
  return { ok: !error };
}
