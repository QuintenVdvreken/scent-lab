'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DEFAULT_BOARD, DB_STATUS, stageOf, type BatchStageLabelHint, type BoardStage, type Stage } from '@/lib/batches/calc';
import { moveBatch } from '@/app/actions/batches';
import { useToast } from '@/components/common/useToast';
import { Pill, cx } from '@/components/ui';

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
}

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

const select = 'mt-0.5 h-7 w-full rounded-control border-0 bg-fill px-2 text-[12px] text-muted';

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
      <div className="grid auto-cols-[minmax(225px,1fr)] grid-flow-col items-start gap-3 overflow-x-auto pb-3">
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
                'min-h-[170px] rounded-card border border-transparent bg-fill p-3 transition-[border-color,background] duration-300',
                over === stage.key && 'border-accent bg-tint',
              )}
            >
              <div className="flex justify-between gap-2 px-0.5 pb-2 text-[12px] text-muted">
                <span>{label(stage)}</span>
                <span>{columnItems.length}</span>
              </div>
              <div className="flex flex-col gap-2">
                {columnItems.map((item) => {
                  const actual = stageOfItem(item);
                  const options = config.filter((entry) => !entry.hidden || entry.key === actual);
                  return (
                    <article
                      key={item.id}
                      className={cx(
                        'flex cursor-grab flex-col gap-1.5 rounded-card border border-line bg-surface p-4 text-ink transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing',
                        busy === item.id && 'opacity-50',
                      )}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', item.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link className="font-mono text-[13px] tracking-wide text-accent-ink" href={`/app/batches/${item.id}`}>
                          {item.number}
                        </Link>
                        {item.version ? <Pill>v{item.version}</Pill> : null}
                      </div>
                      {actual !== stage.key && <Pill>{stageLabel(actual)}</Pill>}
                      <strong className="text-base leading-snug">
                        <Link href={`/app/batches/${item.id}`} className="text-ink hover:no-underline">
                          {variant === 'idea' ? `${L.version} ${item.version ?? 1}` : item.name}
                        </Link>
                      </strong>
                      <span className="text-[12px] text-muted">
                        {item.target ? `${item.target.toLocaleString(loc)} g` : '—'}
                        {item.total ? ` · ${L.progress.replace('{n}', String(item.done)).replace('{m}', String(item.total))}` : ''}
                      </span>
                      {item.total > 0 && (
                        <div className="mt-0.5 h-1.5 overflow-hidden rounded-[3px] bg-fill" aria-hidden="true">
                          <b
                            className="block h-full rounded-[3px] bg-[linear-gradient(90deg,var(--blue),#5E5CE6)] transition-[width] duration-300"
                            style={{ width: `${Math.round((item.done / item.total) * 100)}%` }}
                          />
                        </div>
                      )}
                      <select
                        className={select}
                        aria-label={`${L.moveTo} ${item.number}`}
                        value={actual}
                        disabled={busy === item.id}
                        onChange={(event) => move(item.id, event.target.value as Stage)}
                      >
                        {options.map((entry) => (
                          <option key={entry.key} value={entry.key}>
                            {label(entry)}
                          </option>
                        ))}
                      </select>
                    </article>
                  );
                })}
              </div>
              {!columnItems.length && (
                <p className="my-4 text-center text-[13px] text-muted" aria-hidden="true">
                  —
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
