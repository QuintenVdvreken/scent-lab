'use client';

import { useMemo } from 'react';
import { openLogSmell, smellSchedule, type Drydown, type SmellKey, type SmellPoint } from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, Status, type PillTone } from '@/components/ui';

/** Wat de batchpagina doorgeeft om het ruikschema te tonen. `items`: grondstoffen (id = material_id). */
export interface SmellScheduleInput {
  maturationUntil: string | null;
  maturationDays: number | null;
  defaultDays?: number | null;
  items: { id: string; name: string }[];
  /** Versienummer dat een "nieuwe versie" zou krijgen; zonder formule leeg. */
  nextVersion?: number | null;
  /** Vanaf beoordelen (C8): een gemist tussentijds moment is gemist, je kunt het niet meer achteraf ruiken. */
  pastMaturing?: boolean;
}

export const ROW_KEY: Record<SmellKey, string> = { d1: 'fRowD1', d7: 'fRowD7', d14: 'fRowD14', end: 'fRowEnd' };
export const STATE: Record<SmellPoint['state'], { key: string; tone: PillTone }> = {
  upcoming: { key: 'fStUpcoming', tone: 'neutral' },
  due: { key: 'fStDue', tone: 'accent' },
  done: { key: 'fStDone', tone: 'ok' },
  late: { key: 'fStLate', tone: 'warn' },
};

/**
 * Het ruikschema in het tabblad Ruiken. Een knop op een rij opent het ene beoordelingspaneel (EvaluationDrawer)
 * op de dag van dat moment.
 */
export default function SmellSchedule({
  schedule,
  evals,
  L,
  locale,
}: {
  schedule: SmellScheduleInput;
  evals: { created_at: string; drydown: Drydown | null }[];
  L: Record<string, string>;
  locale: Locale;
}) {
  const f = makeFormat(locale);
  const defaultDays = schedule.defaultDays ?? undefined;
  const points = useMemo(
    () => smellSchedule({ maturation_until: schedule.maturationUntil, maturation_days: schedule.maturationDays }, evals, new Date(), defaultDays),
    [schedule.maturationUntil, schedule.maturationDays, evals, defaultDays],
  );

  return (
    <section id="smell" className="card mb-4 scroll-mt-20 rounded-card p-5" aria-labelledby="smell-title">
      <h2 id="smell-title" className="m-0 mb-3 text-md font-semibold">
        {L.fSchedTitle}
      </h2>

      {points.length === 0 ? (
        <p className="m-0 text-sm text-muted">{L.fSchedEmpty}</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-line p-0">
          {points.map((point) => {
            const missed = Boolean(schedule.pastMaturing) && point.state === 'late' && point.key !== 'end';
            return (
            <li key={point.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-ink">{L[ROW_KEY[point.key]].replace('{date}', f.date(point.date))}</span>
                {missed ? <Status tone="neutral">{L.r2Missed}</Status> : <Status tone={STATE[point.state].tone}>{L[STATE[point.state].key]}</Status>}
              </div>
              {!missed && point.state !== 'done' && (point.state !== 'upcoming' || point === points.find((p) => p.state !== 'done')) && (
                <Button size="sm" variant="secondary" onClick={() => openLogSmell(point.key)}>
                  {L.fLogSmell}
                </Button>
              )}
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
