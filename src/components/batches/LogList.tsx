'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/common/useToast';
import { deleteMix, restoreMix } from '@/app/actions/perfumes';
import { Button, ButtonLink, Empty, listCard } from '@/components/ui';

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
      <div className={listCard}>
        {shown.map((row) => (
          <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line px-4 py-2 last:border-0">
            <div className="min-w-0">
              <strong>{row.name}</strong>
              <small className="block text-muted">
                {row.items.map((item) => `${item.sprays}× ${names[item.perfume_id] ?? '?'}`).join(' + ')},{' '}
                {new Date(row.created_at).toLocaleDateString(locale === 'nl' ? 'nl-BE' : 'en-GB')}
              </small>
            </div>
            <div className="flex gap-2">
              <ButtonLink href={`/app/mixlab?mix=${row.id}`} size="sm">
                {L.openInLab}
              </ButtonLink>
              <Button size="sm" variant="danger" onClick={() => remove(row)}>
                {L.del}
              </Button>
            </div>
          </div>
        ))}
      </div>
      {node}
    </>
  );
}
