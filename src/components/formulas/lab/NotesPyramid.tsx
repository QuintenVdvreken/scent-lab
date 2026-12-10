import type { analyse } from '@/lib/formulas/atelier';
import type { Tier } from '@/lib/types/materials';
import { round } from '@/lib/formulas/calc';
import { TIER_BG_CLS, TIER_TEXT_CLS } from '@/components/formulas/MaterialOrgan';
import { cx } from '@/components/ui';

export default function NotesPyramid({
  analysis,
  familyProfile,
  onFocusRow,
  nl,
  L,
}: {
  analysis: ReturnType<typeof analyse>;
  familyProfile: { key: string; label: string; share: number }[];
  onFocusRow: (key: string) => void;
  nl: boolean;
  L: Record<string, string>;
}) {
  const tiers = [
    ['top', 'noteTop'],
    ['heart', 'noteHeart'],
    ['base', 'noteBase'],
  ] as const;

  const weights = {
    top: analysis.pyramid.top.reduce((s, n) => s + n.weight, 0),
    heart: analysis.pyramid.heart.reduce((s, n) => s + n.weight, 0),
    base: analysis.pyramid.base.reduce((s, n) => s + n.weight, 0),
  };
  const totalNoteWeight = weights.top + weights.heart + weights.base;
  const shareOf = (tier: Tier) => (totalNoteWeight > 0 ? Math.round((weights[tier] / totalNoteWeight) * 100) : 0);

  return (
    <div>
      <div className="mb-3.5">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-fill">
          {totalNoteWeight > 0 &&
            tiers.map(([tier]) => {
              const pct = (weights[tier] / totalNoteWeight) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={tier}
                  className={cx('h-full transition-all duration-200', TIER_BG_CLS[tier])}
                  style={{ width: `${pct}%` }}
                  title={`${L[tier === 'top' ? 'noteTop' : tier === 'heart' ? 'noteHeart' : 'noteBase']}: ${Math.round(pct)}%`}
                />
              );
            })}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
          {tiers.map(([tier, labelKey]) => (
            <span key={tier} className="inline-flex items-baseline gap-1 whitespace-nowrap">
              <span className={cx('font-medium', TIER_TEXT_CLS[tier])}>{L[labelKey]}</span>
              <span className="font-mono text-muted">
                {totalNoteWeight > 0 ? `${shareOf(tier)}%` : '–'}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="divide-y divide-line">
        {tiers.map(([tier, labelKey]) => {
          const notes = analysis.pyramid[tier];
          const tierShare = shareOf(tier);
          return (
            <div key={tier} className="py-2.5 first:pt-0 last:pb-0">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className={cx('text-[12px] font-semibold', TIER_TEXT_CLS[tier])}>{L[labelKey]}</span>
                <span className="font-mono text-[11px] text-muted tabular-nums">
                  {notes.length ? `${tierShare}%` : '–'}
                </span>
              </div>
              {notes.length > 0 ? (
                <ul className="m-0 list-none space-y-1 p-0">
                  {notes.map((note) => {
                    const pctOfNotes = totalNoteWeight > 0 ? (note.weight / totalNoteWeight) * 100 : 0;
                    return (
                      <li key={note.key}>
                        <button
                          type="button"
                          onClick={() => onFocusRow(note.key)}
                          className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 bg-transparent p-0 text-left text-[12px]"
                        >
                          <span className="truncate font-medium text-ink transition-colors group-hover:text-accent-ink">{note.name}</span>
                          <span className="font-mono text-[10.5px] text-muted tabular-nums">
                            {pctOfNotes >= 1 ? Math.round(pctOfNotes) : '<1'}%
                          </span>
                          <span className="col-span-2 mt-0.5 h-1 overflow-hidden rounded-full bg-fill">
                            <span
                              className={cx('block h-full rounded-full opacity-70 transition-all duration-200', TIER_BG_CLS[tier])}
                              style={{ width: `${Math.max(3, Math.min(100, pctOfNotes))}%` }}
                            />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 text-[11.5px] text-muted">
                  {nl ? 'Nog geen noten' : 'No notes yet'}
                </p>
              )}
            </div>
          );
        })}

        {analysis.unplaced.length > 0 && (
          <div className="pt-2 text-[11px] text-muted">
            {L.unplaced.replace('{names}', analysis.unplaced.join(', '))}
          </div>
        )}
      </div>

      {familyProfile.length > 0 && (
        <div className="mt-3.5 border-t border-line pt-3">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 className="text-[12px] font-semibold text-ink">
              {nl ? 'Geurprofiel' : 'Scent profile'}
            </h3>
            <span className="text-[10.5px] text-muted">
              {nl ? 'puur gewicht' : 'pure weight'}
            </span>
          </div>
          <div className="space-y-1.5">
            {familyProfile.slice(0, 5).map((fam) => (
              <div key={fam.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-[11.5px]">
                <span className="truncate text-ink">{fam.label}</span>
                <span className="font-mono text-[10.5px] text-muted tabular-nums">
                  {Math.round(fam.share * 100)}%
                </span>
                <div className="col-span-2 mt-0.5 h-1 overflow-hidden rounded-full bg-fill">
                  <div
                    className="h-full rounded-full bg-ink/55 transition-all duration-200"
                    style={{ width: `${Math.max(4, Math.min(100, fam.share * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
