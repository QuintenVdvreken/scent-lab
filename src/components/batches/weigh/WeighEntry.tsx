import type { ReactNode, Ref } from 'react';
import { CornerDownLeft, SkipForward, Undo2 } from 'lucide-react';
import { Button, cx } from '@/components/ui';

const TONE = { ok: 'text-success', warn: 'text-warn-ink', over: 'text-danger' } as const;
const kbd = 'rounded-sm bg-fill px-1.5 py-px font-sans text-2xs text-muted';

/**
 * Rechts (of onder op een telefoon): het invoerveld, de status in woorden, de vraag bij een grote afwijking
 * en de knoppen. Bevestigen is de enige hoofdknop van de weegmodus; Ongedaan maken en Overslaan blijven op hun plek.
 */
export default function WeighEntry({
  label,
  inputId,
  inputRef,
  value,
  onChange,
  coarse,
  unit,
  below,
  derived,
  status,
  hint,
  prompt,
  keypad,
  confirmLabel,
  canConfirm,
  onConfirm,
  undoLabel,
  canUndo,
  onUndo,
  skipLabel,
  canSkip,
  onSkip,
  locked,
}: {
  label: string;
  inputId: string;
  inputRef: Ref<HTMLInputElement>;
  value: string;
  onChange: (v: string) => void;
  coarse: boolean;
  unit: string;
  below: string | null;
  derived: string | null;
  status: { text: string; tone: 'ok' | 'warn' | 'over' } | null;
  hint: string | null;
  prompt: ReactNode;
  keypad: ReactNode;
  confirmLabel: string;
  canConfirm: boolean;
  onConfirm: () => void;
  undoLabel: string;
  canUndo: boolean;
  onUndo: () => void;
  skipLabel: string;
  canSkip: boolean;
  onSkip: () => void;
  /** Een vraag staat open: Ongedaan maken en Overslaan blijven staan maar zijn uit. */
  locked: boolean;
}) {
  return (
    <section className="card flex min-w-0 flex-col gap-4 rounded-shell p-6 max-sm:p-4">
      <div>
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
          {label}
        </label>
        <div className="relative">
          <input
            id={inputId}
            ref={inputRef}
            type="text"
            inputMode={coarse ? 'none' : 'decimal'}
            enterKeyHint="next"
            autoComplete="off"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={Boolean(below)}
            aria-describedby={`${inputId}-status`}
            className="field h-20 w-full rounded-control bg-fill px-4 pr-12 text-right font-mono text-3xl text-ink tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-accent max-sm:h-16"
          />
          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-xl text-muted" aria-hidden="true">
            {unit}
          </span>
        </div>
        {derived && <p className="m-0 mt-1 text-right font-mono text-sm text-muted tabular-nums">{derived}</p>}
        <p id={`${inputId}-status`} className={cx('m-0 mt-2 min-h-6 text-md font-medium', below ? 'text-danger' : status ? TONE[status.tone] : 'text-muted')}>
          {/* M16: een nieuwe band (binnen → te veel) vervaagt in; het getal zelf springt niet. */}
          <span key={below ? 'below' : (status?.tone ?? 'none')} className="animate-fade-in">
            {below ?? status?.text ?? ''}
          </span>
        </p>
        {hint && <p className="m-0 mt-1 text-sm text-accent-ink">{hint}</p>}
      </div>
      {prompt}
      {keypad}
      {/* Op een telefoon blijven de knoppen onderaan staan terwijl de rest scrolt (ontwerp §5.3): Bevestigen is altijd
          zichtbaar, ook met de cijfertoetsen erboven. Daar staan Ongedaan maken en Overslaan boven Bevestigen. */}
      <div className="flex flex-col gap-4 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:-mb-4 max-sm:rounded-b-shell max-sm:bg-solid max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button variant="primary" className="!h-16 w-full text-lg" onClick={onConfirm} disabled={!canConfirm}>
          <CornerDownLeft className="size-5" aria-hidden="true" />
          {/* M17: alleen Bevestigen verandert van naam (Houden +0,300 g) en vervaagt daarbij in. */}
          <span key={confirmLabel} className="animate-fade-in">
            {confirmLabel}
          </span>
          <kbd className="rounded-sm bg-white/20 px-1.5 py-px font-sans text-2xs" aria-hidden="true">
            ⏎
          </kbd>
        </Button>
        <div className="mt-2 grid grid-cols-2 gap-4 max-sm:order-first max-sm:mt-0">
          <Button variant="secondary" className="!h-12 min-w-0" onClick={onUndo} disabled={locked || !canUndo}>
            <Undo2 aria-hidden="true" />
            <span className="truncate">{undoLabel}</span>
            <kbd className={kbd} aria-hidden="true">
              U
            </kbd>
          </Button>
          <Button variant="secondary" className="!h-12" onClick={onSkip} disabled={locked || !canSkip}>
            <SkipForward aria-hidden="true" />
            {skipLabel}
            <kbd className={kbd} aria-hidden="true">
              S
            </kbd>
          </Button>
        </div>
      </div>
    </section>
  );
}
