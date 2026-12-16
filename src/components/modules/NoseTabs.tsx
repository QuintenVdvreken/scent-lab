import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n';
import RouteTabs from '@/components/ui/RouteTabs';

/** De Neus-hub: één menu-item, met tabbladen naar dagboek, training en blindtest. Elke pagina houdt zijn eigen route. */

export default async function NoseTabs({ header, children }: { header?: ReactNode; children: ReactNode }) {
  const { t } = await getT();
  return (
    <RouteTabs
      header={header}
      items={[
        { href: '/app/nose', label: t('dNoseOverview') },
        { href: '/app/journal', label: t('dJournal') },
        { href: '/app/training', label: t('dTraining') },
        { href: '/app/blind', label: t('dBlind') },
      ]}
    >
      {children}
    </RouteTabs>
  );
}
