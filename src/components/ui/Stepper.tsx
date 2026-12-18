import { Fragment, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cx } from './cx';

export type StepState = 'done' | 'now' | 'todo' | 'skipped';

export interface StepperStep {
  key: string;
  label: string;
  state: StepState;
  /** 'bad': de stap kleurt rood (een afgekeurde batch). */
  tone?: 'bad';
}

/**
 * De ene stappenbalk van de app: voor een idee (van idee tot afgerond) en voor een batch (van gepland tot klaar).
 * Klaar = gevuld met een vinkje, nu = een ring, nog te doen = grijs. Op een telefoon blijft alleen het label van de huidige stap staan.
 * Met `footer` krijgt de balk een regel eronder met de volgende stap en zijn knop.
 * Met `body` komt er inhoud onder de stappen (het Nu-paneel van een batch), boven de `footer`.
 */
export function Stepper({
  steps,
  label,
  footer,
  body,
  highlight,
  doneLabel,
  skippedLabel,
  className,
}: {
  steps: StepperStep[];
  label: string;
  footer?: ReactNode;
  body?: ReactNode;
  /** Index van een stap die net gehaald is: licht even op. */
  highlight?: number | null;
  /** Schermlezertekst achter een afgeronde stap. */
  doneLabel?: string;
  /** Schermlezertekst achter een overgeslagen stap. */
  skippedLabel?: string;
  className?: string;
}) {
  return (
    <section aria-label={label} className={cx('card mb-6 rounded-card', className)}>
      <ol className="m-0 flex list-none items-center gap-1 p-0 px-4 py-3.5 sm:gap-2">
        {steps.map((step, index) => (
          <Fragment key={step.key}>
            <li className="flex shrink-0 items-center gap-2" aria-current={step.state === 'now' ? 'step' : undefined} title={step.label}>
              <span
                aria-hidden="true"
                className={cx(
                  'grid size-5 shrink-0 place-items-center rounded-full text-2xs font-semibold tabular-nums transition-colors duration-500',
                  step.state === 'done' && 'bg-accent text-on-accent',
                  step.state === 'now' && 'bg-solid text-accent-ink ring-2 ring-accent',
                  (step.state === 'todo' || step.state === 'skipped') && (step.tone === 'bad' ? 'bg-danger/15 text-danger' : 'bg-fill text-muted'),
                  highlight === index && 'animate-pop ring-4 ring-accent/30',
                )}
              >
                {step.state === 'done' ? <Check className="size-3" strokeWidth={3} /> : step.state === 'skipped' ? '–' : index + 1}
              </span>
              <span
                className={cx(
                  'text-sm whitespace-nowrap',
                  step.state === 'now' ? 'font-semibold text-ink' : step.state === 'done' ? 'text-ink' : 'text-muted',
                  step.state !== 'now' && 'hidden lg:inline',
                )}
              >
                {step.label}
              </span>
              {step.state === 'done' && doneLabel && <span className="sr-only">{doneLabel}</span>}
              {step.state === 'skipped' && skippedLabel && <span className="sr-only">{skippedLabel}</span>}
            </li>
            {index < steps.length - 1 && (
              <li aria-hidden="true" className="min-w-1 flex-1 sm:min-w-3">
                <div className={cx('h-0.5 w-full rounded-full transition-colors duration-500', step.state === 'done' ? 'bg-accent' : 'bg-line')} />
              </li>
            )}
          </Fragment>
        ))}
      </ol>
      {body && <div className="border-t border-line">{body}</div>}
      {footer && <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">{footer}</div>}
    </section>
  );
}
