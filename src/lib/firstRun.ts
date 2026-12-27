/** De vijf stappen naar een eerste parfum, in de volgorde waarin je ze tegenkomt. Dezelfde als op de homepage (FirstSteps). */
export const FIRST_RUN_STEPS = ['library', 'idea', 'batch', 'smell', 'finish'] as const;
export type FirstRunStep = (typeof FIRST_RUN_STEPS)[number];

export interface FirstRunFacts {
  materials: number;
  ideas: number;
  batches: number;
  evaluations: number;
  finished: number;
}

/** Wie al zoveel batches maakte, kent de weg: dan geen startlijst meer. */
const KNOWS_THE_WAY = 4;

/** Welke stappen gedaan zijn, en welke nu aan de beurt is. Null als de lijst niet (meer) nodig is. */
export function firstRun(facts: FirstRunFacts): { done: Record<FirstRunStep, boolean>; now: FirstRunStep; count: number } | null {
  const done: Record<FirstRunStep, boolean> = {
    library: facts.materials > 0,
    idea: facts.ideas > 0,
    batch: facts.batches > 0,
    smell: facts.evaluations > 0,
    finish: facts.finished > 0,
  };
  const now = FIRST_RUN_STEPS.find((step) => !done[step]);
  if (!now || facts.batches >= KNOWS_THE_WAY) return null;
  return { done, now, count: FIRST_RUN_STEPS.filter((step) => done[step]).length };
}
