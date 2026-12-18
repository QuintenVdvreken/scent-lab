import { cloneElement, type ReactElement, type ReactNode, type Ref } from 'react';
import { CornerDownLeft, SkipForward, Undo2 } from 'lucide-react';
import { Button, cx } from '@/components/ui';

const TONE = { ok: 'text-success-ink', warn: 'text-warn-ink', over: 'text-danger' } as const;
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
  undoDetail = null,
  undoAria,
  canUndo,
  onUndo,
  skipLabel,
  canSkip,
  onSkip,
  locked,
  compact = false,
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
  /** Tweede regel onder "Ongedaan maken": welke regel en welke waarde (B10). */
  undoDetail?: string | null;
  /** Volledige naam voor schermlezers ("Hedione ongedaan maken"). */
  undoAria?: string;
  canUndo: boolean;
  onUndo: () => void;
  skipLabel: string;
  canSkip: boolean;
  onSkip: () => void;
  /** Een vraag staat open: Ongedaan maken en Overslaan blijven staan maar zijn uit. */
  locked: boolean;
  /**
   * Telefoon (R1-D2): veld en status, dan Ongedaan maken | Overslaan, dan de cijfertoetsen met Bevestigen in de
   * vierde kolom. Geen plakkende balk en niets dat scrolt.
   */
  compact?: boolean;
}) {
  const confirmButton = (
    <Button
      variant="primary"
      className={compact ? 'row-span-3 !h-auto min-h-0 flex-col !gap-1 !px-1 text-center text-sm leading-tight !whitespace-normal [overflow-wrap:anywhere]' : '!h-16 w-full text-lg'}
      onClick={onConfirm}
      disabled={!canConfirm}
    >
      <CornerDownLeft className="size-5" aria-hidden="true" />
      {/* M17: alleen Bevestigen verandert van naam (Houden +0,300 g) en vervaagt daarbij in. */}
      <span key={confirmLabel} className="animate-fade-in">
        {confirmLabel}
      </span>
      {!compact && (
        <kbd className="rounded-sm bg-white/20 px-1.5 py-px font-sans text-2xs" aria-hidden="true">
          ⏎
        </kbd>
      )}
    </Button>
  );
  const undoButton = (
    <Button variant="secondary" className="!h-12 min-w-0" onClick={onUndo} disabled={locked || !canUndo} aria-label={undoAria}>
      <Undo2 aria-hidden="true" />
      <span className="flex min-w-0 flex-col items-start leading-tight">
        <span>{undoLabel}</span>
        {undoDetail && <span className="max-w-full truncate text-xs font-normal text-muted">{undoDetail}</span>}
      </span>
      {!compact && (
        <kbd className={kbd} aria-hidden="true">
          U
        </kbd>
      )}
    </Button>
  );
  const skipButton = (
    <Button variant="secondary" className="!h-12" onClick={onSkip} disabled={locked || !canSkip}>
      <SkipForward aria-hidden="true" />
      {skipLabel}
      {!compact && (
        <kbd className={kbd} aria-hidden="true">
          S
        </kbd>
      )}
    </Button>
  );
  const field = (
    <div>
      <label htmlFor={inputId} className={cx('block font-medium text-ink', compact ? 'sr-only' : 'mb-1.5 text-sm')}>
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
          placeholder={compact ? label : undefined}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(below)}
          aria-describedby={`${inputId}-status`}
          className={cx(
            'field w-full rounded-control bg-fill px-4 pr-12 text-right font-mono text-ink tabular-nums outline-none placeholder:font-sans placeholder:text-base placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent',
            compact ? 'h-14 text-2xl' : 'h-20 text-3xl max-sm:h-16',
          )}
        />
        <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-xl text-muted" aria-hidden="true">
          {unit}
        </span>
      </div>
      {derived && <p className="m-0 mt-1 text-right font-mono text-sm text-muted tabular-nums">{derived}</p>}
      <p id={`${inputId}-status`} className={cx('m-0 font-medium', compact ? 'mt-1 h-5 truncate text-sm' : 'mt-2 min-h-6 text-md', below ? 'text-danger' : status ? TONE[status.tone] : 'text-muted')}>
        {/* M16: een nieuwe band (binnen → te veel) vervaagt in; het getal zelf springt niet. */}
        <span key={below ? 'below' : (status?.tone ?? 'none')} className="animate-fade-in">
          {below ?? status?.text ?? ''}
        </span>
      </p>
      {hint && <p className="m-0 mt-1 text-sm text-accent-ink">{hint}</p>}
    </div>
  );
  if (compact) {
    return (
      <section className="card flex min-w-0 shrink-0 flex-col gap-2 rounded-shell p-2" data-compact="">
        {field}
        {prompt}
        <div className="grid grid-cols-2 gap-3">
          {undoButton}
          {skipButton}
        </div>
        {/* Een telefoon heeft altijd aanraken, dus altijd cijfertoetsen: Bevestigen staat erin. */}
        {cloneElement(keypad as ReactElement<{ confirm?: ReactNode }>, { confirm: confirmButton })}
      </section>
    );
  }
  return (
    <section className="card flex min-w-0 flex-col gap-4 rounded-shell p-6 max-sm:p-4">
      {field}
      {prompt}
      {keypad}
      <div className="flex flex-col gap-4">
        {confirmButton}
        <div className="mt-2 grid grid-cols-2 gap-4">
          {undoButton}
          {skipButton}
        </div>
      </div>
    </section>
  );
}
