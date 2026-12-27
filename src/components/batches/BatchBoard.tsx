'use client';

import { makeFormat } from '@/lib/utils/format';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DEFAULT_BOARD, DB_STATUS, nextActiveStage, stageOf, type BatchStageLabelHint, type BoardStage, type Stage } from '@/lib/batches/calc';
import { moveBatch } from '@/app/actions/batches';
import { useToast } from '@/components/common/useToast';
import { MoreHorizontal, Scale } from 'lucide-react';
import { Pill, cx } from '@/components/ui';
import { primaryText } from '@/lib/batches/overview';

export interface BoardItem {
  id: string;
  number: string;
  name: string;
  version?: number;
  status: string;
  label?: BatchStageLabelHint | null;
  target: number | null;
  done: number;
  total: number;
  /** Tot wanneer de batch rijpt (YYYY-MM-DD). */
  maturationUntil?: string | null;
  /** Nummer (vanaf 1) van de eerste open regel, zoals op de batchpagina. */
  next?: number | null;
  /** Dag n van N tijdens het rijpen (lib/batches/overview), zoals het Nu-paneel. */
  dayOf?: { n: number; total: number } | null;
  /** De dag van een ruikmoment dat nu aan de beurt is, anders null. */
  smellDue?: number | null;
}

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

const nextBtn =
  'mt-1.5 inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-control border border-line bg-solid px-2 py-1 text-center text-sm leading-tight font-medium text-ink no-underline transition-colors hover:border-accent/50 hover:bg-tint hover:text-accent-ink hover:no-underline disabled:opacity-50';

/** De stap als werkwoord: wat je nu doet, niet waar de kaart belandt. */
const VERB: Record<Stage, { nl: string; en: string }> = {
  planned: { nl: 'Terug naar gepland', en: 'Back to planned' },
  weighed: { nl: 'Klaar met wegen', en: 'Done weighing' },
  bottled: { nl: 'Afvullen', en: 'Bottle' },
  macerating: { nl: 'Laten rijpen', en: 'Start maturing' },
  review: { nl: 'Beoordelen', en: 'Evaluate' },
  finished: { nl: 'Afronden', en: 'Finish' },
};

