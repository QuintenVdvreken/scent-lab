import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, TriangleAlert } from 'lucide-react';
import { plural } from '@/lib/utils/i18n/plural';
import type { Fmt } from '@/lib/utils/format';
import { Pill } from '@/components/ui';
import { ContextTitle, NowLayout } from './NowLayout';

export interface NowDeviation {
  id: string;
  name: string;
  dg: number;
  dpct: number;
  /** Na een herschaling niet bijgevuld (C1). */
  topup?: boolean;
}

/** Vanaf dit verschil (procentpunt) wijkt de sterkte zichtbaar af van het plan (C1). */
export const STRENGTH_WARN_PP = 0.2;

export interface NowConcentrateInfo {
  grams: number;
  target: number;
  deltaPct: number;
  /** Regels buiten de marge (band warn of over), met het verschil. */
  out: NowDeviation[];
  unmeasured: number;
  skipped: number;
  /** Regels die na een herschaling niet bijgevuld zijn (C1). */
  notToppedUp?: number;
  /** De draagstof (gewogen gram, naam als er één draagstofregel is) en de geplande sterkte, of null zonder draagstof. */
  carrier?: { grams: number; name: string | null; plannedPct?: number } | null;
}

/** Gewogen: het concentraat is klaar. Het totaal, de afwijkingen en wat buiten de marge viel. */
export function NowConcentrate({ headline, actions, info, decimals, left = null, extra, L, f }: { headline: ReactNode; actions: ReactNode; info: NowConcentrateInfo; decimals: number; left?: string | null; extra?: ReactNode; L: Record<string, string>; f: Fmt }) {
  const over = info.out.filter((d) => d.dg > 0).length;
  const under = info.out.length - over;
  const tolTitle = info.out.length ? L.hOutOfTol : L.hTolCheck;
  const g = (v: number) => f.g(v, { dp: decimals, fixed: true });
  const carrier = info.carrier;
  const conc = carrier ? info.grams - carrier.grams : 0;
  const strength = info.grams > 0 ? (conc / info.grams) * 100 : 0;
  const planned = carrier?.plannedPct;
  const offPlan = planned != null && Math.abs(strength - planned) > STRENGTH_WARN_PP;
  return (
    <NowLayout
      headline={headline}
      metric={
        <>
          <p className="m-0 flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-2xl font-semibold text-ink tabular-nums">{g(info.grams)}</span>
            <span className="text-sm text-muted tabular-nums">
              {L.hOfTarget.replace('{target}', g(info.target))} · {f.dev(info.deltaPct)}
            </span>
          </p>
          {/* Al varianten uit genomen: wat er nog in het glas zit. */}
          {left && <p className="m-0 mt-1 text-sm font-medium text-ink tabular-nums">{left}</p>}
          {/* Met draagstof: wat concentraat is en wat draagstof, en de sterkte die je echt maakte (B8). */}
          {carrier && (
            <p className="m-0 mt-1 text-sm text-muted tabular-nums" data-testid="now-conc-split">
              {L.hConcSplit
                .replace('{c}', g(conc))
                .replace('{name}', carrier.name ?? L.hCarrier)
                .replace('{k}', g(carrier.grams))
                .replace('{g}', g(info.grams))}
              {/* De sterkte naast het plan; wijkt ze meer dan 0,2 procentpunt af, dan in waarschuwingskleur (C1). */}
              {' · '}
              <span className={offPlan ? 'inline-flex items-center gap-1 font-medium text-warn-ink' : undefined} data-testid="now-strength">
                {offPlan && <TriangleAlert className="size-3.5" aria-hidden="true" />}
                {f.pct(strength, 1)}
                {planned != null && ` · ${L.r2Planned.replace('{pct}', f.pct(planned, 1))}`}
                {offPlan && <span className="sr-only"> ({L.r2OffPlan})</span>}
              </span>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Pill tone={over ? 'warn' : 'neutral'}>
              <ArrowUp className="size-3" aria-hidden="true" />
              {L.hCountOver.replace('{n}', String(over))}
            </Pill>
            <Pill tone={under ? 'warn' : 'neutral'}>
              <ArrowDown className="size-3" aria-hidden="true" />
              {L.hCountUnder.replace('{n}', String(under))}
            </Pill>
            {info.unmeasured > 0 && <Pill>{L.hCountUnmeasured.replace('{n}', String(info.unmeasured))}</Pill>}
            {info.skipped > 0 && <Pill>{L.hCountSkipped.replace('{n}', String(info.skipped))}</Pill>}
            {(info.notToppedUp ?? 0) > 0 && <Pill tone="warn">{plural(L, 'r2TopupsSkipped', info.notToppedUp!)}</Pill>}
          </div>
        </>
      }
      extra={extra && <div className="mt-5">{extra}</div>}
      actions={actions}
      details={{ summary: tolTitle }}
      context={
        <>
          <ContextTitle>{tolTitle}</ContextTitle>
          {info.out.length === 0 ? (
            <p className="m-0 inline-flex items-center gap-2 text-ink">
              <CheckCircle2 className="size-4 text-success-ink" aria-hidden="true" />
              {L.hAllWithin}
            </p>
          ) : (
            <ul className="m-0 list-none p-0">
              {info.out.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-0">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-ink">
                    {d.dg > 0 ? <ArrowUp className="size-3.5 shrink-0 text-warn-ink" aria-label={L.hOver} /> : <ArrowDown className="size-3.5 shrink-0 text-warn-ink" aria-label={L.hUnder} />}
                    <span className="truncate">{d.name}</span>
                  </span>
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {f.signed(d.dg, 'g', decimals, true)} · {f.dev(d.dpct)}
                    {d.topup && ` · ${L.r2NotToppedUpShort}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      }
    />
  );
}
