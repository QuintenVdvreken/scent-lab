import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { buildBatchLabelSummary, type BatchLabelPayload } from '@/lib/batches/label';
import { COLORS, PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import PerfumeForm from '@/components/PerfumeForm';
import { PageHeader } from '@/components/ui';

export default async function EditPerfume({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fromBatch?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { t, l } = await getT();
  const supabase = await createClient();

  let initial: PerfumeRow | null = null;
  if (id !== 'new') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from('perfumes').select(PERFUME_COLS).eq('id', id).single();
    if (!data) notFound();
    initial = data as unknown as PerfumeRow;
  } else if (sp.fromBatch && /^[0-9a-f-]{36}$/i.test(sp.fromBatch)) {
    const [{ data: batch }, { data: itemRows }, { data: profile }] = await Promise.all([
      supabase
        .from('batches')
        .select('id,number,product_name,snapshot,label')
        .eq('id', sp.fromBatch)
        .single(),
      supabase
        .from('batch_items')
        .select('planned_g,actual_g,materials(name,inci,dilution_pct,is_solvent,note_position,strength,tenacity_hours)')
        .eq('batch_id', sp.fromBatch),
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

      initial = {
        id: '',
        name: String(batch.product_name ?? snapshot.formula_name ?? batch.number),
        house: profile?.display_name?.trim() || t('ownStudioHouse'),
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
  }

  const { count } = await supabase.from('perfumes').select('id', { count: 'exact', head: true });
  const isEditingExisting = id !== 'new';

  return (
    <>
      <PageHeader title={isEditingExisting ? t('editPerfume') : t('newPerfume')} />
      <PerfumeForm
        L={dict[l]}
        axes={AXES_NAMES[l]}
        initial={initial}
        defaultColor={COLORS[(count ?? 0) % COLORS.length]}
      />
    </>
  );
}
