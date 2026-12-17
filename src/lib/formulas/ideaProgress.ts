/** Waar staat een idee in zijn reis, van eerste zin tot afgeronde geur? Gedeeld door overzicht en ideepagina. */

export type IdeaStep = 'idea' | 'notes' | 'formula' | 'batch' | 'mature' | 'evaluate' | 'done';

/** Zelfde vorm als StepState van de Stepper; hier los gehouden zodat lib niets uit components haalt. */
export type IdeaStepState = 'done' | 'now' | 'todo' | 'skipped';

export interface IdeaProgressInput {
  /** Een zin of iets op het bord. */
  hasIdea: boolean;
  /** Aantal gekozen geuren (top, hart, basis). */
  notes: number;
  /** Regels met meer dan 0 g in de laatste versie. */
  lines: number;
  /** Statussen van de batches van dit idee. */
  batchStatuses: string[];
  /** Alle beoordelingen van dit idee. */
  evaluations: number;
  status: string;
  /**
   * Is de ruikdatum van een levende batch bereikt (maturation_until <= vandaag)? Een vrijgegeven batch telt altijd.
   * Zonder deze waarde (oude aanroepers) telt een batch die rijpt als gerijpt.
   */
  smellDateReached?: boolean;
  /** Beoordelingen op of na de ruikdatum. Zonder deze waarde tellen alle beoordelingen. */
  evaluationsAfterSmell?: number;
}

const WEIGHED_OR_LATER = ['weighed', 'bottled', 'maturing', 'filtered', 'released'];

export function ideaSteps(input: IdeaProgressInput): { id: IdeaStep; done: boolean }[] {
  const live = input.batchStatuses.filter((status) => status !== 'rejected');
  const released = live.includes('released');
  const matured =
    input.smellDateReached === undefined
      ? live.some((status) => ['maturing', 'filtered', 'released'].includes(status))
      : released || input.smellDateReached;
  return [
    { id: 'idea', done: input.hasIdea },
    { id: 'notes', done: input.notes >= 3 },
    { id: 'formula', done: input.lines >= 2 },
    { id: 'batch', done: live.some((status) => WEIGHED_OR_LATER.includes(status)) },
    { id: 'mature', done: matured },
    { id: 'evaluate', done: (input.evaluationsAfterSmell ?? input.evaluations) > 0 },
    { id: 'done', done: input.status === 'approved' },
  ];
}

/**
 * Waar je nu staat: de stap na de verste stap die al klaar is. Een overgeslagen
 * stap vroeger in de reis (geen zin geschreven, toch al een batch) trekt je niet terug.
 * -1 = alles af.
 */
export function currentStepIndex(steps: { done: boolean }[]): number {
  let furthest = -1;
  steps.forEach((step, index) => {
    if (step.done) furthest = index;
  });
  return furthest + 1 >= steps.length ? -1 : furthest + 1;
}

/**
 * De toestand van elke stap voor de stappenbalk. Een stap die niet klaar is maar vóór de verste
 * gehaalde stap ligt, is overgeslagen (een streepje), nooit een vinkje.
 */
export function ideaStepStates(input: IdeaProgressInput): { id: IdeaStep; done: boolean; state: IdeaStepState }[] {
  return withStates(ideaSteps(input));
}

/** Zelfde regel voor een lijst die al weet wat klaar is. */
export function withStates<T extends { done: boolean }>(steps: T[]): (T & { state: IdeaStepState })[] {
  const current = currentStepIndex(steps);
  const furthest = current === -1 ? steps.length - 1 : current - 1;
  return steps.map((step, index) => ({
    ...step,
    state: step.done ? 'done' : index === current ? 'now' : index < furthest ? 'skipped' : 'todo',
  }));
}

/** De stap die nu aan de beurt is; null = afgerond. */
export function nextIdeaStep(input: IdeaProgressInput): IdeaStep | null {
  if (input.status === 'approved') return null;
  const steps = ideaSteps(input);
  /* Only an approved idea has every step done, and that returned above. */
  return steps[currentStepIndex(steps)].id;
}

