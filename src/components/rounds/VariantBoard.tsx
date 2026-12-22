'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { moveBatch } from '@/app/actions/batches';
import AddToBatch, { type AddStart } from '@/components/batches/mix/AddToBatch';
import type { MixInfo } from '@/components/batches/mix/mixInfo';
import MacerateDrawer from '@/components/batches/tune/MacerateDrawer';
import TuneBox from '@/components/batches/tune/TuneBox';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, ButtonLink, Drawer, Pill } from '@/components/ui';
import { wishOf, type Mod } from '@/lib/rounds';
import { fill, kText } from '@/lib/i18n/wp/k';

export interface BoardCard {
  batchId: string;
  number: string;
  mod: Mod;
  change: string;
  /** "1,32 g · 18 %" of "1,32 g · alleen olie". */
  made: string;
  stage: string;
  /** Wat er nu met deze variant kan. */
  state: 'weigh' | 'ready' | 'later';
  day: { n: number; total: number } | null;
  log: string[];
  /** Je keuze na het vergelijken op strips. */
  picked: boolean;
  info: MixInfo;
}

/**
 * Je varianten na het verdelen: elke variant apart ruiken en bijsturen, en apart (of samen) laten macereren. Er hoeft
 * er geen te winnen; vergelijken op strips kan, maar is een zijstap.
 */
export default function VariantBoard({ cards, defaultDays, aiEnabled, onCompare, nl, L }: { cards: BoardCard[]; defaultDays: number; aiEnabled: boolean; onCompare: (() => void) | null; nl: boolean; L: Record<string, string> }) {
  const router = useRouter();
  const k = kText(nl);
  const [tuning, setTuning] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ id: string; start: AddStart; turn: number } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  /* De lijst blijft staan terwijl het paneel dichtgaat. */
  const [resting, setResting] = useState<BoardCard[]>([]);
  const [restOpen, setRestOpen] = useState(false);
  const name = (card: BoardCard) => fill(k.kSplitVariant, { mod: card.mod });
  const ready = cards.filter((card) => card.state === 'ready');
  const tuned = cards.find((card) => card.batchId === tuning);
  const added = cards.find((card) => card.batchId === adding?.id);

  const rest = (list: BoardCard[]) => {
    setResting(list);
    setRestOpen(true);
  };
  const start = async (days: Record<string, number>) => {
    const done: string[] = [];
    const failed: string[] = [];
    /* Na elkaar: mislukt er een, dan staat de rest toch goed. */
    for (const card of resting) {
      const result = await moveBatch(card.batchId, 'macerating', days[card.batchId], { from: 'weighed' }).catch(() => ({ ok: false }));
      (result.ok ? done : failed).push(card.mod);
    }
    if (done.length) pushToast({ message: fill(done.length > 1 ? k.kRestDoneN : k.kRestDone, { names: done.join(', ') }), tone: 'ok' });
    if (failed.length) pushToast({ message: fill(k.kRestFail, { names: failed.join(', ') }), tone: 'bad' });
    setRestOpen(false);
    router.refresh();
  };

  return (
    <section aria-label={k.kVariants}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-[60ch] text-sm text-muted">{k.kBoardHelp}</p>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {onCompare && <Button onClick={onCompare}>{k.kBoardCompare}</Button>}
          {ready.length > 0 && (
            <Button variant="primary" onClick={() => rest(ready)} className="max-sm:order-first max-sm:w-full">
              {ready.length > 1 ? fill(k.kBoardAll, { n: ready.length }) : `${k.kBoardOne}: ${ready[0].mod}`}
            </Button>
          )}
        </div>
      </div>
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
        {cards.map((card) => (
          <li key={card.batchId} aria-label={name(card)} className="card flex flex-col gap-3 rounded-card p-5">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="m-0 text-md font-semibold text-ink">
                  {card.mod} · {card.change || k.kSplitUnchanged}
                </h2>
                <p className="m-0 mt-0.5 text-sm text-muted tabular-nums">{card.made}</p>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                {card.picked && <Pill tone="accent">{k.kBoardPicked}</Pill>}
                <Pill tone={card.state === 'weigh' ? 'warn' : 'neutral'}>{card.day ? `${card.stage} · ${fill(k.kBoardDay, card.day)}` : card.stage}</Pill>
              </div>
            </div>
            {card.log.length > 0 && (
              <ol aria-label={k.kTuneLog} className="m-0 list-none border-l-2 border-line p-0 pl-3 text-sm">
                {card.log.map((line, i) => (
                  <li key={i} className="py-0.5 text-ink">
                    {line}
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
              {card.state === 'ready' && card.info.canAdd && (
                <Button onClick={() => setTuning(card.batchId)} aria-label={`${k.kTuneTitle}, ${name(card)}`}>
                  {k.kTuneTitle}
                </Button>
              )}
              {card.state === 'ready' && ready.length > 1 && (
                <Button onClick={() => rest([card])} aria-label={`${k.kBoardOne}, ${name(card)}`}>
                  {k.kBoardOne}
                </Button>
              )}
              {card.state === 'weigh' && <ButtonLink href={`/app/batches/${card.batchId}#weigh`}>{k.kBoardWeigh}</ButtonLink>}
              <ButtonLink href={`/app/batches/${card.batchId}`} variant={card.state === 'later' ? 'secondary' : 'quiet'}>
                <span className={card.state === 'later' ? undefined : 'sr-only'}>{k.kBoardOpen}</span> {card.number}
              </ButtonLink>
            </div>
          </li>
        ))}
      </ul>
      <Drawer open={tuned != null} onClose={() => setTuning(null)} title={tuned ? `${name(tuned)} · ${tuned.change || k.kSplitUnchanged}` : k.kTuneTitle} description={tuned?.made} size="md">
        {tuned && (
          <TuneBox
            key={`${tuned.batchId}:${tuned.log.length}`}
            batchId={tuned.batchId}
            aiEnabled={aiEnabled}
            start={tuned.log.length ? '' : wishOf(tuned.change)}
            log={tuned.log}
            onUse={(use) => {
              setTuning(null);
              setAdding((cur) => ({ id: tuned.batchId, start: { focus: 'material', ...use }, turn: (cur?.turn ?? 0) + 1 }));
              setAddOpen(true);
            }}
            nl={nl}
          />
        )}
      </Drawer>
      {adding && added && <AddToBatch key={adding.turn} open={addOpen} onClose={() => setAddOpen(false)} info={added.info} start={adding.start} nl={nl} L={L} />}
      <MacerateDrawer open={restOpen} onClose={() => setRestOpen(false)} items={resting.map((card) => ({ id: card.batchId, name: `${name(card)} · ${card.change || k.kSplitUnchanged}` }))} defaultDays={defaultDays} aiEnabled={aiEnabled} onStart={start} nl={nl} />
    </section>
  );
}
