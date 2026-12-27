import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { FIRST_RUN_STEPS, type FirstRunStep, type firstRun } from '@/lib/firstRun';
import { isLevel } from '@/lib/experience';
import { STARTER } from '@/lib/materials/starter';
import { fill } from '@/lib/i18n/wp/k';
import { lText } from '@/lib/i18n/wp/l';
import StarterLoad from '@/components/materials/StarterLoad';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';
import { ButtonLink, buttonClass, cx } from '@/components/ui';

/**
 * De eerste start: vijf stappen naar een eerste parfum, die zichzelf afvinken. Alleen de stap die nu aan de beurt is
 * legt uit wat je doet en heeft een knop. Wie bij het aanmelden "ervaren" of "professional" koos, begint met zijn eigen lijst.
 */
export default function FirstRunCard({
  run,
  L,
  nl,
  level,
  newIdeaLabel,
  ideaId,
  batchId,
}: {
  run: NonNullable<ReturnType<typeof firstRun>>;
  L: Record<string, string>;
  nl: boolean;
  level: unknown;
  newIdeaLabel: string;
  /** Het idee waaraan je het laatst werkte. */
  ideaId: string | null;
  /** Je nieuwste batch. */
  batchId: string | null;
}) {
  const T = lText(nl);
  const pro = isLevel(level) && (level === 'advanced' || level === 'pro');
  const n = STARTER.length;
  const idea = ideaId ? `/app/atelier/${ideaId}` : '/app/atelier';

  const starter = <StarterLoad L={L} nl={nl} count={n} variant={pro ? 'secondary' : 'primary'} />;
  const own = (
    <ButtonLink href="/app/materials#own-list" variant={pro ? 'primary' : 'secondary'}>
      {T.lStepLibraryOwn}
    </ButtonLink>
  );
  const steps: Record<FirstRunStep, { title: string; help: string; action: ReactNode }> = {
    library: { title: T.lStepLibrary, help: fill(pro ? T.lStepLibraryHelpPro : T.lStepLibraryHelp, { n }), action: pro ? <>{own}{starter}</> : <>{starter}{own}</> },
    idea: { title: T.lStepIdea, help: T.lStepIdeaHelp, action: <NewIdeaLink className={buttonClass('primary')}>{newIdeaLabel}</NewIdeaLink> },
    batch: { title: T.lStepBatch, help: T.lStepBatchHelp, action: <ButtonLink href={`${idea}?tab=lab`} variant="primary">{T.lStepBatchDo}</ButtonLink> },
    smell: { title: T.lStepSmell, help: T.lStepSmellHelp, action: <ButtonLink href={batchId ? `/app/batches/${batchId}` : '/app/batches'} variant="primary">{T.lStepSmellDo}</ButtonLink> },
    finish: { title: T.lStepFinish, help: T.lStepFinishHelp, action: <ButtonLink href={idea} variant="primary">{T.lStepFinishDo}</ButtonLink> },
  };

  return (
    <section className="card rounded-shell p-5 sm:p-6" aria-labelledby="first-run-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="first-run-title" className="m-0 text-lg font-semibold text-ink">
          {T.lStartTitle}
        </h2>
        <span className="text-sm text-muted tabular-nums">{fill(T.lStartCount, { done: run.count, total: FIRST_RUN_STEPS.length })}</span>
      </div>
      <ol className="m-0 mt-4 grid list-none gap-1 p-0">
        {FIRST_RUN_STEPS.map((key, index) => {
          const done = run.done[key];
          const now = key === run.now;
          return (
            <li key={key} aria-current={now ? 'step' : undefined} className={cx('flex gap-3.5 py-2', now && 'py-3')}>
              <span
                className={cx(
                  'grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums',
                  done ? 'bg-accent text-white' : now ? 'text-accent-ink ring-2 ring-accent' : 'bg-fill text-muted',
                )}
                aria-hidden="true"
              >
                {done ? <Check className="size-4" strokeWidth={2.5} /> : index + 1}
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className={cx('m-0 text-md', now ? 'font-semibold text-ink' : 'text-muted')}>
                  {steps[key].title}
                  {done && <span className="sr-only"> ({T.lStartDone})</span>}
                </p>
                {now && (
                  <>
                    <p className="m-0 mt-1 max-w-[60ch] text-base text-muted">{steps[key].help}</p>
                    <div className="mt-3.5 flex flex-wrap gap-2">{steps[key].action}</div>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
