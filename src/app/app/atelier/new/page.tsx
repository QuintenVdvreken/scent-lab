import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import NewFormulaForm from '@/components/NewFormulaForm';
import { PageHeader } from '@/components/ui';

export default async function NewIdeaPage() {
  const { t, l } = await getT();
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('ai_enabled').single();

  return (
    <>
      <PageHeader
        title={t('newIdeaTitle')}
        sub={t('newIdeaSub')}
        children={
          <p className="text-[13px] text-muted">
            <Link href="/app/atelier">{t('atTitle')}</Link>
          </p>
        }
      />
      <div className="max-w-[620px]">
        <NewFormulaForm L={dict[l]} locale={l} aiEnabled={profile?.ai_enabled ?? true} />
      </div>
    </>
  );
}
