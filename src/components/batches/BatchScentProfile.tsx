import { Clock, Sparkles, Wind } from 'lucide-react';
import { concentrationClass } from '@/lib/batches/label';
import { Pill } from '@/components/ui';

export default function BatchScentProfile({
  pyramid,
  concentratePct,
  projection,
  longevityHours,
  locale = 'en',
  L,
}: {
  pyramid: { top: string[]; heart: string[]; base: string[] };
  concentratePct: number;
  projection: number | null;
  longevityHours: number | null;
  locale?: string;
  L: Record<string, string>;
}) {
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const hasNotes = pyramid.top.length > 0 || pyramid.heart.length > 0 || pyramid.base.length > 0;
  const concClass = concentratePct > 0 ? concentrationClass(concentratePct) : null;

  const tiers = [
    { key: 'top', label: L.fTop, notes: pyramid.top, tone: 'bg-tier-top/12 text-tier-top' },
    { key: 'heart', label: L.fHeart, notes: pyramid.heart, tone: 'bg-tier-heart/12 text-tier-heart' },
    { key: 'base', label: L.fBase, notes: pyramid.base, tone: 'bg-tier-base/12 text-tier-base' },
  ] as const;

  return (
    <section
      aria-labelledby="scent-prof-title"
      className="rounded-card border border-line bg-solid p-4 shadow-soft"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="scent-prof-title" className="m-0 flex items-center gap-2 text-md font-semibold">
          <Sparkles className="size-4 text-accent-ink" aria-hidden="true" />
          {L.pubPyramid}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {concClass && (
            <Pill tone="accent">
              {concClass}, {concentratePct.toLocaleString(loc, { maximumFractionDigits: 1 })}%
            </Pill>
          )}
          {projection != null && (
            <Pill>
              <Wind className="mr-1 size-3" aria-hidden="true" />
              {projection.toLocaleString(loc, { maximumFractionDigits: 1 })}/5
            </Pill>
          )}
          {longevityHours != null && (
            <Pill>
              <Clock className="mr-1 size-3" aria-hidden="true" />
              ~{longevityHours.toLocaleString(loc, { maximumFractionDigits: 1 })}u
            </Pill>
          )}
        </div>
      </div>

      {hasNotes ? (
        <div className="grid gap-2.5 sm:grid-cols-3">
          {tiers.map((tier) => (
            <div key={tier.key} className="rounded-control border border-line/70 bg-fill/30 p-3">
              <div className="mb-1.5 text-xs font-medium text-muted">
                {tier.label}
              </div>
              {tier.notes.length ? (
                <div className="flex flex-wrap gap-1">
                  {tier.notes.map((note) => (
                    <span
                      key={note}
                      className={`inline-flex items-center rounded-control px-2 py-0.5 text-xs font-medium ${tier.tone}`}
                    >
                      {note}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-xs text-muted">—</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 text-sm text-muted">{L.noNotes}</p>
      )}
    </section>
  );
}
