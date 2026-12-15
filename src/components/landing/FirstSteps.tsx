import { milestones } from '@/lib/milestones';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

/** De mijlpalen die een nieuwe maker als eerste haalt, in de volgorde waarin je ze tegenkomt. */
export const FIRST_STEP_KEYS = ['library-10', 'first-idea', 'first-batch', 'first-eval', 'finished'] as const;

export function firstSteps(nl: boolean) {
  const zero = { ideas: 0, materials: 0, batches: 0, evaluations: 0, finished: 0, perfumes: 0, maxVersions: 0 };
  const all = milestones(zero, nl);
  return FIRST_STEP_KEYS.map((key) => all.find((m) => m.key === key)).filter((m): m is NonNullable<typeof m> => Boolean(m));
}

/** Eerste-keer-checklist op de homepage: hergebruikt de bestaande mijlpalen uit het dashboard. */
export function FirstSteps({ nl }: { nl: boolean }) {
  const E = nl ? eNl : eEn;
  const steps = firstSteps(nl);
  return (
    <section aria-labelledby="first-steps-title" className="py-24 md:py-32">
      <div className="mx-auto grid w-full max-w-[1120px] items-start gap-10 px-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
        <div>
          <p className="m-0 mb-3 text-md font-semibold text-accent-ink">{E.eCheckEyebrow}</p>
          <h2 id="first-steps-title" className="m-0 text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.06] font-semibold tracking-[-.035em] text-balance text-ink">
            {E.eCheckTitle}
          </h2>
          <p className="m-0 mt-4 max-w-[46ch] text-lg leading-relaxed text-muted">{E.eCheckBody}</p>
        </div>
        <ol className="m-0 grid list-none gap-2 p-0">
          {steps.map((step, index) => (
            <li key={step.key} className="card flex items-center gap-4 rounded-card px-4 py-3.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full font-mono text-sm font-semibold text-accent-ink ring-2 ring-accent/40" aria-hidden="true">
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-md font-semibold text-ink">{step.label}</span>
                <span className="block text-sm text-muted">{step.hint}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
