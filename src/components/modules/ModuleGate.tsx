import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n';
import { loadModules } from '@/lib/modules-server';
import type { Modules } from '@/lib/modules';
import TurnOnModule from '@/components/modules/TurnOnModule';
import { Empty, PageHeader } from '@/components/ui';

const NAME: Record<keyof Modules, { nl: string; en: string }> = {
  nose: { nl: 'Je neus', en: 'Your nose' },
  collection: { nl: 'Collectie', en: 'Collection' },
  mixlab: { nl: 'Mixlab', en: 'Mixlab' },
};

const ABOUT: Record<keyof Modules, { nl: string; en: string }> = {
  nose: {
    nl: 'Train je neus: hou een geurdagboek bij, leer je grondstoffen blind herkennen en vergelijk je proeven zonder te weten welke welke is.',
    en: 'Train your nose: keep a scent journal, learn to recognise your materials blind and compare your trials without knowing which is which.',
  },
  collection: {
    nl: 'De plek voor de parfums die je zelf bezit: hou bij wat er op je plank staat en wat je ervan vindt.',
    en: 'A place for the perfumes you own: keep track of what is on your shelf and what you think of it.',
  },
  mixlab: { nl: 'Zoek uit welke parfums uit je collectie samen mooi zijn.', en: 'Find out which perfumes from your collection work well together.' },
};

/** Een pagina van een module die uit staat: zeg wat het is en zet het met één knop aan. */
export default async function ModuleGate({ module, children }: { module: keyof Modules; children: ReactNode }) {
  const modules = await loadModules();
  if (modules[module]) return <>{children}</>;
  const { l } = await getT();
  const nl = l === 'nl';
  const name = NAME[module][nl ? 'nl' : 'en'];
  return (
    <>
      <PageHeader title={name} />
      <Empty className="max-w-xl">
        <h2 className="m-0 text-md font-semibold text-ink">{nl ? `${name} staat nog uit` : `${name} is still off`}</h2>
        <p className="m-0 mt-1 text-sm">{ABOUT[module][nl ? 'nl' : 'en']}</p>
        <TurnOnModule module={module} label={nl ? 'Aanzetten' : 'Turn on'} errorText={nl ? 'Aanzetten lukte niet. Probeer opnieuw.' : 'Couldn’t turn it on. Try again.'} />
        <p className="m-0 mt-3 text-xs">{nl ? 'Uitzetten kan altijd bij Instellingen, onder Modules.' : 'You can turn it off again in Settings, under Modules.'}</p>
      </Empty>
    </>
  );
}
