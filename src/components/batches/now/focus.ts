import { useCallback, useLayoutEffect, useRef } from 'react';

/** Het merkteken op de ene hoofdactie van het Nu-paneel. */
export const NOW_PRIMARY = 'data-now-primary';

/**
 * De hoofdactie van het Nu-paneel, niet die van een fase die net aan het verdwijnen is (die is inert): hier keert de
 * focus naar terug als de weegmodus sluit (D26). Null als de pagina er geen heeft.
 */
export function nowPrimary(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`[${NOW_PRIMARY}]`)].find((el) => !el.closest('[inert]')) ?? null;
}

/** Het kopje van het Nu-paneel (tabIndex -1): de landingsplek als er geen hoofdactie is. */
export const NOW_HEADLINE = 'data-now-headline';

/**
 * Na een fasewissel (B4): de focus naar de hoofdactie, anders naar de kop van het Nu-paneel. Niet als je in een
 * venster of paneel werkt (de weegmodus), of in een veld buiten het Nu-paneel aan het typen bent.
 */
export function focusNow(panel: HTMLElement | null) {
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body) {
    if (active.closest('[role="dialog"],[role="alertdialog"]')) return;
    if (active.matches('input,textarea,select,[contenteditable="true"]') && !panel?.contains(active)) return;
  }
  (nowPrimary() ?? nowHeadline())?.focus();
}

/** De focus is kwijt: op <body>, of op iets in een fase die aan het verdwijnen is (inert). */
export function focusLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || Boolean(active.closest('[inert]'));
}

/** De kop van het Nu-paneel die nu te zien is (niet die van een fase die aan het verdwijnen is). */
export function nowHeadline(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`[${NOW_HEADLINE}]`)].find((el) => !el.closest('[inert]')) ?? null;
}

/**
 * Waar de focus heen gaat als een paneel sluit (C4): de knop die het opende als die er nog is, anders de hoofdactie
 * van het Nu-paneel, anders de kop. Nooit <body>.
 */
export function returnFocus(opener: HTMLElement | null): HTMLElement | null {
  if (opener && opener !== document.body && opener.isConnected && !opener.closest('[inert]')) return opener;
  return nowPrimary() ?? nowHeadline();
}

/** Onthoudt bij openen wat de focus had, en geeft de `finalFocus` voor de Drawer (C4). */
export function useReturnFocus(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  return useCallback(() => returnFocus(opener.current), []);
}
