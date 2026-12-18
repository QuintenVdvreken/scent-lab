/*
 * De tabbladen van het batchdossier zonder React: de server leest ?tab= hiermee (een functie uit een
 * 'use client'-bestand kan de server niet aanroepen), het dossier en het Nu-paneel gebruiken dezelfde sleutels.
 */

/** Oude sleutels uit gedeelde links: Wegen en Recept zijn samen het tabblad "lines". */
const ALIAS: Record<string, string> = { weigh: 'lines', recipe: 'lines' };
export const resolveTab = (key: string | null | undefined) => (key ? (ALIAS[key] ?? key) : '');

export const BATCH_TAB_EVENT = 'scentlab:batch-tab';
/** Open een tabblad van het dossier, en zet eventueel de focus op een element erin (id). */
export function openBatchTab(tab: string, focus?: string) {
  window.dispatchEvent(new CustomEvent(BATCH_TAB_EVENT, { detail: { tab, focus } }));
}
