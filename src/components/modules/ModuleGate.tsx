import type { ReactNode } from 'react';
import { getT } from '@/lib/i18n';
import { loadModules } from '@/lib/modules-server';
import type { Modules } from '@/lib/modules';
import { ButtonLink, Empty, PageHeader } from '@/components/ui';

const NAME: Record<keyof Modules, { nl: string; en: string }> = {
  nose: { nl: 'Je neus', en: 'Your nose' },
  collection: { nl: 'Collectie', en: 'Collection' },
  mixlab: { nl: 'Mixlab', en: 'Blend lab' },
};

/** Een pagina van een module die uit staat: zeg waar je hem aanzet, in plaats van een lege pagina. */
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
        <p className="m-0 text-[14px] text-ink">
          {nl ? `${name} staat uit.` : `${name} is turned off.`}
        </p>
        <p className="m-0 mt-1 text-[13px]">
          {module === 'mixlab'
            ? nl
              ? 'Mixlab hoort bij Collectie. Je zet hem aan bij Instellingen, onder Modules.'
              : 'Blend lab belongs to Collection. Turn it on in Settings, under Modules.'
            : nl
              ? 'Je zet het aan bij Instellingen, onder Modules. Wat je er al in bewaarde, staat er nog.'
              : 'Turn it on in Settings, under Modules. Anything you saved there is still there.'}
        </p>
        <ButtonLink href="/app/settings#modules" variant="primary" className="mt-4">
          {nl ? 'Naar Modules' : 'Go to Modules'}
        </ButtonLink>
      </Empty>
    </>
  );
}
