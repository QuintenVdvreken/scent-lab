'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import { createVersionFromDrydown, deleteEvaluation } from '@/app/actions/evaluations';
import { scentLabel } from '@/lib/materials/families';
import { drydownWantsVersion, openEvaluate, type Drydown } from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import { plural } from '@/lib/utils/i18n/plural';
import type { Locale } from '@/lib/utils/i18n/dict';
import { useToast } from '@/components/common/useToast';
import { confirmAction } from '@/components/ui/Confirm';
import { Button, cx, table, td, th } from '@/components/ui';
import SmellSchedule, { type SmellScheduleInput } from './SmellSchedule';

export interface EvalRow {
  id: string;
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
}

/**
 * De beoordelingen van een batch: het ruikschema (tijdens en na het rijpen) en de lijst. Een nieuwe beoordeling
 * gaat via het ene beoordelingspaneel (EvaluationDrawer); het oude formulier hier is weg (F8).
 */
export default function BatchEvaluations({
  rows,
  L,
  locale,
  drydowns = {},
  schedule,
  showSchedule = true,
}: {
  rows: EvalRow[];
  L: Record<string, string>;
  locale: string;
  /** Drydown-notities per evaluatie-id (WP-F). */
  drydowns?: Record<string, Drydown>;
  /** Met dit veld toont de kaart het ruikschema (WP-F). */
  schedule?: SmellScheduleInput;
  /** Uit tijdens afvullen en rijpen: dan staat het schema al in het Nu-paneel (nooit twee keer op één scherm). */
  showSchedule?: boolean;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const loc: Locale = locale === 'nl' ? 'nl' : 'en';
  const f = makeFormat(loc);
  const [making, setMaking] = useState<string | null>(null);

  /* Een drydown-notitie in één regel, met dezelfde woorden als het formulier. */
  const drydownText = (d: Drydown) =>
    [
      d.medium === 'skin' ? L.fSkin : L.fBlotter,
      d.opening.length ? `${L.fOpening}: ${d.opening.map((w) => scentLabel(w, loc)).join(', ')}` : '',
      d.heart.length ? `${L.fHeart}: ${d.heart.map((w) => scentLabel(w, loc)).join(', ')}` : '',
      d.drydown.length ? `${L.fDrydown}: ${d.drydown.map((w) => scentLabel(w, loc)).join(', ')}` : '',
      d.longevityH != null ? `${L.fLongevityShort} ${L.fHours.replace('{h}', f.num(d.longevityH, 1))}` : '',
      d.projection != null ? `${L.fProjection} ${L.fScaleOf.replace('{n}', String(d.projection))}` : '',
      d.offNotes ? `${L.fOffNotes}: ${d.offNotes}` : '',
      d.verdict ? `${L.fVerdict}: ${d.verdict === 'keep' ? L.fKeep : d.verdict === 'adjust' ? L.fAdjust : L.fReject}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

  /* Terwijl er een versie gemaakt wordt, staan alle knoppen uit: een tweede aanvraag kan niet. */
  const makeVersion = async (evaluationId: string) => {
    setMaking(evaluationId);
    const res = await createVersionFromDrydown(evaluationId);
    setMaking(null);
    if (!res.ok || !res.formulaId) {
      flash(L.fMakeVersionErr, 'bad');
      return;
    }
    router.push(`/app/atelier/${res.formulaId}?tab=lab&v=${res.version ?? ''}`);
  };

  /* Na een dag leest niemand nog "168 uur": rijping denk je in dagen en weken. */
  const when = (minutes: number) => {
    const value = minutes / 60;
    if (value >= 168 && value % 168 === 0) {
      const weeks = value / 168;
      return `${weeks} ${weeks === 1 ? L.week : L.weeks}`;
    }
    if (value >= 24) {
      const days = Math.round((value / 24) * 10) / 10;
      return `${f.num(days, 1)} ${days === 1 ? L.day : L.days}`;
    }
    return `${f.num(value, 1)} ${L.hours}`;
  };

  const rated = rows.filter((r) => r.intensity != null);
  const avgIntensity = rated.length
    ? /* Alleen beoordeelde regels tellen mee. */ f.num(rated.reduce((sum, r) => sum + r.intensity!, 0) / rated.length, 1)
    : null;

  const remove = async (id: string) => {
    const ok = await confirmAction({ title: L.hDeleteEvalTitle, body: L.hDeleteEvalBody, confirmLabel: L.del, cancelLabel: L.cancel, danger: true });
    if (!ok) return;
    if (!(await deleteEvaluation(id)).ok) {
      flash(L.errSave);
      return;
    }
    flash(L.evalDeleted);
    router.refresh();
  };

  return (
    <>
    {schedule && showSchedule && (
      <SmellSchedule
        schedule={schedule}
        evals={rows.map((r) => ({ created_at: r.created_at, drydown: drydowns[r.id] ?? null }))}
        L={L}
        locale={loc}
      />
    )}
    <section className="card rounded-card p-5" aria-labelledby="ev">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ev" className="m-0 text-md font-semibold">
          {L.evalTitle}
        </h2>
        {rows.length > 0 && (
          <span className="font-mono text-xs text-muted tabular-nums">
            {plural(L, 'evalCount', rows.length)}
            {avgIntensity ? `, ${L.evalAvg.replace('{n}', avgIntensity)}` : ''}
          </span>
        )}
      </div>

      {rows.length > 0 && (
        <div className="mb-4 overflow-x-auto rounded-control border border-line bg-solid">
          <table className={table}>
            <thead>
              <tr className="bg-fill/40">
                {/* De woorden van het ruikpaneel (C8): dag, score, wat je rook. Met een tijdmeting erbij: "Wanneer". */}
                <th scope="col" className={th}>{rows.every((r) => drydowns[r.id]) ? L.r2EvalDay : L.r2EvalWhen}</th>
                <th scope="col" className={th}>{L.r2EvalRating}</th>
                <th scope="col" className={th}>{L.r2EvalSmelled}</th>
                <th scope="col" className={cx(th, 'w-10')}><span className="sr-only">{L.del}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((evaluation) => {
                const dd = drydowns[evaluation.id] ?? null;
                return (
                <tr key={evaluation.id} className="hover:bg-fill/25">
                  <td className={cx(td, 'whitespace-nowrap')}>
                    <strong className="font-mono text-sm tabular-nums">
                      {dd ? `${L.fDay} ${dd.day}` : when(evaluation.timepoint_min)}
                    </strong>
                    <small className="block text-2xs text-muted">
                      {f.date(evaluation.created_at)}
                    </small>
                  </td>
                  <td className={cx(td, 'whitespace-nowrap font-mono text-sm tabular-nums')}>
                    {dd?.rating != null ? (
                      `${dd.rating} / 5`
                    ) : evaluation.intensity != null ? (
                      <span className="font-sans text-xs">{L.r2Intensity.replace('{n}', String(evaluation.intensity))}</span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className={cx(td, 'min-w-[160px] text-sm')}>
                    {dd ? drydownText(dd) : evaluation.notes || <span className="text-muted">—</span>}
                    {dd && drydownWantsVersion(dd) && schedule?.nextVersion != null && (
                      <div className="mt-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void makeVersion(evaluation.id)}
                          aria-busy={making === evaluation.id}
                          disabled={making != null}
                          title={L.fMakeVersionHelp}
                        >
                          {L.fMakeVersion.replace('{next}', String(schedule.nextVersion))}
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </td>
                  <td className={cx(td, 'text-right')}>
                    <button
                      type="button"
                      onClick={() => remove(evaluation.id)}
                      aria-label={L.del}
                      className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {rows.length === 0 && <p className="m-0 text-sm text-muted">{L.evalEmpty}</p>}
        <Button variant="secondary" size="sm" onClick={openEvaluate} className="ml-auto pointer-coarse:h-11">
          {L.evalAdd}
        </Button>
      </div>

      {node}
    </section>
    </>
  );
}
