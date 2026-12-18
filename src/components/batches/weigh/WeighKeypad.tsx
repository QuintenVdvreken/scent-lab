import { Delete } from 'lucide-react';
import { cx } from '@/components/ui';

/** Cijfertoetsen in de pagina op een aanraakscherm (geen schermtoetsenbord dat de knoppen bedekt). Toetsen 64 px hoog. */
export default function WeighKeypad({ decimal, onKey, onDelete, label, deleteLabel }: { decimal: string; onKey: (key: string) => void; onDelete: () => void; label: string; deleteLabel: string }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', decimal, '0'];
  const key = 'press h-16 rounded-control bg-fill font-mono text-xl font-semibold text-ink tabular-nums';
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2">
      {keys.map((k) => (
        <button key={k} type="button" className={key} onClick={() => onKey(k)}>
          {k}
        </button>
      ))}
      <button type="button" className={cx(key, 'grid place-items-center')} onClick={onDelete} aria-label={deleteLabel}>
        <Delete className="size-6" aria-hidden="true" />
      </button>
    </div>
  );
}
