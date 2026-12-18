import { round } from '@/lib/formulas/calc';
import type { IfraStatus } from '@/lib/ifra/check';
import { cx } from '@/components/ui';

export default function TelemetryBar({
  label,
  share,
  suffix,
  color,
}: {
  label: string;
  share: number;
  suffix: string;
  color?: string;
}) {
  return (
    <div className="my-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-xs">
      <span className="truncate font-medium text-ink">{label}</span>
      <span className="font-mono text-2xs text-muted tabular-nums">{suffix}</span>
      <div className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-fill">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{ width: `${Math.min(100, Math.max(0, share))}%`, background: color ?? 'var(--blue)' }}
        />
      </div>
    </div>
  );
}

/** Teken en kleur per IFRA-status, gedeeld met de formuleregels. */
export const IFRA_STATUS_ICON: Record<IfraStatus, string> = {
  ok: '✓',
  warn: '!',
  over: '✕',
  unknown: '?',
  spec: 'S',
  none: '–',
};

export const IFRA_STATUS_CLS: Record<IfraStatus, string> = {
  ok: 'bg-success/15 text-success-ink',
  warn: 'bg-warn/20 text-warn-ink',
  over: 'bg-danger/15 text-danger',
  /* Niet gecontroleerd is nooit groen en nooit grijs-neutraal: waarschuwingstint. */
  unknown: 'bg-warn/20 text-warn-ink',
  spec: 'bg-fill text-ink',
  none: 'bg-fill text-muted',
};