/** Dagen tot een datum (YYYY-MM-DD), afgerond naar boven; negatief = voorbij. */
function daysUntil(date: string): number {
  const end = new Date(`${date}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - now.getTime()) / 864e5);
}

export default function BatchBoard({
  items,
  L,
  loc,
  board,
  variant = 'board',
}: {
  items: BoardItem[];
  L: Record<string, string>;
  loc: string;
  board?: BoardStage[];
  variant?: 'board' | 'idea';
}) {
  const [list, setList] = useState(items);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const nl = loc.startsWith('nl');

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !(event.target as HTMLElement).closest('[data-stage-menu]')) setMenu(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menu]);
  const router = useRouter();
  const { flash, node } = useToast();

  const itemsSig = items.map((i) => `${i.id}:${i.status}:${i.label?.finished_at ?? ''}:${i.done}`).join('|');
  useEffect(() => {
    setList(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsSig]);

  const config = board?.length ? board : DEFAULT_BOARD;
  const visible = config.filter((stage) => !stage.hidden);
  const columns = visible.length ? visible : config.slice(0, 1);
  const label = (stage: BoardStage) => stage.label || L[KEY[stage.key]] || stage.key;
  const stageOfItem = (item: BoardItem): Stage => stageOf(item.status, item.label) ?? 'planned';

  /* Een verborgen fase blijft bestaan: de kaart staat dan in de vorige zichtbare kolom. */
  const columnFor = (stage: Stage) => {
    const position = config.findIndex((entry) => entry.key === stage);
    for (let index = position >= 0 ? position : 0; index >= 0; index--) if (!config[index].hidden) return config[index].key;
    return columns[0].key;
  };
  const stageLabel = (stage: Stage) => {
    const entry = config.find((item) => item.key === stage);
    return entry ? label(entry) : (L[KEY[stage]] ?? stage);
  };

  const move = async (id: string, to: Stage) => {
    const current = list.find((item) => item.id === id);
    if (!current || stageOfItem(current) === to) return;
    setBusy(id);
    const result = await moveBatch(id, to);
    setBusy(null);
    if (!result.ok) {
      flash(result.reason === 'locked' ? L.moveLocked : L.errSave);
      return;
    }
    setList((curr) =>
      curr.map((item) =>
        item.id === id
          ? {
              ...item,
              status: DB_STATUS[to],
              label: to === 'finished' ? { finished_at: new Date().toISOString() } : { finished_at: null },
            }
          : item,
      ),
    );
    if (result.filled) flash((L.moveFilled ?? '').replace('{n}', String(result.filled)));
    router.refresh();
  };

  const drop = (event: React.DragEvent, to: Stage) => {
    event.preventDefault();
    setOver(null);
    const id = event.dataTransfer.getData('text/plain');
    if (id) move(id, to);
  };

  return (
    <>
      <div className="grid auto-cols-[minmax(168px,1fr)] grid-flow-col items-start gap-3 overflow-x-auto pb-3">
        {columns.map((stage) => {
          const columnItems = list.filter((item) => columnFor(stageOfItem(item)) === stage.key);
          return (
            <section
              key={stage.key}
              aria-label={label(stage)}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(stage.key);
              }}
              onDragLeave={() => setOver((current) => (current === stage.key ? null : current))}
              onDrop={(event) => drop(event, stage.key)}
              className={cx(
                'min-h-[160px] rounded-card border border-transparent bg-fill/60 p-2.5 transition-[border-color,background] duration-300',
                over === stage.key && 'border-accent bg-tint',
              )}
            >
              <div className="flex items-baseline justify-between gap-2 px-1 pb-2.5 text-sm">
                <span className="font-semibold text-ink">{label(stage)}</span>
                <span className="text-xs text-muted tabular-nums">{columnItems.length}</span>
              </div>
              <div className="flex flex-col gap-2">
                {columnItems.map((item) => {
                  const actual = stageOfItem(item);
                  const options = config.filter((entry) => !entry.hidden || entry.key === actual);
                  return (
                    <article
                      key={item.id}
                      className={cx(
                        'card flex min-w-0 animate-enter cursor-grab flex-col gap-1 rounded-card p-3 text-ink transition-shadow hover:shadow-lift active:cursor-grabbing',
                        busy === item.id && 'opacity-50',
                      )}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', item.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/app/batches/${item.id}`} className="min-w-0 text-base leading-snug font-semibold text-ink hover:text-accent-ink hover:no-underline">
                          {variant === 'idea' ? `${L.version} ${item.version ?? 1}` : item.name}
                        </Link>
                        {item.version && variant !== 'idea' ? (
                          <span className="shrink-0 rounded-full bg-fill px-1.5 text-xs leading-5 font-medium text-muted tabular-nums">v{item.version}</span>
                        ) : null}
                      </div>
                      <span className="truncate font-mono text-xs leading-snug whitespace-nowrap text-muted" title={item.number}>{item.number}</span>
                      {actual !== stage.key && <Pill>{stageLabel(actual)}</Pill>}
                      {item.total > 0 && (
                        <div className="mt-1 flex items-center gap-2 text-xs text-muted tabular-nums">
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                            <span
                              className={cx('block h-full rounded-full transition-[width] duration-500', item.done === item.total ? 'bg-success' : 'bg-accent')}
                              style={{ width: `${Math.round((item.done / item.total) * 100)}%` }}
                            />
                          </span>
                          {item.done}/{item.total}
                        </div>
                      )}
                      <span className="text-xs text-muted tabular-nums">{item.target ? makeFormat(nl ? 'nl' : 'en').g(item.target) : ''}</span>
                      <NextStep
                        item={item}
                        actual={actual}
                        next={nextActiveStage(actual, config)}
                        busy={busy === item.id}
                        nl={nl}
                        L={L}
                        stepLabel={(to) => {
                          const custom = config.find((entry) => entry.key === to)?.label;
                          return custom ? `${nl ? 'Naar' : 'To'} ${custom}` : VERB[to][nl ? 'nl' : 'en'];
                        }}
                        onMove={(to) => move(item.id, to)}
                      />
                      <div className="relative -mb-1 flex justify-end" data-stage-menu>
                        <button
                          type="button"
                          className="inline-flex h-6 items-center gap-1 rounded-control px-1.5 text-xs text-muted hover:bg-fill hover:text-ink"
                          aria-haspopup="menu"
                          aria-expanded={menu === item.id}
                          aria-label={`${L.moveTo} ${item.number}`}
                          onClick={() => setMenu((current) => (current === item.id ? null : item.id))}
                        >
                          <MoreHorizontal className="size-3.5" aria-hidden="true" />
                          {nl ? 'Andere fase' : 'Other stage'}
                        </button>
                        {menu === item.id && (
                          <ul role="menu" className="absolute top-full right-0 z-20 m-0 mt-1 min-w-[170px] list-none rounded-control border border-line bg-solid popover p-1 shadow-lift">
                            {options.map((entry) => (
                              <li key={entry.key} role="none">
                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={entry.key === actual}
                                  className={cx(
                                    'flex w-full items-center rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-fill',
                                    entry.key === actual ? 'font-medium text-accent-ink' : 'text-ink',
                                  )}
                                  onClick={() => {
                                    setMenu(null);
                                    move(item.id, entry.key);
                                  }}
                                >
                                  {label(entry)}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              {!columnItems.length && (
                <p className="m-0 rounded-card border border-dashed border-line px-3 py-5 text-center text-xs text-muted">
                  {L.boardDropHere}
                </p>
              )}
            </section>
          );
        })}
      </div>
      {node}
    </>
  );
}

