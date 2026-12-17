'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveIdeaBoard } from '@/app/actions/formulas';
import { parseStages, type BoardStage, type Stage } from '@/lib/batches/calc';
import { Button, Field, Input, cx } from '@/components/ui';
import { useToast } from '@/components/common/useToast';

const STAGE_LABEL: Record<Stage, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

const checkbox = 'mb-0 flex items-center gap-2 text-sm';

/** Het productiebord hoort bij dit idee: eigen volgorde, labels en zichtbare fasen. */
export default function IdeaBoardSettings({
  formulaId,
  initial,
  inherited,
  L,
}: {
  formulaId: string;
  initial: BoardStage[];
  inherited: boolean;
  L: Record<string, string>;
}) {
  const [board, setBoard] = useState<BoardStage[]>(initial);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const { flash, node } = useToast();
  const signature = JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) setBoard(parseStages(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const move = (index: number, direction: -1 | 1) => {
    /* The up button is disabled on the first stage and the down button on the last. */
    const target = index + direction;
    const next = board.slice();
    [next[index], next[target]] = [next[target], next[index]];
    setBoard(next);
    setDirty(true);
  };

  const update = (index: number, patch: Partial<BoardStage>) => {
    const next = board.slice();
    next[index] = { ...next[index], ...patch };
    setBoard(next);
    setDirty(true);
  };

  const save = (stages: BoardStage[] | null) =>
    start(async () => {
      const result = await saveIdeaBoard(formulaId, stages);
      if (!result.ok) {
        flash(L.errSave);
        return;
      }
      setDirty(false);
      flash(L.boardSaved);
      router.refresh();
    });

  return (
    <details className="mt-4 rounded-card border border-line bg-fill/50 px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">{L.boardPerIdea}</summary>
      <p className="mt-2 mb-3 text-xs text-muted">{inherited ? L.boardInherited : L.boardPerIdeaHelp}</p>

      <div className="flex flex-col gap-2">
        {board.map((stage, index) => (
          <div
            key={stage.key}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2.5 rounded-card bg-solid px-2.5 py-2 max-sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <Field label={L[STAGE_LABEL[stage.key]]} htmlFor={`ib-${index}`} className="mb-0 min-w-0">
              <Input
                id={`ib-${index}`}
                type="text"
                value={stage.label ?? ''}
                placeholder={L[STAGE_LABEL[stage.key]]}
                maxLength={24}
                onChange={(event) => update(index, { label: event.target.value })}
              />
            </Field>
            <label className={cx(checkbox, 'mb-0')}>
              <input
                type="checkbox"
                checked={!stage.hidden}
                onChange={(event) => update(index, { hidden: !event.target.checked })}
                className="size-[18px] accent-[var(--blue)]"
              />
              {L.sBoardShow}
            </label>
            <div className="flex gap-1 max-sm:col-span-full max-sm:justify-end">
              <Button size="sm" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`${L.sBoardUp}: ${L[STAGE_LABEL[stage.key]]}`}>
                ↑
              </Button>
              <Button size="sm" disabled={index === board.length - 1} onClick={() => move(index, 1)} aria-label={`${L.sBoardDown}: ${L[STAGE_LABEL[stage.key]]}`}>
                ↓
              </Button>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-2 text-xs text-muted">{L.sBoardHideHelp} {L.sBoardOrderHelp}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => save(board)} disabled={!dirty || pending} aria-busy={pending}>
          {L.save}
        </Button>
        {!inherited && (
          <Button size="sm" variant="quiet" onClick={() => save(null)} disabled={pending}>
            {L.boardUseAccount}
          </Button>
        )}
      </div>
      {node}
    </details>
  );
}
