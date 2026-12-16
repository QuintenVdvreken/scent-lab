/**
 * Eén plek voor het contactadres en de datum van de juridische pagina's.
 * TODO(Quinten): vervang CONTACT_EMAIL door het echte contactadres voor Scent Lab vóór livegang.
 * Het `.example`-domein is gereserveerd en bestaat niet; zolang het hier staat, bereikt niemand je.
 */
export const CONTACT_EMAIL = 'contact@scent-lab.example';

/** Datum waarop privacy en voorwaarden laatst inhoudelijk wijzigden (ISO). Pas aan bij elke wijziging. */
export const LEGAL_UPDATED = '2026-12-15';

/** true zolang het contactadres nog de plaatshouder is. */
export const CONTACT_IS_PLACEHOLDER = CONTACT_EMAIL.endsWith('.example');
