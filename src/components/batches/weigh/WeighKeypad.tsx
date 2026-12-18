import type { ReactNode } from 'react';
import { Delete } from 'lucide-react';
import { cx } from '@/components/ui';

/**
 * Cijfertoetsen in de pagina op een aanraakscherm (geen schermtoetsenbord dat de knoppen bedekt). Toetsen 64 px hoog.
 * `compact` (telefoon, R1-D2): een rekenmachine met vier kolommen. De vierde kolom heeft ⌫ en daaronder Bevestigen
 * over drie rijen (`confirm`, geplaatst door WeighEntry). Op een scherm lager dan 760 px zijn de cijfers 52 px hoog.
 */
export default function WeighKeypad({
  decimal,
  onKey,
  onDelete,
  label,
  deleteLabel,
  compact = false,
  confirm,
}: {
  decimal: string;
  onKey: (key: string) => void;
  onDelete: () => void;
  label: string;
  deleteLabel: string;
  compact?: boolean;
  confirm?: ReactNode;
}) {
  const key = cx('press rounded-control bg-fill font-mono text-xl font-semibold text-ink tabular-nums', compact ? 'h-16 [@media(max-height:759.98px)]:h-13' : 'h-16');
  const digit = (k: string, extra?: string) => (
    <button key={k} type="button" className={cx(key, extra)} onClick={() => onKey(k)}>
      {k}
    </button>
  );
  const del = (
    <button key="del" type="button" className={cx(key, 'grid place-items-center')} onClick={onDelete} aria-label={deleteLabel}>
      <Delete className="size-6" aria-hidden="true" />
    </button>
  );
  if (compact) {
    return (
      <div role="group" aria-label={label} className="grid shrink-0 grid-cols-4 gap-2" data-testid="weigh-keypad">
        {['1', '2', '3'].map((k) => digit(k))}
        {del}
        {['4', '5', '6'].map((k) => digit(k))}
        {confirm}
        {['7', '8', '9'].map((k) => digit(k))}
        {digit('0', 'col-span-2')}
        {digit(decimal)}
      </div>
    );
  }
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2" data-testid="weigh-keypad">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', decimal, '0'].map((k) => digit(k))}
      {del}
    </div>
  );
}
