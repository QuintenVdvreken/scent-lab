import { notFound } from 'next/navigation';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
import { SiteHeader } from '@/components/SiteHeader';

// Publieke batchpagina voor de QR-code op het etiket. Toont nooit de formule.
interface Row {
  number: string;
  product_name: string | null;
  volume_ml: number | null;
  bottles: number | null;
  released_at: string | null;
  ifra_category: string;
  label: { ingredients?: string[]; allergens?: string[] } | null;
}

const COLS = 'number,product_name,volume_ml:bottle_ml,bottles,released_at,ifra_category,label';

export default async function PublicBatch({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();

  let batch: Row | null = null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  /* Het etiket bestaat al vanaf het bottelen; de oude RPC gaf enkel vrijgegeven batches terug. */
  if (url && key) {
    const { data } = await createAdmin(url, key, { auth: { persistSession: false } }).from('batches').select(COLS).eq('public_token', token).maybeSingle();
    batch = (data as Row | null) ?? null;
  } else {
    const { data } = await (await createClient()).rpc('public_batch', { p_token: token });
    batch = (data as Row[] | null)?.[0] ?? null;
  }
  if (!batch || !batch.label) notFound();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-[1040px] px-6">
        <div className="my-8 max-w-[560px] rounded-[22px] border border-line bg-solid p-6 shadow-lift">
          <p className="m-0 text-muted">{t('batchPage')}</p>
          <h1 className="text-[1.8rem]">{batch.product_name ?? batch.number}</h1>
          <p className="font-mono text-[13px] text-accent-ink">{batch.number}</p>
          <p>
            {t('volume')}: {batch.volume_ml ?? '-'} ml
            {batch.bottles ? `, ${batch.bottles} ${t('bottles')}` : ''}
            <br />
            {t('labeledOn')}: {batch.released_at ? new Date(batch.released_at).toLocaleDateString(l === 'nl' ? 'nl-BE' : 'en-GB') : '-'}
            <br />
            {t('ifraCat')}: {batch.ifra_category}
          </p>
          <h3>{t('ingredients')}</h3>
          <p className="text-muted">{batch.label.ingredients?.join(', ')}</p>
          {Boolean(batch.label.allergens?.length) && (
            <>
              <h3>{t('allergens')}</h3>
              <p className="text-muted">{batch.label.allergens?.join(', ')}</p>
            </>
          )}
        </div>
      </main>
    </>
  );
}
