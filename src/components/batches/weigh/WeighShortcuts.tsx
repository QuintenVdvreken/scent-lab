import { X } from 'lucide-react';

const kbd = 'inline-flex min-w-6 justify-center rounded-sm bg-fill px-1.5 py-px font-sans text-2xs font-medium text-ink';

/**
 * De sneltoetsen van de weegmodus (`?`, ook met Shift): een zwevend lijstje boven de inhoud, geen venster.
 * Esc of `?` sluit het weer; de toetsen zelf blijven gewoon werken terwijl het open staat.
 */
export default function WeighShortcuts({
  id,
  title,
  rows,
  note,
  closeLabel,
  onClose,
}: {
  id: string;
  title: string;
  rows: { keys: string[]; text: string }[];
  /** Korte regel onder de lijst (letters alleen met een leeg veld). */
  note: string;
  closeLabel: string;
  onClose: () => void;
}) {
  return (
    <section id={id} aria-label={title} className="card popover absolute top-full right-0 z-10 mt-2 w-[min(22rem,calc(100vw-2rem))] animate-pop-in rounded-card p-4 text-sm">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="m-0 text-md font-semibold text-ink">{title}</h2>
        <button type="button" onClick={onClose} aria-label={closeLabel} className="press -mr-1.5 grid size-8 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
        {rows.map((row) => (
          <div key={row.text} className="contents">
            <dt className="flex gap-1">
              {row.keys.map((key) => (
                <kbd key={key} className={kbd}>
                  {key}
                </kbd>
              ))}
            </dt>
            <dd className="m-0 text-muted">{row.text}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 mt-3 text-xs text-muted">{note}</p>
    </section>
  );
}
