'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/common/useToast';
import { deleteMix, restoreMix } from '@/app/actions/perfumes';
import { Trash2 } from 'lucide-react';
import { ButtonLink, Empty, cx, listCard } from '@/components/ui';

export interface MixRow {
  id: string;
  name: string;
  items: { perfume_id: string; sprays: number }[];
  dominant: string | null;
  created_at: string;
}

export default function LogList({
  rows,
  names,
  L,
  locale,
}: {
  rows: MixRow[];
  names: Record<string, string>;
  L: Record<string, string>;
  locale: string;
}) {
  const { flash, node } = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const unhide = (id: string) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  const remove = async (row: MixRow) => {
    setHidden((current) => new Set(current).add(row.id));
    if (!(await deleteMix(row.id)).ok) {
      unhide(row.id);
      flash(L.errSave);
      return;
    }
    flash(L.mixDeleted.replace('{name}', row.name), {
      label: L.undoAction,
      run: async () => {
        await restoreMix({ id: row.id, name: row.name, items: row.items, dominant: row.dominant });
        unhide(row.id);
      },
    });
  };

  const shown = rows.filter((row) => !hidden.has(row.id));

  if (!shown.length) {
    return (
      <Empty>
        <p>{L.logEmpty}</p>
        <ButtonLink href="/app/mixlab" variant="primary" className="mt-3">
          {L.mixlab}
        </ButtonLink>
      </Empty>
    );
  }

  return (
    <>
      <ul className={cx(listCard, 'm-0 list-none bg-solid p-0 shadow-soft')}>
        {shown.map((row) => (
          <li key={row.id} className="group grid animate-enter grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line px-5 py-3 last:border-0">
            <Link href={`/app/mixlab?mix=${row.id}`} className="min-w-0 text-ink no-underline hover:no-underline">
              <span className="flex items-baseline justify-between gap-3">
                <strong className="font-semibold group-hover:text-accent-ink">{row.name}</strong>
                <time className="shrink-0 text-[12px] text-muted tabular-nums">
                  {new Date(row.created_at).toLocaleDateString(locale === 'nl' ? 'nl-BE' : 'en-GB', { day: 'numeric', month: 'short' })}
                </time>
              </span>
              <small className="mt-0.5 block truncate text-[12.5px] text-muted">
                {row.items.map((item) => `${item.sprays}× ${names[item.perfume_id] ?? '?'}`).join(' + ')}
              </small>
            </Link>
            <button
              type="button"
              onClick={() => remove(row)}
              aria-label={`${L.del} ${row.name}`}
              title={L.del}
              className="grid size-8 place-items-center rounded-full text-muted opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-fill hover:text-danger focus-visible:opacity-100 max-sm:opacity-100"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {node}
    </>
  );
}
