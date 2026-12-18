import { cx } from '@/components/ui';

/**
 * Meter onder het doel: groen binnen de marge, oranje tot drie keer, rood daarbuiten. De stip schuift alleen
 * met transform. De status staat ook in woorden in het invoervak, dus dit is extra (aria-hidden).
 */
export default function ToleranceMeter({ target, actual, tol, labels, compact = false }: { target: number; actual: number | null; tol: number; labels: [string, string, string]; compact?: boolean }) {
  const range = 4 * tol;
  const pos = actual == null ? null : Math.max(-1, Math.min(1, (actual - target) / range));
  const off = pos != null && Math.abs(pos) >= 1;
  return (
    <div aria-hidden="true" data-testid="tolerance-meter">
      <div className="relative h-2 overflow-hidden rounded-full bg-danger/15">
        <div className="absolute inset-y-0 left-[12.5%] right-[12.5%] bg-warn/20" />
        <div className="absolute inset-y-0 left-[37.5%] right-[37.5%] bg-success/25" />
        <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
      </div>
      <div className="relative -mt-[11px] h-3.5">
        {pos != null && (
          <div className="absolute inset-0 transition-transform duration-100 ease-snappy" style={{ transform: `translateX(${50 + pos * 50}%)` }} data-pos={Math.round((50 + pos * 50) * 10) / 10}>
            <span className={cx('absolute top-0 left-0 grid size-3.5 -translate-x-1/2 place-items-center rounded-full text-2xs leading-none', off ? 'text-danger' : 'bg-ink')}>
              {off ? (pos! > 0 ? '▶' : '◀') : null}
            </span>
          </div>
        )}
      </div>
      {/* Telefoon: onder 700 px hoogte geen labels (de status in woorden zegt het al). */}
      <div className={cx('mt-1 flex justify-between text-2xs text-muted', compact && '[@media(max-height:699.98px)]:hidden')}>
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
        <span>{labels[2]}</span>
      </div>
    </div>
  );
}
