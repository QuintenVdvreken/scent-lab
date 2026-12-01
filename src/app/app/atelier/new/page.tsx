import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { scentChoices } from '@/lib/scentFamilies';
import NewFormulaForm from '@/components/NewFormulaForm';
import { PageHeader } from '@/components/ui';

export default async function NewIdeaPage() {
  const { t, l } = await getT();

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
        <NewFormulaForm L={dict[l]} scents={scentChoices(l)} />
      </div>
    </>
  );
}
