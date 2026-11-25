'use client';
import { useId, type CSSProperties } from 'react';
export interface Layer { id: string; color: string; n: number }
const H = 290, BOT = 330;
/** Alle parfums blijven gerenderd (ook met 0 sprays), zodat elke laag soepel kan groeien en krimpen. */
export function Beaker({ layers, max = 12, label, pulse }: { layers: Layer[]; max?: number; label: string; pulse?: number }) {
  const uid = useId().replace(/:/g, '');
  let y = BOT;
  const total = layers.reduce((a, l) => a + l.n, 0);
  return (
    <div className={`beaker${pulse ? ' pulse' : ''}`} key={pulse}>
      <svg viewBox="0 0 240 360" role="img" aria-label={label}>
        <defs>
          <clipPath id={`cp${uid}`}><path d="M54 30V300Q54 328 82 328H158Q186 328 186 300V30Z" /></clipPath>
          <linearGradient id={`sh${uid}`} x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity=".34" /><stop offset=".35" stopColor="#fff" stopOpacity=".04" /><stop offset="1" stopColor="#000" stopOpacity=".1" /></linearGradient>
        </defs>
        <ellipse cx="120" cy="338" rx="78" ry="7" fill="currentColor" opacity=".12" />
        <g clipPath={`url(#cp${uid})`}>
          {layers.map((l) => { const h = (l.n / max) * H; y -= h; return <rect key={l.id} className="layer" x="44" width="152" fill={l.color} style={{ y: `${y}px`, height: `${h + 0.5}px` } as CSSProperties} />; })}
          <ellipse className="men" cx="120" rx="76" ry="5" fill="#fff" opacity={total ? 0.3 : 0} style={{ cy: `${y}px` } as CSSProperties} />
          <rect x="44" y="30" width="152" height="300" fill={`url(#sh${uid})`} />
        </g>
        <path className="glass" d="M44 18H196M50 18V300Q50 332 82 332H158Q190 332 190 300V18" />
        {[3, 6, 9, 12].map((k) => <g key={k}><line x1="190" x2="198" y1={BOT - (k / max) * H} y2={BOT - (k / max) * H} stroke="currentColor" opacity=".5" /><text x="204" y={BOT - (k / max) * H + 4} fontSize="11" fill="currentColor" opacity=".6">{k}</text></g>)}
      </svg>
    </div>
  );
}
export function bottleVariant(seed: string) { return [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 3; }
export function BottleSvg({ color, seed }: { color: string; seed: string }) {
  const k = bottleVariant(seed);
  const body = [<rect key="b" x="8" y="40" width="44" height="64" rx="7" />, <rect key="b" x="14" y="34" width="32" height="70" rx="5" />, <path key="b" d="M30 40C12 40 6 60 6 76c0 16 10 28 24 28s24-12 24-28C54 60 48 40 30 40Z" />][k];
  const cap = [<rect key="c" x="21" y="12" width="18" height="26" rx="3" />, <rect key="c" x="19" y="8" width="22" height="26" rx="2" />, <rect key="c" x="22" y="14" width="16" height="24" rx="8" />][k];
  const id = `bt${seed.replace(/[^a-z0-9]/gi, '')}`;
  return (
    <svg viewBox="0 0 60 112" aria-hidden="true">
      <defs><clipPath id={id}>{body}</clipPath></defs>
      <g clipPath={`url(#${id})`}><rect x="0" y="40" width="60" height="70" fill="#fff" opacity=".35" /><rect x="0" y="54" width="60" height="60" fill={color} /></g>
      <g fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.2">{body}</g>
      <rect x="13" y="48" width="3" height="46" rx="1.5" fill="#fff" opacity=".5" /><rect x="17" y="68" width="26" height="16" rx="2" fill="#fff" opacity=".9" /><rect x="21" y="73" width="18" height="2" fill="#16232B" opacity=".5" />
      <g fill="#1d2a31" stroke="#fff" strokeOpacity=".25">{cap}</g>
    </svg>
  );
}
