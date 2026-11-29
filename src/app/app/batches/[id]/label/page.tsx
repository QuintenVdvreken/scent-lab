import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
import PrintButton from '@/components/PrintButton';
import { stageIndex } from '@/lib/batchcalc';
export default async function LabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: b } = await (await createClient()).from('batches').select('number,product_name,status,bottle_ml,bottles,released_at,ifra_category,label,public_token').eq('id', id).single();
  if (!b || stageIndex(String(b.status)) < 2 || !b.label) notFound();
  const host = (await headers()).get('host'); const url = `https://${host}/b/${b.public_token}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 1, width: 150 });
  const lab = (b.label ?? {}) as { ingredients?: string[]; allergens?: string[] };
  return (
    <>
      <div className="head noprint"><h1>{t('labelFor').replace('{number}', b.number)}</h1><PrintButton label={t('labelPrint')} /></div>
      <div className="label">
        <div className="label-main"><h2>{b.product_name}</h2><p className="mono">{b.number}</p>
          <p>{b.bottle_ml} ml · {t('labeledOn')} {b.released_at ? new Date(b.released_at).toLocaleDateString(l === 'nl' ? 'nl-BE' : 'en-GB') : ''}</p>
          <p className="ingr"><strong>{t('ingredients')}:</strong> {lab.ingredients?.join(', ')}</p></div>
        <div className="label-qr" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>
      <p className="help noprint"><a href={url}>{t('labelPublic')}</a></p>
    </>
  );
}
