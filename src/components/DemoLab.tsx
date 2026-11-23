'use client';
import { useState, type CSSProperties } from 'react';
import { blendMix, type Perfume } from '@/lib/calc/blend';
const DEMO: Perfume[] = [
  { id: 'a', name: 'Cedar Smoke', house: 'Demo', color: '#C9873A', profile: [2, 0, 1, 5, 4, 3], projection: 3, longevity: 4, pyramid: { top: ['Bergamot', 'Pink pepper'], heart: ['Cedar', 'Cardamom'], base: ['Vetiver', 'Amber'] } },
  { id: 'b', name: 'Citrus Veil', house: 'Demo', color: '#E8C547', profile: [5, 3, 1, 1, 1, 2], projection: 2, longevity: 2, pyramid: { top: ['Lemon', 'Bergamot'], heart: ['Neroli'], base: ['White musk'] } },
  { id: 'c', name: 'Ocean Glass', house: 'Demo', color: '#3F8FB8', profile: [5, 1, 0, 2, 1, 3], projection: 3, longevity: 3, pyramid: { top: ['Sea notes', 'Mint'], heart: ['Sage'], base: ['Ambroxan'] } },
  { id: 'd', name: 'Vanilla Dust', house: 'Demo', color: '#D98BA6', profile: [0, 2, 5, 1, 2, 4], projection: 4, longevity: 5, pyramid: { top: ['Pear'], heart: ['Tonka bean'], base: ['Vanilla', 'Musk'] } },
  { id: 'e', name: 'Green Tea', house: 'Demo', color: '#6B9E5B', profile: [4, 2, 1, 2, 2, 2], projection: 2, longevity: 3, pyramid: { top: ['Green tea', 'Lemon'], heart: ['Jasmine'], base: ['Cedar'] } },
  { id: 'f', name: 'Amber Night', house: 'Demo', color: '#8A62B5', profile: [0, 1, 4, 3, 4, 5], projection: 5, longevity: 5, pyramid: { top: ['Saffron'], heart: ['Rose', 'Cardamom'], base: ['Amber', 'Oud'] } },
];
const MAX = 12, H = 290, BOT = 330;
export default function DemoLab({ L, axes }: { L: Record<string, string>; axes: string[] }) {
  const [mix, setMix] = useState<Record<string, number>>({ a: 2, b: 2 });
  const total = Object.values(mix).reduce((a, b) => a + b, 0);
  const b = blendMix(DEMO.map((p) => ({ perfume: p, sprays: mix[p.id] ?? 0 })));
  let y = BOT;
  return (
    <div className="card demo">
      <div>
        <div className="shelf" role="group" aria-label={L.demoTitle}>
          {DEMO.map((p) => (
            <button key={p.id} className="bt" onClick={() => total < MAX && setMix((m) => ({ ...m, [p.id]: (m[p.id] ?? 0) + 1 }))} aria-label={`${p.name}, +1 ${L.sprays}`}>
              {mix[p.id] ? <span className="bdg">{mix[p.id]}</span> : null}
              <svg viewBox="0 0 60 100" aria-hidden="true"><rect x="10" y="38" width="40" height="58" rx="7" fill={p.color} stroke="rgba(255,255,255,.5)" /><rect x="14" y="44" width="4" height="40" rx="2" fill="rgba(255,255,255,.4)" /><rect x="20" y="10" width="20" height="26" rx="3" fill="#1a2329" /></svg>
              <span className="bl">{p.name}</span>
            </button>
          ))}
        </div>
        <div className="lab">
          <svg viewBox="0 0 240 360" role="img" aria-label={`${total} / ${MAX} ${L.sprays}`}>
            <defs><clipPath id="demoCp"><path d="M54 30V300Q54 328 82 328H158Q186 328 186 300V30Z" /></clipPath></defs>
            <g clipPath="url(#demoCp)">
              {DEMO.map((p) => { const h = ((mix[p.id] ?? 0) / MAX) * H; y -= h; return <rect key={p.id} className="layer" x="46" width="148" fill={p.color} style={{ y: `${y}px`, height: `${h + 0.5}px` } as CSSProperties} />; })}
            </g>
            <path className="glass" d="M44 18H196M50 18V300Q50 332 82 332H158Q190 332 190 300V18" />
            {[3, 6, 9, 12].map((k) => <text key={k} x="204" y={BOT - (k / MAX) * H + 4} fontSize="11" fill="currentColor" opacity=".6">{k}</text>)}
          </svg>
          <div>
            {b ? <>
              <h3>{L.mainly} {axes[b.topAxes[0]]}, {L.withA} {axes[b.topAxes[1]]} {L.side}</h3>
              {b.lines.length > 1 && <p className="muted" style={{ margin: '4px 0 12px' }}>{[...b.lines].sort((x, z) => z.dominance - x.dominance)[0].perfume.name} {L.dominant} {Math.round([...b.lines].sort((x, z) => z.dominance - x.dominance)[0].dominance * 100)}%</p>}
              <div className="meter"><span>{L.projection}</span><i><b style={{ width: `${(b.projection / 5) * 100}%` }} /></i></div>
              <div className="meter"><span>{L.longevity}</span><i><b style={{ width: `${(b.longevity / 5) * 100}%` }} /></i></div>
              <p className="muted" style={{ fontSize: '.85rem' }}>{total} / {MAX} {L.sprays} <button className="chip" onClick={() => setMix({})}>{L.reset}</button></p>
            </> : <p className="muted">{L.demoEmpty}</p>}
          </div>
        </div>
      </div>
      <div>
        <h3 style={{ marginBottom: 12 }}>{L.notes}</h3>
        {(['top', 'heart', 'base'] as const).map((tier, i) => (
          <div key={tier} className={`tier t${i}`}><small>{L[tier === 'top' ? 'noteTop' : tier === 'heart' ? 'noteHeart' : 'noteBase']}</small>
            {b?.notes[tier].map((n) => { const c = DEMO.find((p) => p.id === n.perfumeIds[0])!.color; return <span key={n.note} className="note" style={{ borderColor: c, fontSize: `${0.85 + Math.min(n.weight, 1) * 0.35}rem` }}>{n.note}</span>; })}
          </div>
        ))}
      </div>
    </div>
  );
}
