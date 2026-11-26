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
export function bottleVariant(seed: string) { return [...seed].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 3; }
/** Parfumflesje met glas, vloeistof, etiket en dop. Drie vormen, gekozen op basis van de id. */
export function BottleSvg({ color, seed }: { color: string; seed: string }) {
  const k = bottleVariant(seed);
  const id = `bt${seed.replace(/[^a-z0-9]/gi, '')}`;
  const body = [<rect key="b" x="7" y="34" width="46" height="72" rx="10" />, <rect key="b" x="13" y="28" width="34" height="78" rx="7" />, <path key="b" d="M30 38C11 38 4 58 4 76c0 18 11 30 26 30s26-12 26-30C56 58 49 38 30 38Z" />][k];
  const neck = [<rect key="n" x="23" y="26" width="14" height="10" />, <rect key="n" x="24" y="22" width="12" height="8" />, <rect key="n" x="24" y="28" width="12" height="12" />][k];
  const cap = [<rect key="c" x="19" y="6" width="22" height="22" rx="5" />, <rect key="c" x="20" y="4" width="20" height="20" rx="3" />, <rect key="c" x="21" y="8" width="18" height="22" rx="9" />][k];
  return (
    <svg viewBox="0 0 60 112" aria-hidden="true">
      <defs>
        <clipPath id={id}>{body}</clipPath>
        <linearGradient id={`${id}g`} x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".16" /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" x2="1"><stop offset="0" stopColor="#4a5560" /><stop offset=".5" stopColor="#222a31" /><stop offset="1" stopColor="#12171b" /></linearGradient>
      </defs>
      <g clipPath={`url(#${id})`}><rect x="0" y="30" width="60" height="80" fill="#fff" opacity=".28" /><rect x="0" y="52" width="60" height="60" fill={color} /><rect x="0" y="52" width="60" height="4" fill="#fff" opacity=".35" /><rect x="0" y="30" width="60" height="80" fill={`url(#${id}g)`} /></g>
      <g fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.1">{body}</g>
      <g fill="#cfd6db" opacity=".9">{neck}</g>
      <rect x="15" y="44" width="2.5" height="48" rx="1.2" fill="#fff" opacity=".6" />
      <rect x="19" y="66" width="22" height="15" rx="2" fill="#fff" opacity=".92" /><rect x="22" y="70" width="16" height="1.6" fill="#16232B" opacity=".5" /><rect x="22" y="74" width="10" height="1.6" fill="#16232B" opacity=".3" />
      <g fill={`url(#${id}c)`}>{cap}</g>
    </svg>
  );
}
