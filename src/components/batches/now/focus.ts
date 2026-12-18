/** Het merkteken op de ene hoofdactie van het Nu-paneel. */
export const NOW_PRIMARY = 'data-now-primary';

/**
 * De hoofdactie van het Nu-paneel, niet die van een fase die net aan het verdwijnen is (die is inert): hier keert de
 * focus naar terug als de weegmodus sluit (D26). Null als de pagina er geen heeft.
 */
export function nowPrimary(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`[${NOW_PRIMARY}]`)].find((el) => !el.closest('[inert]')) ?? null;
}
