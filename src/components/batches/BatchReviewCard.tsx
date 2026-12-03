'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  FlaskConical,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  RotateCcw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { createVersionFromBatchReview, saveBatchReview } from '@/app/actions/batches';
import type { BatchReviewItemNote, BatchReviewPayload, BatchVerdict, ScentBalance } from '@/lib/batches/label';
import { useToast } from '@/components/common/useToast';
import { Button, Input, Textarea, cx } from '@/components/ui';

export interface ReviewIngredient {
  id: string;
  materialId: string;
  name: string;
  dilution: number;
  isSolvent: boolean;
  notePosition: 'top' | 'heart' | 'base' | null;
  grams: number;
}

const POSITION_LABEL: Record<'top' | 'heart' | 'base', string> = {
  top: 'fTop',
  heart: 'fHeart',
  base: 'fBase',
};

export default function BatchReviewCard({
  batchId,
  initialReview,
  items,
  locked,
  formulaVersion = null,
  hasFormula = false,
  locale = 'nl',
  L,
}: {
  batchId: string;
  initialReview?: BatchReviewPayload | null;
  items: ReviewIngredient[];
  locked: boolean;
  formulaVersion?: number | null;
  hasFormula?: boolean;
  locale?: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';

  const [verdict, setVerdict] = useState<BatchVerdict | null>(initialReview?.verdict ?? null);
  const [summary, setSummary] = useState(initialReview?.summary ?? '');
  const [itemNotes, setItemNotes] = useState<Record<string, BatchReviewItemNote>>(
    () => initialReview?.items ?? {},
  );
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>(() => {
    const out: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(initialReview?.items ?? {})) {
      if (val.note?.trim()) out[key] = true;
    }
    return out;
  });
  const [showSolvents, setShowSolvents] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [cloning, setCloning] = useState(false);

  const latestRef = useRef<BatchReviewPayload>({
    verdict: initialReview?.verdict ?? null,
    summary: initialReview?.summary ?? '',
    items: initialReview?.items ?? {},
  });
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (locked) return true;
    if (savingRef.current) return true;
    savingRef.current = true;
    dirtyRef.current = false;
    setSaveState('saving');

    const res = await saveBatchReview(batchId, latestRef.current);
    savingRef.current = false;

    if (!res.ok) {
      dirtyRef.current = true;
      setSaveState('error');
      return false;
    }
    if (dirtyRef.current) {
      return flush();
    }
    setSaveState('saved');
    return true;
  }, [batchId, locked]);

  const schedule = useCallback(
    (next: BatchReviewPayload, delay = 450) => {
      latestRef.current = next;
      if (locked) return;
      dirtyRef.current = true;
      setSaveState('saving');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void flush();
      }, delay);
    },
    [flush, locked],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const totalGrams = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.grams), 0),
    [items],
  );

  const sortedItems = useMemo(() => {
    const filtered = showSolvents ? items : items.filter((item) => !item.isSolvent);
    return [...filtered].sort((a, b) => b.grams - a.grams);
  }, [items, showSolvents]);

  const hasSolvent = useMemo(() => items.some((item) => item.isSolvent), [items]);

  const flaggedCount = useMemo(
    () =>
      Object.values(itemNotes).filter(
        (entry) => entry.balance === 'too_strong' || entry.balance === 'too_weak',
      ).length,
    [itemNotes],
  );

  const pickVerdict = (nextVal: BatchVerdict) => {
    if (locked) return;
    const resolved = verdict === nextVal ? null : nextVal;
    setVerdict(resolved);
    schedule({ verdict: resolved, summary, items: itemNotes }, 120);
  };

  const setItemBalance = (materialKey: string, nextBal: ScentBalance) => {
    if (locked) return;
    const prev = itemNotes[materialKey] ?? {};
    const resolved = prev.balance === nextBal ? null : nextBal;
    const nextMap: Record<string, BatchReviewItemNote> = {
      ...itemNotes,
      [materialKey]: { ...prev, balance: resolved },
    };
    setItemNotes(nextMap);
    schedule({ verdict, summary, items: nextMap }, 120);
  };

  const setItemText = (materialKey: string, note: string) => {
    if (locked) return;
    const prev = itemNotes[materialKey] ?? {};
    const nextMap: Record<string, BatchReviewItemNote> = {
      ...itemNotes,
      [materialKey]: { ...prev, note },
    };
    setItemNotes(nextMap);
    schedule({ verdict, summary, items: nextMap }, 600);
  };

  const handleBlur = () => {
    if (locked || !dirtyRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void flush();
  };

  const handleCreateVersion = async () => {
    if (cloning) return;
    setCloning(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (dirtyRef.current) {
      await flush();
    }
    const res = await createVersionFromBatchReview(batchId);
    setCloning(false);
    if (!res.ok || !res.formulaId) {
      flash(L.errSave);
      return;
    }
    router.push(`/app/atelier/${res.formulaId}?tab=lab&v=${res.version ?? ''}`);
  };

  const showApplyCta =
    hasFormula && (verdict === 'adjust' || flaggedCount > 0);

  return (
    <section
      aria-labelledby="batch-review-title"
      className="rounded-card border border-line bg-solid p-4 shadow-soft sm:p-5"
    >
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="batch-review-title" className="m-0 flex items-center gap-2 text-[15px] font-semibold text-ink">
            <SlidersHorizontal className="size-4 text-accent-ink" aria-hidden="true" />
            {L.revTitle}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-muted">{L.revHelp}</p>
        </div>

        <div className="flex items-center gap-2">
          {flaggedCount > 0 && (
            <span className="font-mono text-[11px] font-medium text-muted tabular-nums">
              {L.revFlaggedCount.replace('{n}', String(flaggedCount))}
            </span>
          )}
          {!locked && (
            <span
              role="status"
              className={cx(
                'inline-flex items-center gap-1 text-[11px] font-medium',
                saveState === 'error' ? 'text-danger' : saveState === 'saved' ? 'text-success' : 'text-muted',
              )}
            >
              {saveState === 'saving' && (
                <>
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  {L.labAutoSaving}
                </>
              )}
              {saveState === 'saved' && (
                <>
                  <Check className="size-3" aria-hidden="true" />
                  {L.labAutoSaved}
                </>
              )}
              {saveState === 'error' && (
                <button
                  type="button"
                  onClick={() => void flush()}
                  className="inline-flex items-center gap-1 text-danger underline-offset-2 hover:underline"
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  {L.errSave}
                </button>
              )}
            </span>
          )}
        </div>
      </div>

      {locked && (
        <p className="mb-3 rounded-control bg-fill/50 px-3 py-2 text-[12px] text-muted">
          {L.revLocked}
        </p>
      )}

      {/* 1. Algeheel oordeel (1 klik) */}
      <div className="mb-4">
        <span className="mb-1.5 block text-[12px] font-medium text-muted">{L.revVerdictLabel}</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label={L.revVerdictLabel}>
          <button
            type="button"
            disabled={locked}
            aria-pressed={verdict === 'keep'}
            onClick={() => pickVerdict('keep')}
            className={cx(
              'flex items-center justify-center gap-2 rounded-control border px-3 py-2 text-[13px] font-medium transition-colors',
              verdict === 'keep'
                ? 'border-success/50 bg-success/12 text-success'
                : 'border-line bg-fill/25 text-ink hover:bg-fill/60',
              locked && 'cursor-not-allowed opacity-70',
            )}
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{L.revVerdictKeep}</span>
          </button>

          <button
            type="button"
            disabled={locked}
            aria-pressed={verdict === 'adjust'}
            onClick={() => pickVerdict('adjust')}
            className={cx(
              'flex items-center justify-center gap-2 rounded-control border px-3 py-2 text-[13px] font-medium transition-colors',
              verdict === 'adjust'
                ? 'border-accent/60 bg-tint text-accent-ink'
                : 'border-line bg-fill/25 text-ink hover:bg-fill/60',
              locked && 'cursor-not-allowed opacity-70',
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{L.revVerdictAdjust}</span>
          </button>

          <button
            type="button"
            disabled={locked}
            aria-pressed={verdict === 'reject'}
            onClick={() => pickVerdict('reject')}
            className={cx(
              'flex items-center justify-center gap-2 rounded-control border px-3 py-2 text-[13px] font-medium transition-colors',
              verdict === 'reject'
                ? 'border-danger/50 bg-danger/10 text-danger'
                : 'border-line bg-fill/25 text-ink hover:bg-fill/60',
              locked && 'cursor-not-allowed opacity-70',
            )}
          >
            <XCircle className="size-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{L.revVerdictReject}</span>
          </button>
        </div>
      </div>

      {/* 2. Algemene indruk */}
      <div className="mb-5">
        <label htmlFor="rev-summary" className="mb-1.5 block text-[12px] font-medium text-muted">
          {L.revSummaryLabel}
        </label>
        <Textarea
          id="rev-summary"
          value={summary}
          disabled={locked}
          rows={2}
          maxLength={2000}
          placeholder={L.revSummaryPh}
          className="min-h-[70px] border border-line/60 bg-fill/25 font-sans text-sm focus:bg-solid"
          onChange={(e) => {
            const v = e.target.value;
            setSummary(v);
            schedule({ verdict, summary: v, items: itemNotes }, 600);
          }}
          onBlur={handleBlur}
        />
      </div>

      {/* 3. Geurbalans per ingrediënt */}
      {sortedItems.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="m-0 text-[13px] font-semibold text-ink">{L.revScentsTitle}</h3>
            {hasSolvent && (
              <button
                type="button"
                onClick={() => setShowSolvents((s) => !s)}
                className="text-[12px] font-medium text-muted transition-colors hover:text-ink"
              >
                {showSolvents ? L.bIngrEditDone : L.revShowSolvents}
              </button>
            )}
          </div>

          <div className="divide-y divide-line/80 rounded-control border border-line">
            {sortedItems.map((item) => {
              const key = item.materialId || item.id;
              const entry = itemNotes[key] ?? itemNotes[item.id] ?? {};
              const balance = entry.balance ?? null;
              const itemNote = entry.note ?? '';
              const showNoteInput = Boolean(openNotes[key] || itemNote.trim());
              const pct = totalGrams > 0 ? (item.grams / totalGrams) * 100 : 0;

              return (
                <div
                  key={item.id}
                  className={cx(
                    'px-3 py-2.5 transition-colors',
                    balance === 'too_strong' && 'bg-[#FF9F0A]/[0.05]',
                    balance === 'too_weak' && 'bg-accent/[0.04]',
                    balance === 'balanced' && 'bg-success/[0.04]',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-ink">{item.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        {item.notePosition && <span>{L[POSITION_LABEL[item.notePosition]]}</span>}
                        {item.notePosition && <span aria-hidden="true">·</span>}
                        <span className="font-mono tabular-nums">
                          {pct.toLocaleString(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                        </span>
                        {item.dilution < 100 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.dilution}%</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={item.name}>
                      <button
                        type="button"
                        disabled={locked}
                        aria-pressed={balance === 'too_strong'}
                        onClick={() => setItemBalance(key, 'too_strong')}
                        className={cx(
                          'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-[12px] font-medium whitespace-nowrap transition-colors',
                          balance === 'too_strong'
                            ? 'border-[#FF9F0A]/60 bg-[#FF9F0A]/15 text-[#9A5200] dark:text-[#FFB340]'
                            : 'border-line bg-solid text-muted hover:bg-fill hover:text-ink',
                          locked && 'cursor-not-allowed opacity-70',
                        )}
                      >
                        <TrendingUp className="size-3 shrink-0" aria-hidden="true" />
                        {L.revTooStrong}
                      </button>

                      <button
                        type="button"
                        disabled={locked}
                        aria-pressed={balance === 'balanced'}
                        onClick={() => setItemBalance(key, 'balanced')}
                        className={cx(
                          'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-[12px] font-medium whitespace-nowrap transition-colors',
                          balance === 'balanced'
                            ? 'border-success/50 bg-success/15 text-success'
                            : 'border-line bg-solid text-muted hover:bg-fill hover:text-ink',
                          locked && 'cursor-not-allowed opacity-70',
                        )}
                      >
                        <Check className="size-3 shrink-0" aria-hidden="true" />
                        {L.revBalanced}
                      </button>

                      <button
                        type="button"
                        disabled={locked}
                        aria-pressed={balance === 'too_weak'}
                        onClick={() => setItemBalance(key, 'too_weak')}
                        className={cx(
                          'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-[12px] font-medium whitespace-nowrap transition-colors',
                          balance === 'too_weak'
                            ? 'border-accent/50 bg-tint text-accent-ink'
                            : 'border-line bg-solid text-muted hover:bg-fill hover:text-ink',
                          locked && 'cursor-not-allowed opacity-70',
                        )}
                      >
                        <TrendingDown className="size-3 shrink-0" aria-hidden="true" />
                        {L.revTooWeak}
                      </button>

                      {!locked && (
                        <button
                          type="button"
                          onClick={() => setOpenNotes((cur) => ({ ...cur, [key]: !cur[key] }))}
                          aria-label={`${L.revAddNote}: ${item.name}`}
                          aria-expanded={showNoteInput}
                          className={cx(
                            'grid size-7 place-items-center rounded-control border transition-colors',
                            showNoteInput
                              ? 'border-accent/40 bg-tint text-accent-ink'
                              : 'border-transparent text-muted hover:bg-fill hover:text-ink',
                          )}
                        >
                          {itemNote.trim() ? (
                            <MessageSquare className="size-3.5" aria-hidden="true" />
                          ) : (
                            <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {showNoteInput && (
                    <div className="mt-2">
                      <Input
                        type="text"
                        value={itemNote}
                        disabled={locked}
                        maxLength={400}
                        placeholder={L.revNotePh}
                        aria-label={`${L.revAddNote}: ${item.name}`}
                        className="!h-8 border border-line/60 bg-solid text-[12px]"
                        onChange={(e) => setItemText(key, e.target.value)}
                        onBlur={handleBlur}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Direct vervolg: nieuwe formuleversie in The Lab met de gemarkeerde geuren */}
      {showApplyCta && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-fill/35 px-3.5 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <FlaskConical className="size-4 shrink-0 text-accent-ink" aria-hidden="true" />
              <span>{L.revApplyVersion}</span>
            </div>
            {formulaVersion != null && (
              <p className="m-0 mt-0.5 text-[11px] text-muted">
                {L.revApplyVersionHint
                  .replace('{v}', String(formulaVersion))
                  .replace('{next}', String(formulaVersion + 1))}
              </p>
            )}
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleCreateVersion()}
            aria-busy={cloning}
            disabled={cloning}
          >
            {cloning ? L.revApplyVersionBusy : L.revApplyVersion}
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}

      {node}
    </section>
  );
}
