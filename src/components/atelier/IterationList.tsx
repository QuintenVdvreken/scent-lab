'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, FlaskConical } from 'lucide-react';
import { DEFAULT_BOARD, DB_STATUS, stageOf, type BoardStage, type Stage } from '@/lib/batches/calc';
import { moveBatch } from '@/app/actions/batches';
import { useToast } from '@/components/common/useToast';
import { Button, cx } from '@/components/ui';
import type { BoardItem } from '@/components/batches/BatchBoard';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

export interface IterationEvaluation {
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
}

/**
 * Elke batch van dit idee als één rij: welke versie, hoe ver hij is en wat de volgende stap is.
 * De fasebalk is meteen de bediening: tik een fase aan om de batch te verplaatsen.
 */
export default function IterationList({
  items,
  evaluations,
  board,
  L,
  loc,
  nl,
}: {
  items: (BoardItem & { createdAt?: string })[];
  evaluations: IterationEvaluation[];
  board?: BoardStage[];
  L: Record<string, string>;
  loc: string;
  nl: boolean;
}) {
  const [list, setList] = useState(items);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const { flash, node } = useToast();

  const sig = items.map((item) => `${item.id}:${item.status}:${item.label?.finished_at ?? ''}:${item.done}`).join('|');
  useEffect(() => setList(items), [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const config = board?.length ? board : DEFAULT_BOARD;
  const steps = config.filter((stage) => !stage.hidden).length ? config.filter((stage) => !stage.hidden) : config.slice(0, 1);
  const label = (stage: BoardStage) => stage.label || L[KEY[stage.key]] || stage.key;

  /* Een verborgen fase telt als de vorige zichtbare. */
  const visibleIndex = (stage: Stage) => {
    const position = config.findIndex((entry) => entry.key === stage);
    for (let index = Math.max(position, 0); index >= 0; index--) {
      const at = steps.findIndex((step) => step.key === config[index].key);
      if (at >= 0) return at;
    }
    return 0;
  };

  const move = async (item: BoardItem, to: Stage) => {
    const current = stageOf(item.status, item.label) ?? 'planned';
    if (current === to || busy) return;
    setBusy(item.id);
    const result = await moveBatch(item.id, to);
    setBusy(null);
    if (!result.ok) {
      flash(result.reason === 'locked' ? L.moveLocked : L.errSave);
      return;
    }
    setList((rows) =>
      rows.map((row) =>
        row.id === item.id
          ? { ...row, status: DB_STATUS[to], label: { finished_at: to === 'finished' ? new Date().toISOString() : null } }
          : row,
      ),
    );
    if (result.filled) flash((L.moveFilled ?? '').replace('{n}', String(result.filled)));
    router.refresh();
  };

  const startBatch = () => {
    window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
    window.dispatchEvent(new CustomEvent('scentlab:open-batch'));
  };

  const hours = (minutes: number) => {
    const h = minutes / 60;
    if (h >= 24) {
      const days = Math.round((h / 24) * 10) / 10;
      return `${days.toLocaleString(loc)} ${days === 1 ? L.day : L.days}`;
    }
    return `${(Math.round(h * 10) / 10).toLocaleString(loc)} ${L.hours}`;
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
      <section aria-labelledby="iter-title" className="rounded-card border border-line bg-solid shadow-soft">
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <h2 id="iter-title" className="m-0 text-[16px] font-semibold tracking-tight text-ink">
              {nl ? 'Batches van dit idee' : 'Batches of this idea'}
              {list.length > 0 && <span className="ml-2 text-[12.5px] font-normal text-muted">{list.length}</span>}
            </h2>
            <p className="mt-1 mb-0 text-[12.5px] text-muted">
              {nl ? 'Tik een fase aan om een batch verder te zetten.' : 'Tap a stage to move a batch along.'}
            </p>
          </div>
          <Link href="/app/batches" className="text-[13px] font-medium text-accent-ink hover:underline">
              {nl ? 'Alle batches' : 'All batches'}
            </Link>
        </header>

        {list.length ? (
          <ol className="m-0 list-none border-t border-line p-0">
            {list.map((item) => {
              const stage = stageOf(item.status, item.label) ?? 'planned';
              const at = visibleIndex(stage);
              const finished = stage === 'finished';
              const pct = item.total ? Math.round((item.done / item.total) * 100) : 0;
              return (
                <li
                  key={item.id}
                  className={cx(
                    'grid animate-enter gap-x-5 gap-y-3 border-b border-line px-5 py-4 last:border-0 sm:grid-cols-[170px_minmax(0,1fr)]',
                    busy === item.id && 'opacity-60',
                  )}
                >
                  <div className="flex items-start justify-between gap-3 sm:block">
                    <div className="min-w-0">
                      <Link
                        href={`/app/batches/${item.id}`}
                        className="text-[15px] font-semibold text-ink hover:text-accent-ink hover:no-underline"
                      >
                        {L.version} {item.version ?? 1}
                      </Link>
                      <p className="m-0 mt-0.5 truncate text-[12px] text-muted tabular-nums" title={item.number}>
                        {item.number}
                      </p>
                    </div>
                    <p className="m-0 shrink-0 text-right text-[12px] text-muted tabular-nums sm:mt-1 sm:text-left">
                      {[
                        item.createdAt ? new Date(item.createdAt).toLocaleDateString(loc, { day: 'numeric', month: 'short' }) : null,
                        item.target ? `${item.target.toLocaleString(loc)} g` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <ol className="m-0 flex list-none gap-1 p-0" aria-label={`${L.moveTo} ${item.number}`}>
                      {steps.map((step, index) => {
                        const state = index < at || (finished && index === at) ? 'done' : index === at ? 'now' : 'todo';
                        return (
                          <li key={step.key} className="min-w-0 flex-1">
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => move(item, step.key)}
                              aria-current={state === 'now' ? 'step' : undefined}
                              title={label(step)}
                              className="group flex w-full flex-col gap-1.5 rounded-control pt-1 text-left focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait"
                            >
                              <span
                                aria-hidden="true"
                                className={cx(
                                  'h-1.5 w-full rounded-full transition-colors duration-300',
                                  state === 'done' && 'bg-accent',
                                  state === 'now' && 'bg-accent/45',
                                  state === 'todo' && 'bg-fill group-hover:bg-line',
                                )}
                              />
                              <span
                                className={cx(
                                  'truncate text-[11.5px]',
                                  state === 'now' ? 'font-semibold text-ink' : 'text-muted',
                                  'hidden sm:block',
                                )}
                              >
                                {label(step)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>

                    <p className="m-0 mt-1.5 text-[12px] text-muted sm:hidden">
                      <span className="font-semibold text-ink">{label(steps[at])}</span>
                      {' · '}
                      {nl ? `fase ${at + 1} van ${steps.length}` : `stage ${at + 1} of ${steps.length}`}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px] text-muted">
                      {item.total > 0 ? (
                        <span className="inline-flex items-center gap-2 tabular-nums">
                          <span className="h-1 w-16 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                            <span className="block h-full rounded-full bg-success transition-[width] duration-500" style={{ width: `${pct}%` }} />
                          </span>
                          {L.progress.replace('{n}', String(item.done)).replace('{m}', String(item.total))}
                        </span>
                      ) : (
                        <span />
                      )}
                      <Link
                        href={`/app/batches/${item.id}`}
                        className="inline-flex items-center gap-0.5 font-medium text-accent-ink hover:underline"
                      >
                        Open batch
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="border-t border-line px-5 py-10 text-center">
            <p className="m-0 text-[14px] font-medium text-ink">{nl ? 'Nog geen batch voor dit idee' : 'No batch for this idea yet'}</p>
            <p className="mx-auto mt-1 mb-4 max-w-[42ch] text-[13px] text-muted">
              {nl
                ? 'Maak een batch van je formule om af te wegen, te laten rijpen en te beoordelen.'
                : 'Make a batch of your formula to weigh it, let it mature and evaluate it.'}
            </p>
            <Button size="sm" variant="primary" onClick={startBatch}>
              <FlaskConical className="size-3.5" aria-hidden="true" />
              {L.newBatch}
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby="eval-title" className="rounded-card border border-line bg-solid shadow-soft">
        <header className="px-5 pt-5 pb-3">
          <h2 id="eval-title" className="m-0 text-[16px] font-semibold tracking-tight text-ink">
            {L.evalTitle}
          </h2>
          <p className="mt-1 mb-0 text-[12.5px] text-muted">
            {nl ? 'Hoe de laatste batches ruiken, per tijdstip.' : 'How the latest batches smell, per timepoint.'}
          </p>
        </header>
        {evaluations.length ? (
          <ul className="m-0 list-none border-t border-line p-0">
            {evaluations.map((evaluation, index) => (
              <li key={index} className="flex items-start justify-between gap-3 border-b border-line px-5 py-3 last:border-0">
                <div className="min-w-0">
                  <p className="m-0 text-[13px] font-medium text-ink">
                    {hours(evaluation.timepoint_min)}
                  </p>
                  {evaluation.notes && <p className="m-0 mt-0.5 text-[12.5px] leading-relaxed text-muted">{evaluation.notes}</p>}
                </div>
                {evaluation.intensity != null && (
                  <span className="flex shrink-0 gap-0.5 pt-1.5" role="img" aria-label={`${evaluation.intensity}/5`}>
                    {[1, 2, 3, 4, 5].map((dot) => (
                      <span key={dot} className={cx('size-1.5 rounded-full', dot <= evaluation.intensity! ? 'bg-accent' : 'bg-fill')} />
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 border-t border-line px-5 py-6 text-[13px] text-muted">
            {nl
              ? 'Nog geen beoordelingen. Je legt ze vast op de pagina van een batch.'
              : 'No evaluations yet. You record them on a batch page.'}
          </p>
        )}
      </section>
      {node}
    </div>
  );
}
