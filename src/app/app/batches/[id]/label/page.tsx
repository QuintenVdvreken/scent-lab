import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { createClient } from '@/lib/db/server';
import { stageIndex } from '@/lib/batches/calc';
import {
  buildBatchLabelSummary,
  concentrationClass,
  defaultBottleSplitFromGrams,
  type BatchLabelPayload,
} from '@/lib/batches/label';
import BottleLabelStudio from '@/components/batches/BottleLabelStudio';
import { PageHeader } from '@/components/ui';

export default async function LabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: batch } = await supabase
    .from('batches')
    .select('id,number,product_name,status,target_g,bottle_ml,bottles,released_at,ifra_category,label,public_token,snapshot,created_at')
    .eq('id', id)
    .single();
  if (!batch || stageIndex(String(batch.status), batch.label as { finished_at?: string | null } | null) < 2) notFound();

  const snapshot = (batch.snapshot ?? {}) as { formula_name?: string; version?: number; notes?: string | null };
  let labelData = (batch.label ?? null) as BatchLabelPayload | null;
  let bottleMl = batch.bottle_ml == null ? null : Number(batch.bottle_ml);

  // Fallback zodat etiketten direct werken, zelfs als een oudere batch nog geen opgeslagen label-object had.
  if (!labelData?.ingredients?.length || bottleMl == null || labelData.concentrate_pct == null) {
    const [{ data: bItems }, { data: refs }] = await Promise.all([
      supabase
        .from('batch_items')
        .select('planned_g,actual_g,materials(name,inci,dilution_pct,is_solvent,allergens,note_position,strength,tenacity_hours)')
        .eq('batch_id', id),
      supabase.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    ]);
    type JoinedItem = {
      planned_g: number;
      actual_g: number | null;
      materials: {
        name: string;
        inci: string | null;
        dilution_pct: number;
        is_solvent: boolean;
        allergens: { cas: string; pct: number }[] | null;
        note_position: 'top' | 'heart' | 'base' | null;
        strength: number | null;
        tenacity_hours: number | null;
      };
    };
    const typed = (bItems ?? []) as unknown as JoinedItem[];
    const summary = buildBatchLabelSummary(
      typed.map((it) => ({
        name: it.materials.name,
        inci: it.materials.inci,
        dilutionPct: Number(it.materials.dilution_pct ?? 100),
        isSolvent: Boolean(it.materials.is_solvent),
        grams: Number(it.actual_g ?? it.planned_g ?? 0),
        composition: it.materials.allergens ? it.materials.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null,
        notePosition: it.materials.note_position,
        strength: it.materials.strength == null ? null : Number(it.materials.strength),
        tenacityHours: it.materials.tenacity_hours == null ? null : Number(it.materials.tenacity_hours),
      })),
      withDefaultAllergenRefs(refs).map((r) => ({
        cas: String(r.cas),
        inci: String(r.inci),
        thresholdLeaveOn: Number(r.threshold_leave_on),
        thresholdRinseOff: Number(r.threshold_rinse_off),
      })),
      {
        version: snapshot.version,
        inspiration: snapshot.notes ?? null,
        created_on: String(batch.created_at ?? '').slice(0, 10) || undefined,
      },
    );
    labelData = { ...summary.payload, ...labelData };
    if (bottleMl == null) {
      const split = defaultBottleSplitFromGrams(summary.totalGrams || Number(batch.target_g ?? 10));
      bottleMl = split.bottle_ml;
    }
  }

  const hdrs = await headers();
  const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host') ?? 'localhost:3000';
  const proto = hdrs.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const publicPath = `/b/${batch.public_token}`;
  const qrTargetUrl = `${proto}://${host}${publicPath}`;

  const qr = QRCode.create(qrTargetUrl, { errorCorrectionLevel: 'M' });
  const qrSize = qr.modules.size;
  const parts: string[] = [];
  for (let row = 0; row < qrSize; row++) {
    for (let col = 0; col < qrSize; col++) {
      if (qr.modules.get(row, col)) {
        parts.push(`M${col},${row}h1v1h-1z`);
      }
    }
  }
  const qrPath = parts.join('');

  const concentratePct = labelData?.concentrate_pct ?? null;
  const concLabel = concentratePct != null && concentratePct > 0 ? concentrationClass(concentratePct) : null;

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t('labelFor').replace('{number}', batch.number)} />
      </div>

      <BottleLabelStudio
        batchId={batch.id}
        number={batch.number}
        productName={batch.product_name ?? snapshot.formula_name ?? batch.number}
        version={labelData?.version ?? snapshot.version ?? null}
        bottleMl={bottleMl ?? 10}
        bottles={batch.bottles == null ? null : Number(batch.bottles)}
        locale={l}
        concentratePct={concentratePct}
        concentrationLabel={concLabel}
        publicUrl={publicPath}
        qrSize={qrSize}
        qrPath={qrPath}
        L={dict[l]}
      />
    </>
  );
}