/** De volgende logische stap van een kaart, als één knop: geen keuzelijst nodig voor het gewone pad. */
function NextStep({
  item,
  actual,
  next,
  busy,
  nl,
  L,
  stepLabel,
  onMove,
}: {
  item: BoardItem;
  actual: Stage;
  next: Stage | null;
  busy: boolean;
  nl: boolean;
  L: Record<string, string>;
  stepLabel: (stage: Stage) => string;
  onMove: (to: Stage) => void;
}) {
  if (actual === 'planned' && item.total > 0 && item.done < item.total) {
    /* Dezelfde woorden als de hoofdactie op de batchpagina: Weigh · 8 lines, Resume · line 4 of 8 (B6). */
    return (
      <Link href={`/app/batches/${item.id}`} className={nextBtn}>
        <Scale className="size-3.5 shrink-0" aria-hidden="true" />
        {primaryText({ kind: 'weigh', done: item.done, total: item.total, next: item.next ?? null }, L)}
      </Link>
    );
  }
  const rest = actual === 'macerating' && item.maturationUntil ? daysUntil(item.maturationUntil) : null;
  if (rest != null && rest > 0) {
    /* Nog aan het rijpen: geen vroege Evaluate (dat verplaatst de batch), wel Log smell als er nu geroken moet worden (B6). */
    return (
      <>
        <span className="text-xs text-muted">
          {item.dayOf
            ? L.hDayOf.replace('{n}', String(item.dayOf.n)).replace('{total}', String(item.dayOf.total))
            : nl
              ? `Rijpt nog ${rest} ${rest === 1 ? 'dag' : 'dagen'}`
              : `Matures ${rest} more ${rest === 1 ? 'day' : 'days'}`}
        </span>
        {item.smellDue != null && (
          <Link href={`/app/batches/${item.id}#log-smell`} className={nextBtn}>
            {L.fLogSmell}
          </Link>
        )}
      </>
    );
  }
  return (
    <>
      {next ? (
        <button type="button" className={nextBtn} disabled={busy} onClick={() => onMove(next)}>
          {stepLabel(next)}
        </button>
      ) : null}
    </>
  );
}
