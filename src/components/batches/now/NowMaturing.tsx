import type { ReactNode } from 'react';
import type { SmellPoint } from '@/lib/smell';
import type { Fmt } from '@/lib/utils/format';
import { Status, cx } from '@/components/ui';
import { ROW_KEY, STATE } from '@/components/batches/SmellSchedule';
import { ContextTitle, NowLayout, ProgressBar } from './NowLayout';

/** Een ruikmoment dat nu aan de beurt is en een herinnering heeft, krijgt de accenttint (in donker: inkt in plaats van grijs, E2). */
const hl = (point: { state: string; remind?: boolean }) => (point.state === 'due' || point.state === 'late') && Boolean(point.remind);

/** Rijpen: welke dag, wanneer klaar, het volgende ruikmoment en het ruikschema. */
export function NowMaturing({
  headline,
  actions,
  dayOf,
  points,
  next,
  waiting,
  L,
  f,
}: {
  headline: ReactNode;
  actions: ReactNode;
  dayOf: { n: number; total: number; until: string } | null;
  points: SmellPoint[];
  /** Het eerstvolgende ruikmoment dat nog niet aan de beurt is. */
  next: SmellPoint | null;
  /** Nog niets te doen (geen hoofdactie): dan zeggen we dat we het laten weten. */
  waiting: boolean;
  L: Record<string, string>;
  f: Fmt;
}) {
  const left = dayOf ? Math.max(0, dayOf.total - dayOf.n) : 0;
  return (
    <NowLayout
      headline={headline}
      metric={
        dayOf && (
          <div className="max-w-md">
            <ProgressBar value={dayOf.n / dayOf.total} label={L.hDayOf.replace('{n}', String(dayOf.n)).replace('{total}', String(dayOf.total))} />
            <p className="mt-2 mb-0 text-sm text-muted tabular-nums">
              {left === 0 ? `${f.date(dayOf.until)} · ${L.matReadyToday}` : L.hReadyOn.replace('{date}', f.date(dayOf.until)).replace('{n}', String(left))}
            </p>
          </div>
        )
      }
      sentence={waiting ? `${L.hMatureSentence} ${L.hSmellLater}` : L.hMatureSentence}
      extra={
        next && waiting ? (
          <p className="mt-2 mb-0 text-sm text-ink">{L.hNextSmell.replace('{n}', String(next.day)).replace('{date}', f.date(next.date))}</p>
        ) : null
      }
      actions={actions}
      details={{ summary: next ? L.hSchedNext.replace('{n}', String(next.day)) : L.fSchedTitle }}
      context={
        points.length > 0 && (
          <>
            <ContextTitle>{L.fSchedTitle}</ContextTitle>
            <ul className="m-0 list-none p-0">
              {points.map((point) => (
                <li
                  key={point.key}
                  className={cx(
                    'flex items-center justify-between gap-3 border-b border-line py-2 last:border-0',
                    hl(point) && '-mx-2 rounded-control border-transparent bg-tint px-2 font-medium',
                  )}
                >
                  <span className="text-ink">{L[ROW_KEY[point.key]].replace('{date}', f.date(point.date))}</span>
                  <Status tone={STATE[point.state].tone} strong={hl(point)}>
                    {L[STATE[point.state].key]}
                  </Status>
                </li>
              ))}
            </ul>
          </>
        )
      }
    />
  );
}
