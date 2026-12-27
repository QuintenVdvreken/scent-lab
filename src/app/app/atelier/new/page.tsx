import { titled } from '@/lib/site/meta';
import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import NewFormulaForm from '@/components/NewFormulaForm';
import { PageHeader } from '@/components/ui';

export const generateMetadata = titled('ideaNew');

export default async function NewIdeaPage() {
  const { t, l } = await getT();

  return (
    <>
      <PageHeader
        title={t('newIdeaTitle')}
        sub={t('newIdeaSub')}
        children={
          <p className="text-sm text-muted">
            <Link href="/app/atelier">{t('atTitle')}</Link>
          </p>
        }
      />
      <div className="max-w-[520px]">
        <NewFormulaForm L={dict[l]} nl={l === 'nl'} />
      </div>
    </>
  );
}
