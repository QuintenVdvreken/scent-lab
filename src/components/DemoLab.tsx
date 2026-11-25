'use client';
import { useState } from 'react';
import { blendMix, type Perfume } from '@/lib/calc/blend';
import { Beaker, BottleSvg } from './Beaker';
const DEMO: Perfume[] = [
  { id: 'a', name: 'Cedar Smoke', house: 'Demo', color: '#C9873A', profile: [2, 0, 1, 5, 4, 3], projection: 3, longevity: 4, pyramid: { top: ['Bergamot', 'Pink pepper'], heart: ['Cedar', 'Cardamom'], base: ['Vetiver', 'Amber'] } },
  { id: 'b', name: 'Citrus Veil', house: 'Demo', color: '#E8C547', profile: [5, 3, 1, 1, 1, 2], projection: 2, longevity: 2, pyramid: { top: ['Lemon', 'Bergamot'], heart: ['Neroli'], base: ['White musk'] } },
  { id: 'c', name: 'Ocean Glass', house: 'Demo', color: '#3F8FB8', profile: [5, 1, 0, 2, 1, 3], projection: 3, longevity: 3, pyramid: { top: ['Sea notes', 'Mint'], heart: ['Sage'], base: ['Ambroxan'] } },
  { id: 'd', name: 'Vanilla Dust', house: 'Demo', color: '#D98BA6', profile: [0, 2, 5, 1, 2, 4], projection: 4, longevity: 5, pyramid: { top: ['Pear'], heart: ['Tonka bean'], base: ['Vanilla', 'Musk'] } },
  { id: 'e', name: 'Green Tea', house: 'Demo', color: '#6B9E5B', profile: [4, 2, 1, 2, 2, 2], projection: 2, longevity: 3, pyramid: { top: ['Green tea', 'Lemon'], heart: ['Jasmine'], base: ['Cedar'] } },
  { id: 'f', name: 'Amber Night', house: 'Demo', color: '#8A62B5', profile: [0, 1, 4, 3, 4, 5], projection: 5, longevity: 5, pyramid: { top: ['Saffron'], heart: ['Rose', 'Cardamom'], base: ['Amber', 'Oud'] } },
];
export default function DemoLab({ L, axes }: { L: Record<string, string>; axes: string[] }) {
  const [mix, setMix] = useState<Record<string, number>>({ a: 3, b: 2 });
  const [pulse, setPulse] = useState(0);
  const total = Object.values(mix).reduce((a, b) => a + b, 0);
  const b = blendMix(DEMO.map((p) => ({ perfume: p, sprays: mix[p.id] ?? 0 })));
  const lead = b && [...b.lines].sort((x, z) => z.dominance - x.dominance)[0];
  const add = (id: string) => { if (total < 12) { setMix((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 })); setPulse((p) => p + 1); } };
  return (
    <div className="bench">
      <div className="rack" role="group" aria-label={L.demoTitle}>
        {DEMO.map((p) => (
          <button key={p.id} className={`bt${mix[p.id] ? ' on' : ''}`} style={{ '--c': p.color } as React.CSSProperties} onClick={() => add(p.id)} aria-label={`${p.name}, +1 ${L.sprays}`}>
            {mix[p.id] ? <span className="bdg">{mix[p.id]}</span> : null}<BottleSvg color={p.color} seed={p.id} /><span className="bl">{p.name}</span>
          </button>
        ))}
      </div>
      <div className="demo">
        <div className="demo-main">
          <Beaker layers={DEMO.map((p) => ({ id: p.id, color: p.color, n: mix[p.id] ?? 0 }))} label={`${total} / 12 ${L.sprays}`} pulse={pulse} />
          <div aria-live="polite">
            {b && lead ? <>
              <h3>{L.mainly} {axes[b.topAxes[0]]}, {L.withA} {axes[b.topAxes[1]]} {L.side}</h3>
              {b.lines.length > 1 && <p className="slate" style={{ margin: '4px 0 16px' }}>{lead.perfume.name} {L.dominant} {Math.round(lead.dominance * 100)}%</p>}
              <div className="meter"><span>{L.projection}</span><i><b style={{ width: `${(b.projection / 5) * 100}%` }} /></i></div>
              <div className="meter"><span>{L.longevity}</span><i><b style={{ width: `${(b.longevity / 5) * 100}%` }} /></i></div>
              <p className="slate" style={{ fontSize: '.9rem' }}>{total} / 12 {L.sprays} <button className="btn quiet sm" onClick={() => setMix({})}>{L.reset}</button></p>
            </> : <p className="slate">{L.demoEmpty}</p>}
          </div>
        </div>
        <div>
          <h3 style={{ marginBottom: 12 }}>{L.notes}</h3>
          {(['top', 'heart', 'base'] as const).map((tier, i) => (
            <div key={tier} className={`tier${i < 2 ? ` t${i}` : ''}`}><small>{L[tier === 'top' ? 'noteTop' : tier === 'heart' ? 'noteHeart' : 'noteBase']}</small>
              {b?.notes[tier].map((n) => <span key={n.note} className="note" style={{ borderColor: DEMO.find((p) => p.id === n.perfumeIds[0])!.color, fontSize: `${0.88 + Math.min(n.weight, 1) * 0.35}rem` }}>{n.note}</span>)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
