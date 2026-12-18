import type { ReactNode, Ref } from 'react';
import { motion } from 'motion/react';
import { Input, Pill, cx } from '@/components/ui';

/**
 * M13/M14/M20: bij een regelwissel komt de nieuwe regel in 120 ms binnen (van onder bij vooruit, van boven bij terug).
 * Geen uitgaande animatie: zo staat er nooit een tweede kopie (met het lotveld) in de pagina en blijft alles onder
 * de 150 ms van N9. Het invoerveld staat er los van en is meteen leeg en bruikbaar.
 */
const IN = { duration: 0.12, ease: 'easeOut' } as const;

/** Links (of boven op een telefoon): de grondstof, het doel in grote cijfers, de marge en de meter. */
export default function WeighReadout({
  lineKey,
  dir = 1,
  name,
  dilution,
  lot,
  targetLabel,
  digits,
  unit,
  meta,
  meter,
  extra,
  compact = false,
}: {
  /** Wisselt per regel: de inhoud schuift dan weg en de nieuwe regel komt binnen. */
  lineKey: string;
  /** 1 = vooruit (de oude regel gaat naar boven), -1 = terug (ongedaan maken, ↑). */
  dir?: 1 | -1;
  name: string;
  dilution: string;
  lot?: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void; onDone: () => void; ref: Ref<HTMLInputElement> } | null;
  targetLabel: string;
  digits: string;
  unit: string;
  meta: ReactNode;
  meter: ReactNode;
  extra?: ReactNode;
  /**
   * Telefoon (R1-D2): de naam op één regel met de verdunning ernaast, en het doel schaalt mee met de hoogte die
   * overblijft (de ouder is een size-container), zodat veld, toetsen en Bevestigen altijd in beeld staan.
   */
  compact?: boolean;
}) {
  /* Meer dan 6 cijfers (1 234,567): een stap kleiner zodat het op 360 px past. */
  const long = digits.replace(/\D/g, '').length > 6;
  const lotField = lot && (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted">
      {lot.label}
      <Input
        ref={lot.ref}
        data-weigh-field=""
        value={lot.value}
        maxLength={60}
        placeholder="—"
        onChange={(event) => lot.onChange(event.target.value)}
        onBlur={lot.onBlur}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            lot.onDone();
          }
        }}
        className="!h-7 !w-28 font-mono text-xs"
      />
    </label>
  );
  if (compact) {
    return (
      <section className="card flex h-full min-w-0 flex-col overflow-hidden rounded-shell px-4 py-3" data-compact="">
        <motion.div key={lineKey} initial={{ opacity: 0, y: 12 * dir }} animate={{ opacity: 1, y: 0, transition: IN }} className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="m-0 min-w-0 flex-1 truncate text-lg font-semibold text-ink">{name}</h2>
            <Pill>{dilution}</Pill>
          </div>
          <p className="m-0 flex min-w-0 items-baseline gap-1.5 text-ink">
            <span data-testid="weigh-target" className="text-display-fit font-mono font-semibold tabular-nums">
              {digits}
            </span>
            <span className="text-xl text-muted">{unit}</span>
            {/* Het label naast het getal: zo blijft er op een lage telefoon hoogte over voor de cijfers. */}
            <span className="ml-auto self-center text-2xs font-medium tracking-wide text-muted uppercase">{targetLabel}</span>
          </p>
          <p className="m-0 flex flex-wrap items-center gap-x-3 text-xs text-muted tabular-nums">
            {meta}
            {lotField}
          </p>
          {meter}
          {extra}
        </motion.div>
      </section>
    );
  }
  return (
    <section className="card min-w-0 overflow-hidden rounded-shell p-8 max-sm:p-5">
      <motion.div key={lineKey} initial={{ opacity: 0, y: 12 * dir }} animate={{ opacity: 1, y: 0, transition: IN }} className="flex min-w-0 flex-col gap-4">
        <div className="min-w-0">
          <h2 className="m-0 line-clamp-2 text-2xl font-semibold text-ink max-sm:text-xl">{name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Pill>{dilution}</Pill>
            {lotField}
          </div>
        </div>
        <div className="@container min-w-0">
          <p className="m-0 text-xs font-medium tracking-wide text-muted uppercase">{targetLabel}</p>
          <p className="m-0 flex items-baseline gap-2 text-ink">
            <span data-testid="weigh-target" className={cx('font-mono leading-none font-semibold tabular-nums', long ? 'text-3xl @lg:text-display' : 'text-display')}>
              {digits}
            </span>
            <span className="text-3xl text-muted">{unit}</span>
          </p>
          <p className="m-0 mt-2 flex flex-wrap gap-x-4 text-sm text-muted tabular-nums">{meta}</p>
        </div>
        {meter}
        {extra}
      </motion.div>
    </section>
  );
}
