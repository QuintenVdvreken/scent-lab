'use client';

import { useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { currentStepIndex, withStates } from '@/lib/formulas/ideaProgress';
import { PartyPopper } from 'lucide-react';
import { Stepper } from '@/components/ui/Stepper';
import { buttonClass, cx } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';
import { setFormulaStatus } from '@/app/actions/formulas';
import { AtelierTabContext } from './IdeaWorkspace';

export type JourneyAction =
  | { kind: 'tab'; tab: 'inspiration' | 'lab' | 'iterations' }
  | { kind: 'batch' }
  | { kind: 'round' }
  | { kind: 'href'; href: string }
  /** Het idee afronden: de hoofdactie van de laatste stap. */
  | { kind: 'finish' }
  | { kind: 'none' };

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
  skippedLabel,
  errorLabel,
  quietOn,
}: {
  formulaId: string;
  /** Uit te zetten in de instellingen (speelse elementen). */
  celebrate?: boolean;
  steps: JourneyStep[];
  next: { text: string; cta?: string; action: JourneyAction };
  nl: boolean;
  /** Schermlezertekst achter een overgeslagen stap. */
  skippedLabel?: string;
  /** Tekst bij een mislukte opslag. */
  errorLabel: string;
  /** Dit tabblad toont zelf al de hoofdactie; daar blijft alleen de uitleg staan. */
  quietOn?: 'lab';
}) {
  const router = useRouter();
  const activeTab = useContext(AtelierTabContext);
  const doneCount = steps.filter((step) => step.done).length;
  const current = currentStepIndex(steps);
  const finished = current === -1;
  const furthest = finished ? steps.length - 1 : current - 1;
  const [fresh, setFresh] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const key = `scentlab:journey:${formulaId}`;
    const seen = Number(window.localStorage.getItem(key) ?? '-1');
    if (celebrate && seen >= 0 && doneCount > seen) {
      /* More steps done than last time means at least one step is done, so furthest is a real index. */
      setFresh(furthest);
      const timer = setTimeout(() => setFresh(null), 4200);
      window.localStorage.setItem(key, String(doneCount));
      return () => clearTimeout(timer);
    }
    window.localStorage.setItem(key, String(doneCount));
  }, [formulaId, doneCount, celebrate, furthest]);

  const run = async () => {
    const action = next.action;
    if (action.kind === 'finish') {
      setBusy(true);
      const res = await setFormulaStatus(formulaId, 'approved');
      setBusy(false);
      if (!res.ok) pushToast({ message: errorLabel, tone: 'bad' });
      else router.refresh();
      return;
    }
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
  /* In The Lab is geuren toevoegen de hoofdactie, en Batch maken staat daar al in de kop of de balk. */
  const inLab = activeTab === 'lab';
  const ctaClass = buttonClass(inLab ? 'secondary' : 'primary', 'sm');
  const hasCta =
    Boolean(next.cta) &&
    next.action.kind !== 'none' &&
    !(inLab && next.action.kind === 'batch') &&
    /* Een knop naar het tabblad waar je al bent, helpt niet: dan staat alleen de uitleg er. */
    !(next.action.kind === 'tab' && (next.action.tab === activeTab || (quietOn && quietOn === activeTab)));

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
      {hasCta &&
        (next.action.kind === 'href' ? (
          <Link href={next.action.href} className={ctaClass}>
            {next.cta}
          </Link>
        ) : (
          <button type="button" onClick={() => void run()} className={ctaClass} aria-busy={busy || undefined} disabled={busy}>
            {next.cta}
          </button>
        ))}
    </>
  );

  if (inLab)
    return (
      <section aria-label={nl ? 'Voortgang van dit idee' : 'Progress of this idea'} className={cx('mb-1 flex min-h-7 items-center gap-x-3', !hasCta && fresh === null && 'max-sm:hidden')}>
        {!finished && (
          <span className="shrink-0 text-sm font-medium text-ink max-sm:hidden">
            {nl ? `Stap ${current + 1} van ${steps.length}: ${steps[current].label}` : `Step ${current + 1} of ${steps.length}: ${steps[current].label}`}
          </span>
        )}
        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">{footer}</div>
      </section>
    );

  return (
    <Stepper
      label={nl ? 'Voortgang van dit idee' : 'Progress of this idea'}
      doneLabel={nl ? '(klaar)' : '(done)'}
      skippedLabel={skippedLabel}
      highlight={fresh}
      steps={withStates(steps).map((step) => ({ key: step.id, label: step.label, state: step.state }))}
      footer={footer}
    />
  );
}
