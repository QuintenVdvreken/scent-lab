'use client';

import { useState, type CSSProperties } from 'react';
import { blendMix, type Perfume } from '@/lib/perfumes/blend';
import { Beaker, BottleSvg } from '@/components/ui/Beaker';
import { Button, cx } from '@/components/ui';

const DEMO: Perfume[] = [
  { id: 'a', name: 'Cedar Smoke', house: 'Demo', color: '#C9873A', profile: [2, 0, 1, 5, 4, 3], projection: 3, longevity: 4, pyramid: { top: ['Bergamot', 'Pink pepper'], heart: ['Cedar', 'Cardamom'], base: ['Vetiver', 'Amber'] } },
  { id: 'b', name: 'Citrus Veil', house: 'Demo', color: '#E8C547', profile: [5, 3, 1, 1, 1, 2], projection: 2, longevity: 2, pyramid: { top: ['Lemon', 'Bergamot'], heart: ['Neroli'], base: ['White musk'] } },
  { id: 'c', name: 'Ocean Glass', house: 'Demo', color: '#3F8FB8', profile: [5, 1, 0, 2, 1, 3], projection: 3, longevity: 3, pyramid: { top: ['Sea notes', 'Mint'], heart: ['Sage'], base: ['Ambroxan'] } },
  { id: 'd', name: 'Vanilla Dust', house: 'Demo', color: '#D98BA6', profile: [0, 2, 5, 1, 2, 4], projection: 4, longevity: 5, pyramid: { top: ['Pear'], heart: ['Tonka bean'], base: ['Vanilla', 'Musk'] } },
  { id: 'e', name: 'Green Tea', house: 'Demo', color: '#6B9E5B', profile: [4, 2, 1, 2, 2, 2], projection: 2, longevity: 3, pyramid: { top: ['Green tea', 'Lemon'], heart: ['Jasmine'], base: ['Cedar'] } },
  { id: 'f', name: 'Amber Night', house: 'Demo', color: '#8A62B5', profile: [0, 1, 4, 3, 4, 5], projection: 5, longevity: 5, pyramid: { top: ['Saffron'], heart: ['Rose', 'Cardamom'], base: ['Amber', 'Oud'] } },
];

const TIERS = [
  ['top', 'noteTop'],
  ['heart', 'noteHeart'],
  ['base', 'noteBase'],
] as const;

export default function DemoLab({ L, axes }: { L: Record<string, string>; axes: string[] }) {
  const [mix, setMix] = useState<Record<string, number>>({ a: 3, b: 2 });
  const [pulse, setPulse] = useState(0);
  const total = Object.values(mix).reduce((sum, n) => sum + n, 0);
  const blend = blendMix(DEMO.map((perfume) => ({ perfume, sprays: mix[perfume.id] ?? 0 })));
  const lead = blend && [...blend.lines].sort((a, b) => b.dominance - a.dominance)[0];

  const add = (id: string) => {
    if (total >= 12) return;
    setMix((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
    setPulse((value) => value + 1);
  };

  return (
    <div className="rounded-shell border border-line bg-surface px-5 pt-4 pb-5 shadow-lift backdrop-blur-xl">
      <div
        className="flex gap-0.5 overflow-x-auto border-b border-line px-1 pt-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label={L.demoTitle}
      >
        {DEMO.map((perfume) => (
          <button
            key={perfume.id}
            className={cx(
              'relative flex w-[84px] shrink-0 flex-col items-center pb-2 transition-transform duration-300 hover:-translate-y-1 active:scale-[.97]',
            )}
            style={{ '--c': perfume.color } as CSSProperties}
            onClick={() => add(perfume.id)}
            aria-label={`${perfume.name}, +1 ${L.sprays}`}
          >
            {mix[perfume.id] ? (
              <span className="absolute top-0 right-2.5 min-w-5 animate-pop rounded-full bg-accent text-center text-[11px] leading-5 font-semibold text-white">
                {mix[perfume.id]}
              </span>
            ) : null}
            <span className={cx('w-[52px] [filter:drop-shadow(0_5px_4px_rgba(0,0,0,.2))]', mix[perfume.id] ? '[filter:drop-shadow(0_0_9px_var(--c))]' : undefined)}>
              <BottleSvg color={perfume.color} seed={perfume.id} />
            </span>
            <span className="mt-1 line-clamp-2 max-w-[74px] text-center text-[12px] leading-tight">{perfume.name}</span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-8 pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,.85fr)]">
        <div className="grid items-center gap-5 pt-1 min-[520px]:grid-cols-[minmax(130px,180px)_1fr]">
          <Beaker layers={DEMO.map((p) => ({ id: p.id, color: p.color, n: mix[p.id] ?? 0 }))} label={`${total} / 12 ${L.sprays}`} pulse={pulse} />
          <div aria-live="polite">
            {blend && lead ? (
              <>
                <h3>
                  {L.mainly} {axes[blend.topAxes[0]]}, {L.withA} {axes[blend.topAxes[1]]} {L.side}
                </h3>
                {blend.lines.length > 1 && (
                  <p className="mt-1 mb-4 text-muted">
                    {lead.perfume.name} {L.dominant} {Math.round(lead.dominance * 100)}%
                  </p>
                )}
                {[
                  [L.projection, blend.projection],
                  [L.longevity, blend.longevity],
                ].map(([title, value]) => (
                  <div key={String(title)} className="my-2 grid grid-cols-[96px_1fr] items-center gap-3 text-[13px]">
                    <span>{title}</span>
                    <i className="relative block h-1.5 overflow-hidden rounded-[3px] bg-fill">
                      <b
                        className="absolute inset-y-0 left-0 rounded-[3px] bg-[linear-gradient(90deg,var(--blue),#5E5CE6)] transition-[width] duration-300"
                        style={{ width: `${(Number(value) / 5) * 100}%` }}
                      />
                    </i>
                  </div>
                ))}
                <p className="text-[13px] text-muted">
                  {total} / 12 {L.sprays}{' '}
                  <Button variant="quiet" size="sm" onClick={() => setMix({})}>
                    {L.reset}
                  </Button>
                </p>
              </>
            ) : (
              <p className="text-muted">{L.demoEmpty}</p>
            )}
          </div>
        </div>

        <div>
          <h3 className="mb-3">{L.notes}</h3>
          {TIERS.map(([tier, key], index) => (
            <div
              key={tier}
              className={cx('mx-auto mb-2 rounded-card bg-fill px-3 py-2', index === 0 && 'w-2/3', index === 1 && 'w-5/6')}
            >
              <small className="block text-[12px] font-medium text-muted">{L[key]}</small>
              {blend?.notes[tier].map((note) => (
                <span
                  key={note.note}
                  className="mr-1 inline-block rounded-full border-[1.5px] bg-solid px-3 leading-[1.7] transition-[opacity,font-size] duration-300"
                  style={{
                    borderColor: DEMO.find((p) => p.id === note.perfumeIds[0])?.color,
                    fontSize: `${0.88 + Math.min(note.weight, 1) * 0.35}rem`,
                  }}
                >
                  {note.note}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
