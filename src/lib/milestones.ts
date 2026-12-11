/** Mijlpalen: kleine, eerlijke beloningen voor echte stappen in het lab. */

export interface MilestoneInput {
  ideas: number;
  materials: number;
  batches: number;
  evaluations: number;
  finished: number;
  perfumes: number;
  maxVersions: number;
}

export interface Milestone {
  key: string;
  label: string;
  hint: string;
  value: number;
  goal: number;
  earned: boolean;
}

type Spec = { key: string; metric: keyof MilestoneInput; goal: number; nl: [string, string]; en: [string, string] };

const SPECS: Spec[] = [
  { key: 'first-idea', metric: 'ideas', goal: 1, nl: ['Eerste idee', 'Begin een idee in het atelier'], en: ['First idea', 'Start an idea in the atelier'] },
  { key: 'library-10', metric: 'materials', goal: 10, nl: ['Kleine bibliotheek', '10 grondstoffen in je collectie'], en: ['Small library', '10 materials in your collection'] },
  { key: 'first-batch', metric: 'batches', goal: 1, nl: ['Eerste proefbatch', 'Weeg je eerste batch af'], en: ['First test batch', 'Weigh your first batch'] },
  { key: 'first-eval', metric: 'evaluations', goal: 1, nl: ['Eerste neus', 'Beoordeel een batch'], en: ['First sniff', 'Evaluate a batch'] },
  { key: 'iterate', metric: 'maxVersions', goal: 3, nl: ['Doorzetter', 'Drie versies van één idee'], en: ['Persistent', 'Three versions of one idea'] },
  { key: 'finished', metric: 'finished', goal: 1, nl: ['Eerste eigen geur', 'Rond een idee af'], en: ['Your own scent', 'Finish an idea'] },
  { key: 'collector', metric: 'perfumes', goal: 5, nl: ['Verzamelaar', '5 parfums in je collectie'], en: ['Collector', '5 perfumes in your collection'] },
  { key: 'library-50', metric: 'materials', goal: 50, nl: ['Orgel van een parfumeur', '50 grondstoffen'], en: ['Perfumer’s organ', '50 materials'] },
  { key: 'batches-10', metric: 'batches', goal: 10, nl: ['Vaste hand', '10 batches gemaakt'], en: ['Steady hand', '10 batches made'] },
  { key: 'evals-10', metric: 'evaluations', goal: 10, nl: ['Getrainde neus', '10 beoordelingen'], en: ['Trained nose', '10 evaluations'] },
];

export function milestones(input: MilestoneInput, nl: boolean): Milestone[] {
  return SPECS.map((spec) => {
    const value = input[spec.metric];
    const [label, hint] = nl ? spec.nl : spec.en;
    return { key: spec.key, label, hint, value: Math.min(value, spec.goal), goal: spec.goal, earned: value >= spec.goal };
  });
}

/** De eerstvolgende mijlpaal die het dichtst bij is (relatief). */
export function nextMilestone(list: Milestone[]): Milestone | null {
  const open = list.filter((item) => !item.earned);
  if (!open.length) return null;
  return open.reduce((best, item) => (item.value / item.goal > best.value / best.goal ? item : best));
}
