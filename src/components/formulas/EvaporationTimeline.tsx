'use client';

import type { EvaporationMilestone, EvaporationPoint } from '@/lib/formulas/knowledge';
import { TIER_TEXT_CLS } from '@/components/formulas/lab/tiers';
import { cx } from '@/components/ui';

/** SVG-coördinaat op 0,1 afgerond (geen schermtekst). */
const r1 = (n: number) => Math.round(n * 10) / 10;

function smoothPath(coords: { x: number; y: number }[]): string {
  /* Alleen aangeroepen met minstens één punt (lege lijst toont de tekst hieronder). */
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${r1(coords[0].x)} ${r1(coords[0].y)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${r1(cx)} ${r1(p0.y)}, ${r1(cx)} ${r1(p1.y)}, ${r1(p1.x)} ${r1(p1.y)}`;
  }
  return d;
}

export default function EvaporationTimeline({
  points,
  milestones,
  onFocusRow,
  nl,
  L,
}: {
  points: EvaporationPoint[];
  milestones: EvaporationMilestone[];
  onFocusRow: (key: string) => void;
  nl: boolean;
  L: Record<string, string>;
}) {
  if (!points.length) {
    return (
      <p className="m-0 text-xs text-muted">
        {nl ? 'Voeg grondstoffen met gewicht toe om het verloop te zien.' : 'Add weighted materials to preview wear progression.'}
      </p>
    );
  }

  const w = 240;
  const h = 88;
  const padL = 6;
  const padR = 6;
  const padT = 8;
  const padB = 18;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const xOf = (idx: number) => padL + (idx / Math.max(1, points.length - 1)) * innerW;
  const yOf = (val: number) => padT + innerH - (Math.max(0, Math.min(100, val)) / 100) * innerH;

  const topCoords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.top) }));
  const heartCoords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.heart) }));
  const baseCoords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.base) }));

  const hasTop = points.some((p) => p.top > 0.2);
  const hasHeart = points.some((p) => p.heart > 0.2);
  const hasBase = points.some((p) => p.base > 0.2);

  const axisIndices = [0, 3, 5, 7, 8]; // 0m, 1u, 4u, 8u, 12u

  const phaseLabel = (m: EvaporationMilestone) => {
    if (m.phase === 'opening') return 'Opening · 15m';
    if (m.phase === 'heart') return nl ? 'Hart · 2u' : 'Heart · 2h';
    return nl ? 'Basis · 8u' : 'Drydown · 8h';
  };

  return (
    <div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={nl ? 'Geschat verdampingsverloop over 12 uur' : 'Estimated 12-hour evaporation curve'}
        className="block w-full overflow-visible"
      >
        {/* Subtle horizontal baseline */}
        <line
          x1={padL}
          x2={w - padR}
          y1={padT + innerH}
          y2={padT + innerH}
          stroke="var(--line)"
          strokeWidth="1"
        />
        <line
          x1={padL}
          x2={w - padR}
          y1={padT + innerH * 0.5}
          y2={padT + innerH * 0.5}
          stroke="var(--line)"
          strokeWidth="0.75"
          strokeDasharray="2 3"
          opacity="0.7"
        />

        {hasBase && (
          <path
            d={smoothPath(baseCoords)}
            fill="none"
            stroke="var(--tier-base)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
        {hasHeart && (
          <path
            d={smoothPath(heartCoords)}
            fill="none"
            stroke="var(--tier-heart)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
        {hasTop && (
          <path
            d={smoothPath(topCoords)}
            fill="none"
            stroke="var(--tier-top)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}

        {axisIndices.map((idx) => {
          const p = points[idx];
          if (!p) return null;
          const x = xOf(idx);
          const anchor = idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle';
          return (
            <text
              key={p.hours}
              x={x}
              y={h - 3}
              textAnchor={anchor}
              fontSize="8.5"
              fill="var(--slate)"
              className="font-mono tabular-nums"
            >
              {p.label}
            </text>
          );
        })}
      </svg>

      {/* Quiet inline legend */}
      <div className="mt-1 mb-2.5 flex items-center gap-3 text-2xs text-muted">
        {hasTop && <span className="font-medium text-tier-top">— {L.noteTop}</span>}
        {hasHeart && <span className="font-medium text-tier-heart">— {L.noteHeart}</span>}
        {hasBase && <span className="font-medium text-tier-base">— {L.noteBase}</span>}
      </div>

      {/* 3 clean milestone summaries */}
      <div className="divide-y divide-line border-t border-line">
        {milestones.map((m) => (
          <div key={m.phase} className="py-1.5 text-xs last:pb-0">
            <span className="block font-mono text-2xs text-muted tabular-nums">{phaseLabel(m)}</span>
            {m.leaders.length > 0 ? (
              <p className="mt-0.5 mb-0 flex flex-wrap items-baseline gap-x-1 gap-y-0.5 leading-snug text-ink">
                {m.leaders.map((leader, idx) => (
                  <span key={leader.key} className="inline-flex items-baseline gap-1">
                    {idx > 0 && <span className="text-muted" aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => onFocusRow(leader.key)}
                      className={cx(
                        'cursor-pointer bg-transparent px-0 py-1 text-left font-medium hover:underline',
                        leader.position ? TIER_TEXT_CLS[leader.position] : 'text-ink',
                      )}
                    >
                      {leader.name}
                    </button>
                  </span>
                ))}
              </p>
            ) : (
              <span className="text-muted">–</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
