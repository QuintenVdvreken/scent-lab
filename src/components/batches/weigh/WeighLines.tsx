import { Button, Drawer, Input, cx } from '@/components/ui';

export interface SheetLine {
  id: string;
  name: string;
  status: 'open' | 'done' | 'skipped';
  statusText: string;
  target: string;
  actual: string;
  delta: string;
  deltaTone: 'ok' | 'warn' | 'over' | null;
  lot: string;
  tol: number | null;
  /** "Top up +0,023 g" na een herschaling. */
  topUp: string | null;
}

const ICON = { open: '○', done: '✓', skipped: '–' } as const;
const TONE = { ok: 'text-success-ink', warn: 'text-warn-ink', over: 'text-danger' } as const;

/** Alle regels in een paneel: springen, lot, eigen marge per regel en bijvullen na een herschaling. */
export default function WeighLines({
  open,
  onClose,
  title,
  lines,
  mixed = null,
  current,
  showLots,
  L,
  onJump,
  onTopUp,
  onLot,
  onLotDone,
  onTol,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  lines: SheetLine[];
  /** Wat al in het mengsel zit, alleen om te lezen. */
  mixed?: { title: string; rows: { id: string; name: string; g: string }[] } | null;
  current: string;
  showLots: boolean;
  L: Record<string, string>;
  onJump: (id: string) => void;
  onTopUp: (id: string) => void;
  onLot: (id: string, lot: string) => void;
  onLotDone: () => void;
  onTol: (id: string, pct: number | null) => void;
}) {
  return (
    <Drawer open={open} onClose={onClose} title={title} size="md" bodyClassName="p-0">
      {mixed && (
        <div className="border-b border-line bg-fill/40 px-5 py-3 text-sm text-muted">
          <p className="m-0 mb-1 font-medium">{mixed.title}</p>
          <ul className="m-0 list-none p-0">
            {mixed.rows.map((row) => (
              <li key={row.id} className="flex justify-between gap-3">
                <span className="truncate">{row.name}</span>
                <span className="font-mono tabular-nums">{row.g}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="m-0 list-none p-0">
        {lines.map((line) => (
          <li key={line.id} className={cx('border-b border-line px-5 py-3 last:border-0', line.id === current && 'bg-tint')}>
            <button type="button" className="press flex w-full items-start justify-between gap-3 rounded-control text-left" onClick={() => onJump(line.id)}>
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{line.name}</span>
                <span className="block text-xs text-muted">
                  <span aria-hidden="true">{ICON[line.status]} </span>
                  {line.statusText}
                </span>
              </span>
              <span className="shrink-0 text-right font-mono text-sm tabular-nums">
                <span className="block text-muted">{line.target}</span>
                <span className="block text-ink">{line.actual}</span>
                {line.delta && <span className={cx('block text-xs', line.deltaTone && TONE[line.deltaTone])}>{line.delta}</span>}
              </span>
            </button>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {showLots && (
                <label className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <span className="sr-only">{line.name}: </span>
                  {L.bLot}
                  <Input
                    data-weigh-field=""
                    value={line.lot}
                    maxLength={60}
                    placeholder="—"
                    onChange={(event) => onLot(line.id, event.target.value)}
                    onBlur={onLotDone}
                    className="!h-7 !w-28 font-mono text-xs"
                  />
                </label>
              )}
              <label className="inline-flex items-center gap-1.5 text-xs text-muted">
                <span className="sr-only">{line.name}: </span>
                {L.hTolOverride}
                <Input
                  key={`${line.id}:${line.tol ?? ''}`}
                  data-weigh-field=""
                  inputMode="decimal"
                  defaultValue={line.tol == null ? '' : String(line.tol)}
                  placeholder="—"
                  onBlur={(event) => {
                    const text = event.target.value.trim().replace(',', '.');
                    const pct = Number(text);
                    if (!text) onTol(line.id, null);
                    else if (Number.isFinite(pct) && pct >= 0.1 && pct <= 50) onTol(line.id, pct);
                    else event.target.value = line.tol == null ? '' : String(line.tol);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                  className="!h-7 !w-16 font-mono text-xs"
                />
              </label>
              {/* Bijvullen kan bij elke tarra: cumulatief als aflezing (giet tot het totaal plus de bijvulling, C1). */}
              {line.topUp && (
                <Button size="sm" variant="secondary" onClick={() => onTopUp(line.id)}>
                  {line.topUp}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}
