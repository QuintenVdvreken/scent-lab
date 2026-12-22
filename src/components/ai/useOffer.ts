'use client';

import { useEffect, useRef } from 'react';
import { offerFromHash, type Offer, type OfferOf } from '@/lib/ai/offers';

const EVENT = 'scentlab:offer';

/** Vraagt de open pagina het voorstel te tonen. true = de pagina heeft het opgepakt. */
export function offerToPage(offer: Offer): boolean {
  return !window.dispatchEvent(new CustomEvent(EVENT, { detail: offer, cancelable: true }));
}

/**
 * Een scherm dat een voorstel van Lumen kan openen. Het voorstel komt binnen als je er al bent (event) of via het
 * anker als Lumen je hierheen bracht. `take` geeft false terug als het voorstel niet voor dit scherm is.
 */
export function useOffer<K extends Offer['kind']>(kind: K, take: (offer: OfferOf<K>) => boolean) {
  const latest = useRef(take);
  latest.current = take;
  useEffect(() => {
    const onOffer = (e: Event) => {
      const offer = (e as CustomEvent<Offer>).detail;
      if (offer.kind === kind && latest.current(offer as OfferOf<K>)) e.preventDefault();
    };
    window.addEventListener(EVENT, onOffer);
    const offer = offerFromHash(window.location.hash);
    if (offer?.kind === kind && latest.current(offer as OfferOf<K>)) {
      /* Eén keer: herladen opent het paneel niet opnieuw. */
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
    return () => window.removeEventListener(EVENT, onOffer);
  }, [kind]);
}
