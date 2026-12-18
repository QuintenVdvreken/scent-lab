import type { ReactNode } from 'react';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import type { Fmt } from '@/lib/utils/format';
import { ContextRow, ContextTitle, NowLayout, ProgressBar } from './NowLayout';

export interface NowWeighInfo {
  done: number;
  total: number;
  grams: number;
  target: number;
  /** Tijd van de laatste weging (ISO), of null. */
  lastAt: string | null;
  tare: 'line' | 'cumulative';
  /** material_id's van de regels die al gewogen zijn (hun controles van bij het aanmaken zijn voorbij). */
  weighedMaterials: string[];
}

export interface NowCheck {
  text: string;
  materialId: string | null;
}

/** Gepland: klaar om te wegen of verder wegen. Rechts de controles, de tarra, de weegschaal en de flessen. */
export function NowWeigh({
  headline,
  actions,
  info,
  checks,
  purpose,
  decimals,
  tolerance,
  pack,
  L,
  f,
}: {
  headline: ReactNode;
  actions: ReactNode;
  info: NowWeighInfo;
  checks: NowCheck[];
  purpose: string | null;
  decimals: number;
  tolerance: number;
  pack: { bottles: number; ml: number } | null;
  L: Record<string, string>;
  f: Fmt;
}) {
  const started = info.done > 0;
  /* Na de eerste weging: de controles heten "bij het aanmaken" en die van gewogen regels vallen weg (F14). */
  const openChecks = started ? checks.filter((c) => !c.materialId || !info.weighedMaterials.includes(c.materialId)) : checks;
  const sub = [L.hResumeSub.replace('{done}', String(info.done)).replace('{total}', String(info.total)), info.lastAt ? f.time(info.lastAt) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <NowLayout
      headline={headline}
      metric={
        <div className="max-w-md">
          <ProgressBar value={info.done / info.total} label={sub} />
          <p className="mt-2 mb-0 flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
            <span className="font-mono font-semibold text-ink tabular-nums">
              {info.done} / {info.total}
            </span>
            <span className="tabular-nums">{L.hWeighedOf.replace('{g}', f.g(info.grams, { dp: decimals, fixed: true })).replace('{target}', f.g(info.target, { dp: decimals, fixed: true }))}</span>
            {started && info.lastAt && <span className="tabular-nums">· {f.time(info.lastAt)}</span>}
          </p>
        </div>
      }
      sentence={L.hWeighSentence}
      actions={actions}
      details={{ summary: L.hBeforeWeigh, open: openChecks.length > 0 }}
      context={
        <>
          <ContextTitle>{L.hBeforeWeigh}</ContextTitle>
          <div className="border-b border-line pb-2.5">
            {started && checks.length > 0 && <p className="m-0 mb-1.5 text-xs font-medium text-muted">{L.hChecksAtCreate}</p>}
            {openChecks.length === 0 ? (
              <p className="m-0 inline-flex items-center gap-2 text-ink">
                <CheckCircle2 className="size-4 text-success-ink" aria-hidden="true" />
                {L.hChecksOk}
              </p>
            ) : (
              <ul className="m-0 list-none space-y-1.5 p-0">
                {openChecks.map((check, n) => (
                  <li key={n} className="flex items-start gap-2 text-ink">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn-ink" aria-hidden="true" />
                    <span>{check.text}</span>
                  </li>
                ))}
              </ul>
            )}
            {purpose && <p className="m-0 mt-1.5 text-xs text-muted">{L.bMadeFor.replace('{p}', purpose)}</p>}
          </div>
          <ContextRow label={L.hTare}>{info.tare === 'cumulative' ? L.hTareCum : L.hTareLine}</ContextRow>
          <ContextRow label={L.hScale}>{L.hScaleRes.replace('{res}', decimals === 2 ? '0.01' : '0.001')}</ContextRow>
          <ContextRow label={L.hTolerance}>{L.hTolValue.replace('{pct}', f.num(tolerance, 2))}</ContextRow>
          {pack && (
            <ContextRow label={L.hPackPlan}>
              <span className="font-mono">
                {pack.bottles} × {pack.ml} ml
              </span>{' '}
              <span className="text-muted">{L.packTotal.replace('{n}', f.num(pack.bottles * pack.ml, 1))}</span>
            </ContextRow>
          )}
        </>
      }
    />
  );
}