/** Korte zin voor op een kaart. */
export const NEXT_STEP_LABEL: Record<IdeaStep, { nl: string; en: string }> = {
  idea: { nl: 'Beschrijf je idee', en: 'Describe your idea' },
  notes: { nl: 'Kies top, hart en basis', en: 'Pick top, heart and base' },
  formula: { nl: 'Zet je noten in gram', en: 'Put your notes in grams' },
  batch: { nl: 'Weeg een proefbatch af', en: 'Weigh a test batch' },
  mature: { nl: 'Laat je batch rijpen', en: 'Let your batch mature' },
  evaluate: { nl: 'Beoordeel je batch', en: 'Evaluate your batch' },
  done: { nl: 'Idee afronden', en: 'Finish idea' },
};

/** Het tabblad of de pagina waar die stap gebeurt. */
export function nextStepTab(step: IdeaStep): 'inspiration' | 'lab' | 'iterations' {
  if (step === 'idea' || step === 'notes') return 'inspiration';
  if (step === 'formula' || step === 'batch' || step === 'done') return 'lab';
  return 'iterations';
}

/**
 * Het tabblad waarop een idee opent als de link geen ?tab heeft: waar je nu aan werkt.
 * Een afgerond of gearchiveerd idee opent op de formule.
 */
export function openingTab(status: string, step: IdeaStep | null): 'inspiration' | 'lab' | 'iterations' {
  if (status === 'approved' || status === 'archived' || step === null) return 'lab';
  return nextStepTab(step);
}

/* ---------- Ruikdatum en beoordelingen uit echte data ---------- */

export interface IdeaBatchFacts {
  id: string;
  status: string;
  /** YYYY-MM-DD of een ISO-tijd; null = nog niet aan het rijpen. */
  maturationUntil: string | null;
}

export interface IdeaEvaluationFacts {
  batchId: string | null;
  createdAt: string;
}

const day = (value: string) => value.slice(0, 10);

/** Is bij minstens één levende batch de rijptijd voorbij (of is hij vrijgegeven)? `today` als YYYY-MM-DD. */
export function smellDateReached(batches: IdeaBatchFacts[], today: string): boolean {
  return batches.some(
    (batch) => batch.status !== 'rejected' && (batch.status === 'released' || (batch.maturationUntil != null && day(batch.maturationUntil) <= today)),
  );
}

/**
 * Hoeveel beoordelingen vielen op of na de ruikdatum? Een beoordeling bij een batch telt vanaf de ruikdatum
 * van die batch. Zonder batch (of een batch zonder datum) telt de vroegste ruikdatum van het idee.
 * Is er nergens een ruikdatum bekend, dan telt elke beoordeling: er was dan niets om op te wachten.
 */
export function countEvaluationsAfterSmell(evaluations: IdeaEvaluationFacts[], batches: IdeaBatchFacts[]): number {
  const live = batches.filter((batch) => batch.status !== 'rejected');
  const dateOf = new Map(live.filter((batch) => batch.maturationUntil).map((batch) => [batch.id, day(batch.maturationUntil as string)]));
  const earliest = [...dateOf.values()].sort()[0] ?? null;
  return evaluations.filter((evaluation) => {
    const smell = (evaluation.batchId && dateOf.get(evaluation.batchId)) || earliest;
    return smell == null || day(evaluation.createdAt) >= smell;
  }).length;
}

/**
 * Welke versie opent zonder ?v. Normaal de nieuwste. Een afgerond idee opent op de versie die afgerond is:
 * de versie van de jongste levende batch die gewogen of verder is (de goedgekeurde versie wordt niet apart bewaard).
 */
export function openingVersion<V extends { id: string; version: number }>(
  versions: V[],
  status: string,
  batches: { versionId: string | null; status: string; createdAt: string }[],
): V {
  const latest = versions[versions.length - 1];
  if (status !== 'approved') return latest;
  const made = batches
    .filter((batch) => batch.versionId && WEIGHED_OR_LATER.includes(batch.status))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  for (const batch of made) {
    const hit = versions.find((version) => version.id === batch.versionId);
    if (hit) return hit;
  }
  return latest;
}
