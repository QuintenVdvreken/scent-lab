import { titled } from '@/lib/site/meta';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { stageIndex } from '@/lib/batches/calc';
import { defaultBottleSplitFromGrams } from '@/lib/batches/label';
import { asSnapshot, concText, hasFullSnapshot, labelFromSnapshot } from '@/lib/batches/snapshot';
import { reconstructSnapshot } from '@/lib/batches/snapshotServer';
import BottleLabelStudio from '@/components/batches/BottleLabelStudio';

export const generateMetadata = titled('labelOpen');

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

  /* Het etiket leest alleen de snapshot van de batch, nooit je huidige grondstoffen. Een oudere batch: één keer reconstrueren. */
  let snap = asSnapshot(batch.snapshot);
  if (!hasFullSnapshot(snap)) snap = (await reconstructSnapshot(supabase, id)) ?? snap;
  const labelData = labelFromSnapshot(snap);
  /* Zonder flesmaat: een schatting uit de geplande gram (of het doelgewicht). Zo is er altijd een maat. */
  const planned = (snap.items ?? []).reduce((sum, item) => sum + Number(item.planned_g ?? 0), 0);
  const bottleMl = batch.bottle_ml == null ? defaultBottleSplitFromGrams(planned || Number(batch.target_g ?? 10)).bottle_ml : Number(batch.bottle_ml);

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

  const concentratePct = labelData.concentrate_pct ?? null;
  const concLabel = concText(snap.public, l === 'nl');

  return (
    <>
      <BottleLabelStudio
        batchId={batch.id}
        number={batch.number}
        productName={batch.product_name ?? snap.formula_name ?? batch.number}
        version={labelData.version ?? snap.version ?? null}
        bottleMl={bottleMl}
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
