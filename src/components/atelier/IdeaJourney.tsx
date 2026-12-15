'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { currentStepIndex } from '@/lib/formulas/ideaProgress';
import { PartyPopper } from 'lucide-react';
import { Stepper } from '@/components/ui/Stepper';
import { buttonClass, cx } from '@/components/ui';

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

  /* De volgende stap is de hoofdactie op dit moment. */
  const ctaClass = buttonClass('primary', 'sm');

  const footer = (
    <>
      <p className="m-0 min-w-0 text-sm leading-snug text-muted" role="status">
        {fresh !== null ? (
          <span className="inline-flex animate-pop-in items-center gap-1.5 font-medium text-accent-ink">
            <PartyPopper className="size-4" aria-hidden="true" />
            {nl ? `Stap gehaald: ${steps[fresh]?.label}` : `Step reached: ${steps[fresh]?.label}`}
          </span>
        ) : (
          <span className={cx(finished && 'font-medium text-ink')}>{next.text}</span>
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
    </>
  );

  return (
    <Stepper
      label={nl ? 'Voortgang van dit idee' : 'Progress of this idea'}
      doneLabel={nl ? '(klaar)' : '(done)'}
      highlight={fresh}
      steps={steps.map((step, index) => ({
        key: step.id,
        label: step.label,
        state: step.done ? 'done' : index === current ? 'now' : 'todo',
      }))}
      footer={footer}
    />
  );
}
