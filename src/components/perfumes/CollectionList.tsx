'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BottleSvg } from '@/components/ui/Beaker';
import { useToast } from '@/components/common/useToast';
import { deletePerfume, restorePerfume } from '@/app/actions/perfumes';
import type { PerfumeRow } from '@/lib/types';
import { Button, ButtonLink, Empty, Input, Pill, Segmented, listCard } from '@/components/ui';

export default function CollectionList({ rows, L }: { rows: PerfumeRow[]; L: Record<string, string> }) {
  const { flash, node } = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<'main' | 'test'>('main');
  const [query, setQuery] = useState('');

  const shown = rows.filter(
    (row) =>
      !hidden.has(row.id) &&
      row.is_tester === (tab === 'test') &&
      (!query || `${row.name} ${row.house}`.toLowerCase().includes(query.toLowerCase())),
  );

  const unhide = (id: string) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  const remove = async (row: PerfumeRow) => {
    setHidden((current) => new Set(current).add(row.id));
    const result = await deletePerfume(row.id);
    if (!result.ok) {
      unhide(row.id);
      flash(L.errSave);
      return;
    }
    flash(L.deleted.replace('{name}', row.name), {
      label: L.undoAction,
      run: async () => {
        await restorePerfume(row);
        unhide(row.id);
      },
    });
  };

  return (
    <>
      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'main', label: L.tabCollection },
              { value: 'test', label: L.tabTesters },
            ]}
          />
          <div>
            <label className="sr-only" htmlFor="cq">{L.searchPerfume}</label>
            <Input
              id="cq"
              type="text"
              placeholder={L.searchPerfume}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-[240px] max-sm:min-w-0"
            />
          </div>
        </div>
      )}

      {shown.length ? (
        <div className={listCard}>
          {shown.map((row) => (
            <div key={row.id} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-4 border-b border-line px-4 py-2 last:border-0">
              <span className="w-[26px]">
                <BottleSvg color={row.color} seed={row.id} />
              </span>
              <div className="min-w-0">
                <strong className="inline-flex items-center gap-2">
                  {row.name}
                  {row.note_check && <Pill>{L.checkName}</Pill>}
                </strong>
                <small className="block text-muted">{row.house}</small>
              </div>
              <div className="flex gap-2">
                <ButtonLink href={`/app/collection/edit/${row.id}`} size="sm">
                  {L.edit}
                </ButtonLink>
                <Button size="sm" variant="danger" onClick={() => remove(row)}>
                  {L.del}
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty>
          <p>{rows.length ? L.noResults : L.emptyShelf}</p>
          {!rows.length && (
            <ButtonLink href="/app/collection/edit/new" variant="primary" className="mt-3">
              {L.addPerfume}
            </ButtonLink>
          )}
        </Empty>
      )}
      {node}
    </>
  );
}
