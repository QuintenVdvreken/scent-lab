'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Search } from 'lucide-react';
import { AccordStrip, type AccordShare } from '@/components/atelier/AccordStrip';
import { Input, Select, cx } from '@/components/ui';

export interface IdeaCard {
  id: string;
  name: string;
  code: string;
  status: string;
  statusLabel: string;
  version: number;
  notes: number;
  batches: number;
  share: AccordShare;
  createdAt: string;
  editedAt: string;
  /** De volgende stap in gewone taal, met de plek waar die gebeurt; null = afgerond. */
  next: { label: string; href: string } | null;
}

type Sort = 'edited' | 'created' | 'name';
const SORT_KEY = 'scentlab:atelier-sort';

const STATUS_DOT: Record<string, string> = {
  draft: 'bg-muted/50',
  testing: 'bg-warn',
  approved: 'bg-success',
  archived: 'bg-line',
};

/** “3 dagen geleden” in gewone taal; ouder dan een maand wordt een datum. */
function ago(iso: string, nl: boolean, loc: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  const rtf = new Intl.RelativeTimeFormat(loc, { numeric: 'auto' });
  if (min < 1) return nl ? 'zonet' : 'just now';
  if (min < 60) return rtf.format(-min, 'minute');
  const hours = Math.round(min / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 30) return rtf.format(-days, 'day');
  return new Date(iso).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: days > 330 ? 'numeric' : undefined });
}

export default function IdeaGrid({ cards, nl, emptyLabel }: { cards: IdeaCard[]; nl: boolean; emptyLabel: string }) {
  const loc = nl ? 'nl-BE' : 'en-GB';
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('edited');
  /* Relatieve tijden pas na het laden tonen: server en browser rekenen anders met “nu”. */
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem(SORT_KEY);
    if (saved === 'edited' || saved === 'created' || saved === 'name') setSort(saved);
  }, []);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = cards.filter((card) => {
      const hay = `${card.name} ${card.code}`.toLowerCase();
      return words.every((word) => hay.includes(word));
    });
    return list.sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name, loc) : sort === 'created' ? b.createdAt.localeCompare(a.createdAt) : b.editedAt.localeCompare(a.editedAt),
    );
  }, [cards, query, sort, loc]);

  return (
    <>
      {cards.length > 3 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
            <span className="sr-only">{nl ? 'Zoek een idee' : 'Search ideas'}</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={nl ? 'Zoek op naam of code' : 'Search by name or code'} className="pl-9" />
          </label>
          <label className="flex items-center gap-2 text-[13px] text-muted">
            {nl ? 'Sorteer' : 'Sort'}
            <Select
              value={sort}
              onChange={(event) => {
                const value = event.target.value as Sort;
                setSort(value);
                localStorage.setItem(SORT_KEY, value);
              }}
              className="w-auto"
            >
              <option value="edited">{nl ? 'Laatst bewerkt' : 'Last edited'}</option>
              <option value="created">{nl ? 'Nieuwste eerst' : 'Newest first'}</option>
              <option value="name">{nl ? 'Naam' : 'Name'}</option>
            </Select>
          </label>
        </div>
      )}

      {shown.length ? (
        <ul className="m-0 grid list-none gap-3 p-0 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
          {shown.map((card) => (
            <li key={card.id} className="relative flex animate-enter flex-col rounded-card border border-line bg-solid shadow-soft transition-[box-shadow,border-color] duration-300 hover:border-accent/30 hover:shadow-lift">
              <Link
                href={`/app/atelier/${card.id}?v=${card.version}`}
                className="group flex flex-1 flex-col gap-3 rounded-card p-4 pb-3 text-ink no-underline hover:no-underline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <AccordStrip share={card.share} />
                <div className="min-w-0">
                  <h2 className="m-0 truncate text-[16px] font-semibold tracking-tight text-ink group-hover:text-accent-ink">{card.name}</h2>
                  <p className="m-0 mt-1 flex items-center gap-2 text-[12.5px] text-muted">
                    <span className={cx('size-1.5 rounded-full', STATUS_DOT[card.status] ?? 'bg-line')} aria-hidden="true" />
                    {card.statusLabel}
                    <span className="ml-auto tabular-nums">{card.code}</span>
                  </p>
                </div>
                <dl className="m-0 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[12px] text-muted">
                  <div>
                    <dt>{nl ? 'Versie' : 'Version'}</dt>
                    <dd className="m-0 text-[14px] font-medium text-ink tabular-nums">{card.version}</dd>
                  </div>
                  <div>
                    <dt>{nl ? 'Noten' : 'Notes'}</dt>
                    <dd className="m-0 text-[14px] font-medium text-ink tabular-nums">{card.notes}</dd>
                  </div>
                  <div>
                    <dt>Batches</dt>
                    <dd className="m-0 text-[14px] font-medium text-ink tabular-nums">{card.batches}</dd>
                  </div>
                </dl>
              </Link>
              <div className="mt-auto flex items-center gap-2 border-t border-line px-4 py-2.5 text-[12.5px]">
                {card.next ? (
                  <Link href={card.next.href} className="inline-flex min-w-0 items-center gap-1 font-medium text-accent-ink no-underline hover:underline">
                    <span className="truncate">{card.next.label}</span>
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                    {nl ? 'Afgerond' : 'Finished'}
                  </span>
                )}
                <time dateTime={card.editedAt} className="ml-auto shrink-0 text-muted" title={nl ? 'Laatst bewerkt' : 'Last edited'}>
                  {mounted ? ago(card.editedAt, nl, loc) : ''}
                </time>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{query ? (nl ? `Geen idee gevonden voor “${query}”.` : `No idea found for “${query}”.`) : emptyLabel}</p>
      )}
    </>
  );
}
