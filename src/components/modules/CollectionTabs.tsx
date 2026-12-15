import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n';
import RouteTabs from '@/components/ui/RouteTabs';

/** Collectie en Mixlab als tabbladen van één menu-item. Mixlab blijft bereikbaar, ook als hij uit staat. */
export default async function CollectionTabs({ header, children }: { header?: ReactNode; children: ReactNode }) {
  const { t } = await getT();
  return (
    <RouteTabs
      header={header}
      items={[
        { href: '/app/collection', label: t('dCollection') },
        { href: '/app/mixlab', label: t('dMixlab') },
      ]}
    >
      {children}
    </RouteTabs>
  );
}
