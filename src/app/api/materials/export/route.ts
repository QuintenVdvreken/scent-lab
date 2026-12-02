import { NextResponse } from 'next/server';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
const q = (v: unknown) => { const s = v == null ? '' : String(v); return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export async function GET() {
  const s = await createClient(); const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });
  const rows = ((await s.from('materials').select(MATERIAL_COLS).is('parent_id', null).order('name')).data ?? []) as unknown as MaterialRow[];
  const cats = [...new Set(rows.flatMap((r) => Object.keys(r.ifra ?? {})))].sort();
  const head = ['name', 'cas', 'inci', 'supplier', 'price', 'pack_g', 'density', 'family', 'note_position', 'strength', 'tenacity_hours', 'odor_desc', 'dilution_pct', 'is_solvent', ...cats.map((c) => `ifra_${c}`), 'allergens'];
  const lines = rows.map((r) => [r.name, r.cas, r.inci, r.supplier_name, r.price, r.pack_g, r.density, r.family, r.note_position, r.strength, r.tenacity_hours, r.odor_desc, r.dilution_pct, r.is_solvent ? 'ja' : '', ...cats.map((c) => r.ifra?.[c] ?? ''), (r.allergens ?? []).map((a) => `${a.name}|${a.cas}|${a.pct}`).join(';')].map(q).join(','));
  return new NextResponse([head.join(','), ...lines].join('\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="grondstoffen.csv"' } });
}
