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
  const headline = [...document.querySelectorAll<HTMLElement>(`[${NOW_HEADLINE}]`)].find((el) => !el.closest('[inert]'));
  (nowPrimary() ?? headline)?.focus();
}
