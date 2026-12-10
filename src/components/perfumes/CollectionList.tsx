'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BottleSvg } from '@/components/ui/Beaker';
import { useToast } from '@/components/common/useToast';
import { deletePerfume, restorePerfume } from '@/app/actions/perfumes';
import type { PerfumeRow } from '@/lib/types';
import { Trash2 } from 'lucide-react';
import { ButtonLink, Empty, Input, Pill, Segmented } from '@/components/ui';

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
        <ul className="m-0 grid list-none gap-3 p-0 [grid-template-columns:repeat(auto-fill,minmax(176px,1fr))]">
          {shown.map((row) => {
            const notes = [...(row.pyramid?.top ?? []), ...(row.pyramid?.heart ?? []), ...(row.pyramid?.base ?? [])].slice(0, 3);
            return (
              <li key={row.id} className="group relative animate-enter">
                <Link
                  href={`/app/collection/edit/${row.id}`}
                  className="flex h-full flex-col items-center gap-3 rounded-card border border-line bg-solid px-4 pt-6 pb-4 text-center text-ink no-underline shadow-soft transition-[box-shadow,border-color] duration-300 hover:border-accent/30 hover:no-underline hover:shadow-lift focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span
                    className="grid h-[92px] w-full place-items-center rounded-[10px]"
                    style={{ background: `color-mix(in srgb, ${row.color} 14%, transparent)` }}
                  >
                    <span className="block w-[38px] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:-translate-y-1">
                      <BottleSvg color={row.color} seed={row.id} />
                    </span>
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-[14px] leading-snug font-semibold">{row.name}</strong>
                    <small className="block text-[12.5px] text-muted">{row.house}</small>
                  </span>
                  {notes.length > 0 && <span className="mt-auto line-clamp-1 text-[12px] text-muted capitalize">{notes.join(', ')}</span>}
                  {row.note_check && <Pill>{L.checkName}</Pill>}
                </Link>
                <button
                  type="button"
                  onClick={() => remove(row)}
                  aria-label={`${L.del} ${row.name}`}
                  title={L.del}
                  className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-solid/90 text-muted opacity-0 shadow-soft transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:text-danger focus-visible:opacity-100 max-sm:opacity-100"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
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
