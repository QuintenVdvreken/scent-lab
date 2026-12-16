/**
 * Optionele delen van de app. Het lab (ideeën, grondstoffen, batches, logboek) staat altijd aan;
 * "Je neus" (dagboek, neustraining, blindtest) en "Collectie" (met Mixlab) zet je zelf aan.
 * Ze leven in profiles.layout, zodat er geen migratie nodig is.
 */
export interface Modules {
  nose: boolean;
  collection: boolean;
  mixlab: boolean;
}

type Layout = Record<string, unknown> | null | undefined;

/** Wat er al in een account staat, voor wie nog nooit zelf gekozen heeft. */
export interface ModuleUsage {
  nose: boolean;
  collection: boolean;
}

export function hasModuleChoice(layout: Layout): boolean {
  const raw = layout?.app_modules;
  return typeof raw === 'object' && raw !== null;
}

/**
 * Wie al koos, krijgt zijn keuze. Wie nog niet koos: standaard uit, behalve
 * als er al gegevens in staan (dan zou je ze anders kwijt lijken).
 */
export function parseModules(layout: Layout, usage?: ModuleUsage): Modules {
  const raw = (hasModuleChoice(layout) ? layout!.app_modules : null) as Partial<Record<keyof Modules, unknown>> | null;
  const nose = raw ? raw.nose === true : Boolean(usage?.nose);
  const collection = raw ? raw.collection === true : Boolean(usage?.collection) || layout?.mixlab === true;
  const mixlab = collection && (raw ? raw.mixlab === true : layout?.mixlab === true);
  return { nose, collection, mixlab };
}

/** Routes per module, om ze te kunnen afsluiten als de module uit staat. */
export const MODULE_ROUTES: Record<keyof Modules, string[]> = {
  nose: ['/app/nose', '/app/journal', '/app/training', '/app/blind'],
  collection: ['/app/collection'],
  mixlab: ['/app/mixlab'],
};

/** Zet één module aan en laat de rest zoals het was. Mixlab hoort bij Collectie, dus die gaat mee aan. */
export function enableModule(current: Modules, key: keyof Modules): Modules {
  const next = { ...current, [key]: true };
  if (key === 'mixlab') next.collection = true;
  return next;
}
