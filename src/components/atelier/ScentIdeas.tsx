'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { ScentMenu } from '@/components/formulas/lab/ScentMenu';
import { TIER_OVER_CLS, TIER_SOFT_CLS, TIER_TEXT_CLS, tierNames, tierWhen } from '@/components/formulas/lab/tiers';
import { useScentDrag } from '@/components/formulas/lab/useScentDrag';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { Button, Notice, cx } from '@/components/ui';
import { TIERS, type ChosenScent } from '@/lib/formulas/scentChoice';
import { fill, lText } from '@/lib/i18n/wp/m';
import { photoSrc } from '@/lib/materials/photos';
import type { Tier } from '@/lib/types/materials';
import type { Locale } from '@/lib/utils/i18n/dict';
import { useInspirationContext } from './InspirationContext';
import { useScentChoice } from './ScentChoice';

/** De geuren van je idee, op foto. Kiezen gebeurt in "Kies geuren"; hier zie je wat je hebt en versleep je tussen lagen. */
export default function ScentIdeas({ L, locale }: { L: Record<string, string>; locale: Locale }) {
  const l = lText(locale === 'nl');
  const { chosen, locked, failed, actions } = useScentChoice()!;
  const setTree = useInspirationContext()?.setTree;
  const names = tierNames(L);
  const when = tierWhen(l);
  const root = useRef<HTMLDivElement>(null);
  useScentDrag(root, actions.move, { enabled: !locked });

  /* "Waarom deze geuren" en Lumen lezen dezelfde lijst. */
  useEffect(() => {
    setTree?.(chosen.flatMap((scent) => (scent.tier ? [{ id: scent.key, name: scent.name, position: scent.tier, family: scent.family ?? null }] : [])));
  }, [chosen, setTree]);

  const rest = chosen.filter((scent) => !scent.tier);

  const tile = (scent: ChosenScent) => {
    const face = (
      <>
        <ScentThumb photo={scent.photo} className={cx('aspect-[5/4] h-auto! w-full! rounded-card!', !scent.owned && 'opacity-60 grayscale-[40%]')} />
        <span className="mt-1 block w-full truncate text-xs font-medium text-ink">{scent.name}</span>
        {!scent.owned && <span className="block w-full truncate text-2xs text-muted">{l.lNotYoursShort}</span>}
      </>
    );
    return (
      <li key={scent.key} className="min-w-0">
        {locked ? (
          face
        ) : (
          <ScentMenu
            scent={scent}
            onMove={(tier) => actions.move(scent.key, tier)}
            onRemove={() => actions.remove(scent.key)}
            l={l}
            L={L}
            trigger={
              <button
                type="button"
                aria-label={fill(l.lMoveOr, { name: scent.name })}
                data-drag={scent.solvent ? undefined : scent.key}
                data-photo={scent.photo ? photoSrc(scent.photo) : undefined}
                className="press block w-full touch-manipulation text-left select-none"
              />
            }
          >
            {face}
          </ScentMenu>
        )}
      </li>
    );
  };

  const zone = (tier: Tier) => {
    const scents = chosen.filter((scent) => scent.tier === tier);
    return (
      <section key={tier} data-zone={tier} aria-label={names[tier]} className={cx('min-w-0 rounded-card p-3 transition-colors', TIER_SOFT_CLS[tier], TIER_OVER_CLS[tier])}>
        <div className="mb-2 flex min-h-8 items-center gap-2">
          <h3 className={cx('m-0 text-sm font-semibold', TIER_TEXT_CLS[tier])}>{names[tier]}</h3>
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{when[tier]}</span>
          {!locked && (
            <button type="button" onClick={() => actions.open(tier)} aria-label={fill(l.lAddTo, { layer: names[tier] })} title={fill(l.lAddTo, { layer: names[tier] })} className="grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink pointer-coarse:size-11">
              <Plus className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {scents.length ? <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2.5 p-0">{scents.map(tile)}</ul> : <p className="m-0 pb-2 text-sm text-muted">{l.lNothing}</p>}
      </section>
    );
  };

  return (
    <section aria-labelledby="scent-ideas" className="card min-w-0 rounded-card p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <h2 id="scent-ideas" className="m-0 text-lg font-semibold text-ink">
            {l.lWant}
          </h2>
          {!locked && <p className="m-0 mt-0.5 text-sm text-muted">{l.lWantHelp}</p>}
        </div>
        {!locked && (
          <Button onClick={() => actions.open()} className="pointer-coarse:h-11">
            {l.lChoose}
          </Button>
        )}
      </div>
      {locked && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-fill px-4 py-3 text-sm">
          <span>{locked === 'approved' ? l.lLockedDone : l.lLockedBatch}</span>
          <Button onClick={actions.continueInNewVersion} className="bg-solid! pointer-coarse:h-11">
            {l.lContinue}
          </Button>
        </div>
      )}
      {failed && (
        <Notice tone="bad" role="alert">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>{l.lSaveFailed}</span>
            <Button onClick={actions.retry} className="pointer-coarse:h-11">
              {l.lTryAgain}
            </Button>
          </span>
        </Notice>
      )}
      <div ref={root} className="grid gap-2.5">
        {TIERS.map(zone)}
      </div>
      {rest.length > 0 && (
        <section aria-label={l.lOther} className="mt-2.5 rounded-card bg-fill p-3">
          <h3 className="m-0 mb-2 text-sm font-semibold text-muted">{l.lOther}</h3>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2.5 p-0">{rest.map(tile)}</ul>
        </section>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {chosen.length > 0 && (
          <Button size="sm" variant="quiet" onClick={() => window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }))} className="-ml-2.5 pointer-coarse:h-11">
            {l.lSetAmounts}
          </Button>
        )}
        {chosen.some((scent) => !scent.owned) && (
          <Link href={chosen.find((scent) => !scent.owned)!.href!} className="text-sm pointer-coarse:py-3">
            {fill(l.lAddNamed, { name: chosen.find((scent) => !scent.owned)!.name })}
          </Link>
        )}
      </div>
    </section>
  );
}
