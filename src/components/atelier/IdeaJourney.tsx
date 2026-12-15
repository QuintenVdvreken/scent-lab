'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { currentStepIndex } from '@/lib/formulas/ideaProgress';
import { Check, PartyPopper } from 'lucide-react';
import { cx } from '@/components/ui';

export type JourneyAction = { kind: 'tab'; tab: 'inspiration' | 'lab' | 'iterations' } | { kind: 'batch' } | { kind: 'round' } | { kind: 'href'; href: string } | { kind: 'none' };

export interface JourneyStep {
  id: string;
  label: string;
  done: boolean;
}

/**
 * De weg van een parfum, van idee tot afgeronde geur. Toont waar je staat en wat de volgende stap is.
 * Een nieuw gehaalde stap licht even op (onthouden per idee, in deze browser).
 */
export default function IdeaJourney({
  formulaId,
  steps,
  next,
  nl,
  celebrate = true,
}: {
  formulaId: string;
  /** Uit te zetten in de instellingen (speelse elementen). */
  celebrate?: boolean;
  steps: JourneyStep[];
  next: { text: string; cta?: string; action: JourneyAction };
  nl: boolean;
}) {
  const doneCount = steps.filter((step) => step.done).length;
  const current = currentStepIndex(steps);
  const finished = current === -1;
  const [fresh, setFresh] = useState<number | null>(null);

  useEffect(() => {
    const key = `scentlab:journey:${formulaId}`;
    const seen = Number(window.localStorage.getItem(key) ?? '-1');
    if (celebrate && seen >= 0 && doneCount > seen) {
      setFresh(doneCount - 1);
      const timer = setTimeout(() => setFresh(null), 4200);
      window.localStorage.setItem(key, String(doneCount));
      return () => clearTimeout(timer);
    }
    window.localStorage.setItem(key, String(doneCount));
  }, [formulaId, doneCount, celebrate]);

  const run = () => {
    const action = next.action;
    if (action.kind === 'tab') window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: action.tab }));
    if (action.kind === 'batch') {
      window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
      window.dispatchEvent(new CustomEvent('scentlab:open-batch'));
    }
    if (action.kind === 'round') {
      window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
      window.dispatchEvent(new CustomEvent('scentlab:open-round'));
    }
  };

  const ctaClass =
    'inline-flex h-8 shrink-0 items-center rounded-full bg-ink px-3.5 text-[13px] font-medium text-solid no-underline transition-transform hover:no-underline active:scale-95';

  return (
    <section
      aria-label={nl ? 'Voortgang van dit idee' : 'Progress of this idea'}
      className="mb-5 flex flex-col gap-3 rounded-card border border-line bg-solid px-4 py-3.5 shadow-soft"
    >
      <ol className="m-0 flex min-w-0 flex-1 list-none items-center gap-1 p-0">
        {steps.map((step, index) => {
          const state = step.done ? 'done' : index === current ? 'now' : 'todo';
          return (
            <li key={step.id} className="flex min-w-0 flex-1 items-center gap-1 last:flex-none" aria-current={state === 'now' ? 'step' : undefined}>
              <span className="flex shrink-0 items-center gap-1.5" title={step.label}>
                <span
                  className={cx(
                    'grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold transition-colors duration-500',
                    state === 'done' && 'bg-accent text-on-accent',
                    state === 'now' && 'bg-solid text-accent-ink ring-2 ring-accent',
                    state === 'todo' && 'bg-fill text-muted',
                    fresh === index && 'animate-pop ring-4 ring-accent/30',
                  )}
                  aria-hidden="true"
                >
                  {state === 'done' ? <Check className="size-3" strokeWidth={3} /> : index + 1}
                </span>
                <span
                  className={cx(
                    'text-[12.5px] whitespace-nowrap',
                    state === 'now' ? 'font-semibold text-ink' : state === 'done' ? 'text-ink' : 'text-muted',
                    state !== 'now' && 'hidden md:inline',
                  )}
                >
                  {step.label}
                </span>
                <span className="sr-only">{state === 'done' ? (nl ? '(klaar)' : '(done)') : ''}</span>
              </span>
              {index < steps.length - 1 && (
                <span className={cx('h-0.5 min-w-2 flex-1 rounded-full transition-colors duration-500', step.done ? 'bg-accent' : 'bg-fill')} aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <p className="m-0 min-w-0 text-[13px] leading-snug text-muted" role="status">
          {fresh !== null ? (
            <span className="inline-flex animate-pop-in items-center gap-1.5 font-medium text-accent-ink">
              <PartyPopper className="size-4" aria-hidden="true" />
              {nl ? `Stap gehaald: ${steps[fresh]?.label}` : `Step reached: ${steps[fresh]?.label}`}
            </span>
          ) : finished ? (
            <span className="font-medium text-ink">{next.text}</span>
          ) : (
            <>
              <span className="font-medium text-ink">{nl ? 'Volgende stap' : 'Next step'}: </span>
              {next.text}
            </>
          )}
        </p>
        {next.cta &&
          next.action.kind !== 'none' &&
          (next.action.kind === 'href' ? (
            <Link href={next.action.href} className={ctaClass}>
              {next.cta}
            </Link>
          ) : (
            <button type="button" onClick={run} className={ctaClass}>
              {next.cta}
            </button>
          ))}
      </div>
    </section>
  );
}
