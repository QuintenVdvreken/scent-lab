'use client';

import { forwardRef, type ReactNode } from 'react';
import { fillText, type LabelDesign, type LabelEl, type LabelFont, type LabelTheme, type TokenValues } from '@/lib/batches/labelDesign';

export const LABEL_PALETTE: Record<LabelTheme, { bg: string; ink: string; muted: string; border: string }> = {
  paper: { bg: '#FFFFFF', ink: '#161411', muted: '#6D675E', border: '#D9D3C8' },
  kraft: { bg: '#D6C19E', ink: '#2A2017', muted: '#6A5640', border: '#B39B76' },
  dark: { bg: '#17171A', ink: '#F3EFE7', muted: '#A39D92', border: '#3A3A3F' },
};

export const LABEL_FONTS: Record<LabelFont, string> = {
  sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, system-ui, sans-serif",
  serif: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

export interface LabelArtProps {
  design: LabelDesign;
  values: TokenValues;
  qrPath: string;
  qrSize: number;
  logo?: string | null;
  /** Schermmaat; zonder blijft de echte maat in mm staan. */
  style?: React.CSSProperties;
  className?: string;
  title?: string;
  /** Alleen in de editor: elk onderdeel aanklikbaar en meetbaar. */
  bind?: (el: LabelEl) => React.SVGProps<SVGGElement> & {
    ref?: (node: SVGGElement | null) => void;
  };
  /** Extra laag bovenop (selectie, hulplijnen); hoort niet bij afdruk of download. */
  overlay?: ReactNode;
  /** Slepen in de editor. */
  svgProps?: React.SVGProps<SVGSVGElement>;
}

const LabelArt = forwardRef<SVGSVGElement, LabelArtProps>(function LabelArt({ design, values, qrPath, qrSize, logo, style, className, title, bind, overlay, svgProps }, ref) {
  const p = LABEL_PALETTE[design.theme];
  const { w, h } = design;
  const u = Math.min(w, h);
  const radius = Math.min(3, u * 0.08);
  const inset = Math.max(0.6, Math.min(4, Math.max(1.4, u * 0.1)) * 0.4);

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      xmlnsXlink="http://www.w3.org/1999/xlink"
      width={`${w}mm`}
      height={`${h}mm`}
      viewBox={`0 0 ${w} ${h}`}
      style={style}
      className={className}
      role="img"
      aria-label={title}
      overflow="visible"
      {...svgProps}
    >
      <rect width={w} height={h} rx={radius} fill={p.bg} />
      {design.frame && (
        <rect x={inset} y={inset} width={w - 2 * inset} height={h - 2 * inset} rx={Math.max(0, radius - inset * 0.5)} fill="none" stroke={p.border} strokeWidth={0.2} />
      )}
      {design.els.map((el) => {
        if (el.hidden) return null;
        const extra = bind?.(el) ?? {};
        if (el.kind === 'text') {
          const filled = fillText(el.text, values);
          const shown = el.caps ? filled.toUpperCase() : filled;
          const lines = shown.split('\n');
          return (
            <g key={el.id} data-el={el.id} {...extra}>
              <text
                x={el.x}
                y={el.y}
                textAnchor={el.align}
                fontFamily={LABEL_FONTS[el.font]}
                fontSize={el.size}
                fontWeight={el.weight}
                letterSpacing={el.track ? el.size * el.track : undefined}
                fill={el.tone === 'muted' ? p.muted : p.ink}
                style={{ whiteSpace: 'pre' }}
              >
                {lines.map((line, i) => (
                  <tspan key={i} x={el.x} dy={i === 0 ? 0 : el.size * 1.2}>
                    {line || ' '}
                  </tspan>
                ))}
              </text>
            </g>
          );
        }
        if (el.kind === 'qr') {
          const quiet = el.size * 0.07;
          return (
            <g key={el.id} data-el={el.id} {...extra}>
              <rect x={el.x} y={el.y} width={el.size} height={el.size} rx={el.size * 0.06} fill="#FFFFFF" />
              <g transform={`translate(${el.x + quiet}, ${el.y + quiet}) scale(${(el.size - 2 * quiet) / qrSize})`}>
                <path d={qrPath} fill="#141416" />
              </g>
            </g>
          );
        }
        if (el.kind === 'logo') {
          return (
            <g key={el.id} data-el={el.id} {...extra}>
              {logo ? (
                <image href={logo} x={el.x} y={el.y} width={el.w} height={el.h} preserveAspectRatio="xMidYMid meet" />
              ) : (
                <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="none" stroke={p.muted} strokeWidth={0.2} strokeDasharray="0.8 0.6" />
              )}
            </g>
          );
        }
        return (
          <g key={el.id} data-el={el.id} {...extra}>
            {/* Een onzichtbare, bredere strook maakt een dunne lijn makkelijk aan te klikken. */}
            {bind && <rect x={el.x} y={el.y - 1} width={el.w} height={2} fill="transparent" />}
            <line x1={el.x} y1={el.y} x2={el.x + el.w} y2={el.y} stroke={p.border} strokeWidth={0.25} />
          </g>
        );
      })}
      {overlay}
    </svg>
  );
});

export default LabelArt;
