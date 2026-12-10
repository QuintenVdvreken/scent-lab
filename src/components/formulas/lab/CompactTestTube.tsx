import { useId } from 'react';
import { cx } from '@/components/ui';

/** Ronde maat voor de proefbuis: 10, 30, 50, 100 g of het volgende veelvoud van 50. */
export function niceCapacity(total: number): number {
  if (total <= 10) return 10;
  if (total <= 30) return 30;
  if (total <= 50) return 50;
  if (total <= 100) return 100;
  return Math.ceil(total / 50) * 50;
}

export default function CompactTestTube({
  layers,
  capacity,
  totalGrams,
  label,
  fmt,
  decimals,
}: {
  layers: { key: string; name: string; color: string; grams: number }[];
  capacity: number;
  totalGrams: number;
  label: string;
  fmt: (v: number, d?: number) => string;
  decimals: number;
}) {
  const uid = useId().replace(/:/g, '');
  const topY = 24;
  const bottomY = 151;
  const usableHeight = bottomY - topY;
  const safeCap = Math.max(capacity, totalGrams, 1);

  let currentY = bottomY;
  const segments = [...layers].reverse().map((layer) => {
    const h = Math.max(0, (layer.grams / safeCap) * usableHeight);
    currentY -= h;
    return { ...layer, y: currentY, height: h };
  });
  const surfaceY = Math.max(topY, Math.min(bottomY, currentY));
  const fillPct = Math.min(100, Math.round((totalGrams / safeCap) * 100));
  const ticks = [0.25, 0.5, 0.75, 1];

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 112 164" role="img" aria-label={label} className="block w-full max-w-[88px]">
        <defs>
          <clipPath id={`tube-inner-${uid}`}>
            <path d="M 25 14 V 128 A 23 23 0 0 0 71 128 V 14 Z" />
          </clipPath>
          <linearGradient id={`tube-glass-${uid}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.34" />
            <stop offset="0.25" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="0.72" stopColor="#000000" stopOpacity="0.02" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.14" />
          </linearGradient>
        </defs>

        <ellipse cx="48" cy="159" rx="22" ry="3" fill="currentColor" opacity="0.1" />
        <path d="M 25 14 V 128 A 23 23 0 0 0 71 128 V 14 Z" fill="currentColor" opacity="0.035" />

        <g clipPath={`url(#tube-inner-${uid})`}>
          {segments.map((seg) => (
            <rect
              key={seg.key}
              x="25"
              width="46"
              y={seg.y}
              height={seg.height > 0 ? seg.height + 0.5 : 0}
              fill={seg.color}
              className="transition-all duration-200 ease-out"
            >
              <title>{`${seg.name}: ${fmt(seg.grams, decimals)} g`}</title>
            </rect>
          ))}
          {totalGrams > 0 && (
            <ellipse
              cx="48"
              cy={surfaceY}
              rx="23"
              ry="2.2"
              fill="#ffffff"
              opacity="0.4"
              className="transition-all duration-200 ease-out"
            />
          )}
          <rect x="25" y="14" width="46" height="140" fill={`url(#tube-glass-${uid})`} pointerEvents="none" />
          <rect x="29" y="18" width="3.5" height="114" rx="1.75" fill="#ffffff" opacity="0.28" pointerEvents="none" />
        </g>

        {ticks.map((ratio) => {
          const ty = bottomY - ratio * usableHeight;
          const val = safeCap * ratio;
          const valStr = Number.isInteger(val) ? String(val) : val.toFixed(1);
          return (
            <g key={ratio}>
              <line x1="66" x2="73" y1={ty} y2={ty} stroke="currentColor" strokeWidth="1" opacity="0.4" />
              {(ratio === 0.5 || ratio === 1) && (
                <text
                  x="77"
                  y={ty + 3}
                  fontSize="8.5"
                  fill="currentColor"
                  opacity="0.55"
                  className="font-mono tabular-nums"
                >
                  {valStr}g
                </text>
              )}
            </g>
          );
        })}

        <path
          d="M 18 12 H 78 M 22 12 V 128 A 26 26 0 0 0 74 128 V 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.65"
        />
      </svg>
      <span className="mt-0.5 font-mono text-[10.5px] text-muted tabular-nums">
        {totalGrams > 0 ? `${fillPct}% · ${fmt(safeCap, safeCap % 1 === 0 ? 0 : 1)}g` : `0% · ${fmt(safeCap, 0)}g`}
      </span>
    </div>
  );
}
