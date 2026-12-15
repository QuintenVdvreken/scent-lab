/** Waar staat een idee in zijn reis, van eerste zin tot afgeronde geur? Gedeeld door overzicht en ideepagina. */

export type IdeaStep = 'idea' | 'notes' | 'formula' | 'batch' | 'mature' | 'evaluate' | 'done';

export interface IdeaProgressInput {
  /** Een zin of iets op het bord. */
  hasIdea: boolean;
  /** Aantal gekozen geuren (top, hart, basis). */
  notes: number;
  /** Regels met gram in de laatste versie. */
  lines: number;
  /** Statussen van de batches van dit idee. */
  batchStatuses: string[];
  evaluations: number;
  status: string;
}

export function ideaSteps(input: IdeaProgressInput): { id: IdeaStep; done: boolean }[] {
  const live = input.batchStatuses.filter((status) => status !== 'rejected');
  return [
    { id: 'idea', done: input.hasIdea },
    { id: 'notes', done: input.notes >= 3 },
    { id: 'formula', done: input.lines >= 2 },
    { id: 'batch', done: live.some((status) => ['weighed', 'bottled', 'maturing', 'released'].includes(status)) },
    { id: 'mature', done: live.some((status) => ['maturing', 'released'].includes(status)) },
    { id: 'evaluate', done: input.evaluations > 0 },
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

/** De stap die nu aan de beurt is; null = afgerond. */
export function nextIdeaStep(input: IdeaProgressInput): IdeaStep | null {
  if (input.status === 'approved') return null;
  const steps = ideaSteps(input);
  const index = currentStepIndex(steps);
  return index === -1 ? null : steps[index].id;
}

/** Korte zin voor op een kaart. */
export const NEXT_STEP_LABEL: Record<IdeaStep, { nl: string; en: string }> = {
  idea: { nl: 'Beschrijf je idee', en: 'Describe your idea' },
  notes: { nl: 'Kies top, hart en basis', en: 'Pick top, heart and base' },
  formula: { nl: 'Zet je noten in gram', en: 'Put your notes in grams' },
  batch: { nl: 'Weeg een proefbatch af', en: 'Weigh a test batch' },
  mature: { nl: 'Laat je batch rijpen', en: 'Let your batch mature' },
  evaluate: { nl: 'Beoordeel je batch', en: 'Evaluate your batch' },
  done: { nl: 'Rond het idee af', en: 'Finish the idea' },
};

/** Het tabblad of de pagina waar die stap gebeurt. */
export function nextStepTab(step: IdeaStep): 'inspiration' | 'lab' | 'iterations' {
  if (step === 'idea' || step === 'notes') return 'inspiration';
  if (step === 'formula' || step === 'done') return 'lab';
  return 'iterations';
}
