import { titled } from '@/lib/site/meta';
import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import ModuleGate from '@/components/modules/ModuleGate';
import NoseTabs from '@/components/modules/NoseTabs';
import { ICONS } from '@/components/ui/Tile';
import { PageHeader } from '@/components/ui';

/** De Neus-hub: dagboek, neustraining en blindtest onder één menu-item. De drie pagina's houden hun eigen route. */
export const generateMetadata = titled('dNose');

export default async function NosePage() {
  const { t } = await getT();
  const supabase = await createClient();
  const head = { count: 'exact' as const, head: true };
  const [journal, training, blind] = await Promise.all([
    supabase.from('scent_journal').select('id', head),
    supabase.from('nose_training').select('id', head),
    supabase.from('blind_tests').select('id', head),
  ]);
  const parts = [
    { href: '/app/journal', icon: 'book', title: t('dJournal'), help: t('dJournalHelp'), count: journal.count },
    { href: '/app/training', icon: 'target', title: t('dTraining'), help: t('dTrainingHelp'), count: training.count },
    { href: '/app/blind', icon: 'blind', title: t('dBlind'), help: t('dBlindHelp'), count: blind.count },
  ];

  return (
    <ModuleGate module="nose">
      <NoseTabs header={<PageHeader title={t('dNose')} sub={t('dNoseSub')} />}>
        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {parts.map((part) => (
            <li key={part.href}>
              <Link
                href={part.href}
                className="card flex h-full flex-col gap-2 rounded-card p-5 text-ink no-underline hover:no-underline"
              >
                <span className="grid size-9 place-items-center rounded-full bg-tint text-accent-ink" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="size-[18px] fill-none stroke-current stroke-[1.75] [stroke-linecap:round] [stroke-linejoin:round]">
                    <path d={ICONS[part.icon]} />
                  </svg>
                </span>
                <span className="text-md font-semibold tracking-tight">{part.title}</span>
                <span className="text-sm text-muted">{part.help}</span>
                {part.count != null && (
                  <span className="mt-auto pt-1 text-xs text-muted tabular-nums">{t('dSaved').replace('{n}', String(part.count))}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </NoseTabs>
    </ModuleGate>
  );
}
