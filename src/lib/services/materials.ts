import { BaseService } from './base';
import type { ActionResult } from './result';
import type { MaterialRow, MaterialInsert } from '@/lib/types/materials';
import { MATERIAL_COLS } from '@/lib/types/materials';
import { z } from 'zod';

const MaterialSchema = z.object({
  name: z.string().trim().min(1).max(160),
  inci: z.string().trim().max(160).optional().nullable(),
  cas: z.string().trim().max(100).optional().nullable(),
  supplier_name: z.string().trim().max(160).optional().nullable(),
  parent_id: z.string().uuid().optional().nullable(),
  dilution_pct: z.coerce.number().min(1).max(100).default(100),
  solvent: z.string().trim().max(100).optional().nullable(),
  is_solvent: z.boolean().default(false),
  price: z.coerce.number().min(0).optional().nullable(),
  pack_g: z.coerce.number().min(0).optional().nullable(),
  density: z.coerce.number().min(0.01).max(5).optional().nullable(),
  odor_desc: z.string().trim().optional().nullable(),
  family: z.string().trim().max(80).optional().nullable(),
  note_position: z.enum(['top', 'heart', 'base']).optional().nullable(),
  tenacity_hours: z.coerce.number().min(0).max(1000).optional().nullable(),
  strength: z.coerce.number().min(1).max(4).optional().nullable(),
  ifra: z.record(z.string(), z.number()).optional().nullable(),
  allergens: z.array(z.object({ cas: z.string(), name: z.string(), pct: z.number() })).optional().nullable(),
  low_stock_g: z.coerce.number().min(0).optional().nullable(),
});

export class MaterialService extends BaseService {
  async list(): Promise<ActionResult<MaterialRow[]>> {
    try {
      const { s } = await this.requireUser();
      const { data, error } = await s.from('materials').select(MATERIAL_COLS);
      if (error) return { ok: false, error: error.message };
      return { ok: true, data: data ?? [] };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async get(id: string): Promise<ActionResult<MaterialRow | null>> {
    try {
      const { s } = await this.requireUser();
      const { data, error } = await s.from('materials').select(MATERIAL_COLS).eq('id', id).single();
      if (error) return { ok: false, error: error.message };
      return { ok: true, data: data ?? null };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async save(row: Partial<MaterialInsert> & { id?: string }): Promise<ActionResult<MaterialRow>> {
    try {
      const { s } = await this.requireUser();
      const parsed = MaterialSchema.safeParse(row);
      if (!parsed.success) {
        const first = parsed.error.issues[0]; // zod always reports at least one issue
        return { ok: false, error: first.message, field: first.path.join('.') };
      }
      const { id } = row;
      const data = { ...parsed.data };
      if (id) {
        const { data: updated, error } = await s.from('materials').update(data).eq('id', id).select().single();
        if (error) return { ok: false, error: error.message };
        return { ok: true, data: updated };
      } else {
        const { data: inserted, error } = await s.from('materials').insert(data).select().single();
        if (error) return { ok: false, error: error.message };
        return { ok: true, data: inserted };
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async delete(id: string): Promise<ActionResult<{ inUse: boolean }>> {
    try {
      const { s } = await this.requireUser();
      const { error } = await s.from('materials').delete().eq('id', id);
      if (error) {
        if (error.code === '23503') return { ok: true, data: { inUse: true } };
        return { ok: false, error: error.message };
      }
      return { ok: true, data: { inUse: false } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async restore(row: MaterialRow): Promise<ActionResult<null>> {
    try {
      const { s } = await this.requireUser();
      const { error } = await s.from('materials').insert(row);
      if (error) return { ok: false, error: error.message };
      return { ok: true, data: null };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async makeDilution(id: string, pct: number): Promise<ActionResult<{ name: string }>> {
    try {
      const { s } = await this.requireUser();
      if (!(pct > 0 && pct < 100)) return { ok: false, error: 'Verdunning moet tussen 1% en 99% liggen' };
      const { data: m, error: gerr } = await s.from('materials').select(MATERIAL_COLS).eq('id', id).single();
      if (gerr || !m) return { ok: false, error: 'Grondstof niet gevonden' };
      if ((m as MaterialRow).parent_id) return { ok: false, error: 'Kan geen verdunning van een verdunning maken' };
      const solvent = (m as MaterialRow).solvent || 'ethanol';
      const name = `${(m as MaterialRow).name} ${pct}% in ${solvent}`.slice(0, 160);
      const saveResult = await this.save({
        name,
        parent_id: (m as MaterialRow).id,
        dilution_pct: pct,
        solvent,
        supplier_name: (m as MaterialRow).supplier_name,
      });
      if (!saveResult.ok) return { ok: false, error: saveResult.error };
      return { ok: true, data: { name: saveResult.data.name } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async importCsv(text: string): Promise<ActionResult<{ imported: number; skipped: number }>> {
    try {
      const { s } = await this.requireUser();
      const { parseCsv, materialFromRow } = await import('@/lib/materials');
      const rows = parseCsv(text.slice(0, 2_000_000)).slice(0, 2000);
      const okRows = rows.map(materialFromRow).filter((x): x is NonNullable<typeof x> => !!x);
      if (!rows.length || !okRows.length) return { ok: false, error: 'Geen geldige rijen gevonden' };
      for (let i = 0; i < okRows.length; i += 200) {
        const { error } = await s.from('materials').insert(okRows.slice(i, i + 200));
        if (error) return { ok: false, error: error.message };
      }
      return { ok: true, data: { imported: okRows.length, skipped: rows.length - okRows.length } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async loadStarterAllergens(): Promise<ActionResult<{ count: number }>> {
    try {
      const { s } = await this.requireUser();
      const { STARTER_ALLERGENS } = await import('@/lib/materials');
      await s.from('allergen_refs').upsert(
        STARTER_ALLERGENS.map(([inci, cas]) => ({ inci, cas })),
        { onConflict: 'user_id, cas' },
      );
      return { ok: true, data: { count: STARTER_ALLERGENS.length } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }

  async applyIfraStandards(rows: { cas: string; name?: string; amendment?: string; limits: Record<string, number> }[], overwrite: boolean): Promise<ActionResult<{ matched: number; none: number }>> {
    try {
      const { s } = await this.requireUser();
      const { normName } = await import('@/lib/ifra/table');
      const byCas = new Map(rows.map((r) => [r.cas.trim(), r]));
      const { data } = await s.from('materials').select('id, name, cas, ifra, ifra_amendment');
      let matched = 0;
      let none = 0;
      for (const m of data ?? []) {
        const cas = String(m.cas ?? '').trim();
        const ref = byCas.get(cas) ?? rows.find((r) => normName(r.name ?? '') === normName(String(m.name ?? '')));
        if (!ref || !Object.keys(ref.limits).length) {
          if (cas && !m.ifra && m.ifra_amendment !== 'none') {
            const { error } = await s.from('materials').update({ ifra_amendment: 'none' }).eq('id', m.id);
            if (!error) none++;
          }
          continue;
        }
        const existing = (m.ifra as Record<string, number> | null) ?? null;
        const limits = overwrite || !existing ? ref.limits : { ...ref.limits, ...existing };
        const { error } = await s.from('materials').update({
          ifra: limits,
          ifra_amendment: ref.amendment ?? (m.ifra_amendment as string | null) ?? null,
        }).eq('id', m.id);
        if (!error) matched++;
      }
      return { ok: true, data: { matched, none } };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'onbekende fout' };
    }
  }
}

export const materialService = new MaterialService();