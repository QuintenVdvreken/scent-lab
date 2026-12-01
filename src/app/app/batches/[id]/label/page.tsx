import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
import PrintButton from '@/components/PrintButton';
import { stageIndex } from '@/lib/batchcalc';
import { PageHeader } from '@/components/ui';

export default async function LabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: batch } = await (await createClient())
    .from('batches')
    .select('number,product_name,status,bottle_ml,bottles,released_at,ifra_category,label,public_token')
    .eq('id', id)
    .single();
  if (!batch || stageIndex(String(batch.status)) < 2 || !batch.label) notFound();

  const host = (await headers()).get('host');
  const url = `https://${host}/b/${batch.public_token}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 1, width: 150 });
  const label = (batch.label ?? {}) as { ingredients?: string[]; allergens?: string[] };
  const locale = l === 'nl' ? 'nl-BE' : 'en-GB';

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t('labelFor').replace('{number}', batch.number)} actions={<PrintButton label={t('labelPrint')} />} />
      </div>

      <div className="flex max-w-[520px] items-start justify-between gap-5 rounded-card border border-line bg-white p-5 text-[#111] print:border-black print:shadow-none">
        <div className="min-w-0">
          <h2 className="text-[1.3rem] text-[#111]">{batch.product_name}</h2>
          <p className="font-mono text-[13px] break-all">{batch.number}</p>
          <p>
            {batch.bottle_ml} ml · {t('labeledOn')}{' '}
            {batch.released_at ? new Date(batch.released_at).toLocaleDateString(locale) : ''}
          </p>
          <p className="my-1 text-[12px] leading-snug">
            <strong>{t('ingredients')}:</strong> {label.ingredients?.join(', ')}
          </p>
        </div>
        <div className="w-[130px] shrink-0 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>

      <p className="mt-2 text-[12px] text-muted print:hidden">
        <a href={url}>{t('labelPublic')}</a>
      </p>
    </>
  );
}
