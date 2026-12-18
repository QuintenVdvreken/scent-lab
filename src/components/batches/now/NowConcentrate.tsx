import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2 } from 'lucide-react';
import type { Fmt } from '@/lib/utils/format';
import { Pill } from '@/components/ui';
import { ContextTitle, NowLayout } from './NowLayout';

export interface NowDeviation {
  id: string;
  name: string;
  dg: number;
  dpct: number;
}

export interface NowConcentrateInfo {
  grams: number;
  target: number;
  deltaPct: number;
  /** Regels buiten de marge (band warn of over), met het verschil. */
  out: NowDeviation[];
  unmeasured: number;
  skipped: number;
}

/** Gewogen: het concentraat is klaar. Het totaal, de afwijkingen en wat buiten de marge viel. */
export function NowConcentrate({ headline, actions, info, decimals, L, f }: { headline: ReactNode; actions: ReactNode; info: NowConcentrateInfo; decimals: number; L: Record<string, string>; f: Fmt }) {
  const over = info.out.filter((d) => d.dg > 0).length;
  const under = info.out.length - over;
  const g = (v: number) => f.g(v, { dp: decimals, fixed: true });
  return (
    <NowLayout
      headline={headline}
      metric={
        <>
          <p className="m-0 flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-2xl font-semibold text-ink tabular-nums">{g(info.grams)}</span>
            <span className="text-sm text-muted tabular-nums">
              {L.hOfTarget.replace('{target}', g(info.target))} · {f.signed(info.deltaPct, '%', 1)}
            </span>
          </p>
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
          </div>
        </>
      }
      actions={actions}
      details={{ summary: L.hOutOfTol }}
      context={
        <>
          <ContextTitle>{L.hOutOfTol}</ContextTitle>
          {info.out.length === 0 ? (
            <p className="m-0 inline-flex items-center gap-2 text-ink">
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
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
                    {f.signed(d.dg, 'g', decimals)} · {f.signed(d.dpct, '%', 1)}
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
