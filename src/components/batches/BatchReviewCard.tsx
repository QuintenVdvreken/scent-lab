'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  FlaskConical,
  MessageSquare,
  MessageSquarePlus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { createVersionFromBatchReview, saveBatchReview } from '@/app/actions/batches';
import type { BatchReviewItemNote, BatchReviewPayload, BatchVerdict, ScentBalance } from '@/lib/batches/label';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { useToast } from '@/components/common/useToast';
import { makeFormat } from '@/lib/utils/format';
import { Button, Input, Textarea, cx } from '@/components/ui';
import { requestAiNotice } from '@/components/ai/AiNotice'; // WP-E

export interface ReviewIngredient {
  id: string;
  materialId: string;
  name: string;
  dilution: number;
  isSolvent: boolean;
  notePosition: 'top' | 'heart' | 'base' | null;
  grams: number;
}

interface AiBatchChange {
  material_id: string;
  name: string;
  action: 'increase' | 'decrease' | 'keep' | 'remove' | 'add';
  suggested_grams: number;
  reason: string;
}

interface AiBatchAdvice {
  say: string;
  analysis: string;
  changes: AiBatchChange[];
  model: string | null;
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
  aiEnabled = true,
  evalCount = 0,
  locale = 'en',
  L,
}: {
  batchId: string;
  initialReview?: BatchReviewPayload | null;
  items: ReviewIngredient[];
  locked: boolean;
  formulaVersion?: number | null;
  hasFormula?: boolean;
  aiEnabled?: boolean;
  evalCount?: number;
  locale?: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const nl = locale === 'nl';
  const f = makeFormat(nl ? 'nl' : 'en');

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

  /* AI Batch-adviseur */
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAdvice, setAiAdvice] = useState<AiBatchAdvice | null>(null);
  const [applyingAi, setApplyingAi] = useState(false);

  const latestRef = useRef<BatchReviewPayload>({
    verdict: initialReview?.verdict ?? null,
    summary: initialReview?.summary ?? '',
    items: initialReview?.items ?? {},
  });
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Alleen bij een open review: plannen, verlaten en opnieuw proberen houden een slot al tegen. */
  const flush = useCallback(async () => {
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
  }, [batchId]);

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

  const currentGramsByMat = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) {
      m.set(it.materialId, (m.get(it.materialId) ?? 0) + it.grams);
    }
    return m;
  }, [items]);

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

  /* De knoppen en velden hieronder staan uit bij een slot. */
  const pickVerdict = (nextVal: BatchVerdict) => {
    const resolved = verdict === nextVal ? null : nextVal;
    setVerdict(resolved);
    schedule({ verdict: resolved, summary, items: itemNotes }, 120);
  };

  const setItemBalance = (materialKey: string, nextBal: ScentBalance) => {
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

  /* Beide knoppen staan uit zolang er een versie gemaakt wordt; de AI-knop bestaat alleen met een voorstel. */
  const handleCreateVersion = async (withAi = false) => {
    if (withAi) setApplyingAi(true);
    else setCloning(true);

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (dirtyRef.current) {
      await flush();
    }

    const res =
      withAi
        ? await createVersionFromBatchReview(batchId, {
            items: aiAdvice!.changes.map((c) => ({
              material_id: c.material_id,
              grams: c.action === 'remove' ? 0 : c.suggested_grams,
            })),
            note: aiAdvice!.analysis,
          })
        : await createVersionFromBatchReview(batchId);

    setCloning(false);
    setApplyingAi(false);

    if (!res.ok || !res.formulaId) {
      flash(L.errSave);
      return;
    }
    router.push(`/app/atelier/${res.formulaId}?tab=lab&v=${res.version ?? ''}`);
  };

  /* De knop staat uit tijdens een analyse. */
  const runAiAnalyze = async () => {
    if (!(await requestAiNotice())) return; // WP-E
    setAiBusy(true);
    setAiError(null);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (dirtyRef.current) {
      await flush();
    }
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'batch_review',
          batchId,
          instruction: aiInstruction.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        analysis?: string;
        changes?: AiBatchChange[];
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      setAiAdvice({
        say: body.say ?? '',
        analysis: body.analysis ?? '',
        changes: Array.isArray(body.changes) ? body.changes : [],
        model: body.model ?? null,
      });
    } catch {
      setAiError(nl ? 'Netwerkfout tijdens batch-analyse.' : 'Network error analyzing batch.');
    } finally {
      setAiBusy(false);
    }
  };

  const showApplyCta = hasFormula && (verdict === 'adjust' || flaggedCount > 0);
  const actionLabel = (action: AiBatchChange['action']) => {
    if (nl) {
      if (action === 'increase') return 'Verhoog';
      if (action === 'decrease') return 'Verlaag';
      if (action === 'add') return 'Voeg toe';
      if (action === 'remove') return 'Verwijder';
      return 'Behoud';
    }
    return action;
  };

  return (
    <section
      aria-labelledby="batch-review-title"
      className="card rounded-card p-4 sm:p-5"
    >
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="batch-review-title" className="m-0 flex items-center gap-2 text-md font-semibold text-ink">
            <SlidersHorizontal className="size-4 text-accent-ink" aria-hidden="true" />
            {L.revTitle}
          </h2>
          <p className="m-0 mt-0.5 text-xs text-muted">{L.revHelp}</p>
        </div>

        <div className="flex items-center gap-2">
          {flaggedCount > 0 && (
            <span className="font-mono text-2xs font-medium text-muted tabular-nums">
              {L.revFlaggedCount.replace('{n}', String(flaggedCount))}
            </span>
          )}
          {!locked && saveState === 'error' && (
            <button
              type="button"
              onClick={() => void flush()}
              className="inline-flex items-center gap-1 text-2xs font-medium text-danger underline-offset-2 hover:underline"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              {L.errSave}
            </button>
          )}
        </div>
      </div>

      {locked && (
        <p className="mb-3 rounded-control bg-fill/50 px-3 py-2 text-xs text-muted">
          {L.revLocked}
        </p>
      )}

      {/* 1. Algeheel oordeel (1 klik) */}
      <div className="mb-4">
        <span className="mb-1.5 block text-xs font-medium text-muted">{L.revVerdictLabel}</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label={L.revVerdictLabel}>
          <button
            type="button"
            disabled={locked}
            aria-pressed={verdict === 'keep'}
            onClick={() => pickVerdict('keep')}
            className={cx(
              'flex items-center justify-center gap-2 rounded-control border px-3 py-2 text-sm font-medium transition-colors',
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
              'flex items-center justify-center gap-2 rounded-control border px-3 py-2 text-sm font-medium transition-colors',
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
              'flex items-center justify-center gap-2 rounded-control border px-3 py-2 text-sm font-medium transition-colors',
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
        <label htmlFor="rev-summary" className="mb-1.5 block text-xs font-medium text-muted">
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
            <h3 className="m-0 text-sm font-semibold text-ink">{L.revScentsTitle}</h3>
            {hasSolvent && (
              <button
                type="button"
                onClick={() => setShowSolvents((s) => !s)}
                className="text-xs font-medium text-muted transition-colors hover:text-ink"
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
                    balance === 'too_strong' && 'bg-warn/[0.05]',
                    balance === 'too_weak' && 'bg-accent/[0.04]',
                    balance === 'balanced' && 'bg-success/[0.04]',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-ink">{item.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-2xs text-muted">
                        {item.notePosition && <span>{L[POSITION_LABEL[item.notePosition]]}</span>}
                        {item.notePosition && <span aria-hidden="true">·</span>}
                        <span className="font-mono tabular-nums">
                          {f.pct(pct, 1)}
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
                          'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-xs font-medium whitespace-nowrap transition-colors',
                          balance === 'too_strong'
                            ? 'border-warn/60 bg-warn/15 text-warn-ink'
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
                          'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-xs font-medium whitespace-nowrap transition-colors',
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
                          'inline-flex h-7 items-center gap-1 rounded-control border px-2 text-xs font-medium whitespace-nowrap transition-colors',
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
                        className="!h-8 border border-line/60 bg-solid text-xs"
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

      {/* 4. AI Batch-adviseur */}
      {hasFormula && aiEnabled && !locked && (
        <div className="mt-4 rounded-control border border-line bg-fill/35 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Sparkles className="size-4 text-accent-ink" aria-hidden="true" />
                <span>{nl ? 'Advies van Lumen' : 'Advice from Lumen'}</span>
                {evalCount > 0 && (
                  <span className="font-mono text-2xs font-normal text-muted">
                    {evalCount} {evalCount === 1 ? (nl ? 'beoordeling' : 'evaluation') : nl ? 'beoordelingen' : 'evaluations'}
                  </span>
                )}
              </div>
              <p className="m-0 mt-0.5 text-xs text-muted">
                {nl
                  ? 'Leest je tijdpuntevaluaties, oordeel en oorspronkelijk idee en berekent een voorstel voor de volgende versie.'
                  : 'Reads your timepoint evaluations, review flags, and original brief to propose next-version weights.'}
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Input
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder={nl ? 'Focus (optioneel), bv. langere houdbaarheid of zachtere opening…' : 'Focus (optional), e.g. longer longevity or softer opening…'}
              maxLength={350}
              className="!h-8 min-w-[200px] flex-1 bg-solid text-xs"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void runAiAnalyze()}
              disabled={aiBusy}
              aria-busy={aiBusy}
            >
              <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
              {aiBusy ? (nl ? 'Analyseren…' : 'Analyzing…') : nl ? 'Analyseer batch met AI' : 'Analyze batch with AI'}
            </Button>
          </div>

          {aiError && (
            <p role="alert" className="mt-2.5 mb-0 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
              {aiError}
            </p>
          )}

          {aiAdvice && (
            <div className="mt-3 rounded-control border border-line bg-solid p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-ink">{aiAdvice.say}</strong>
                {aiAdvice.model && (
                  <span className="text-2xs text-muted">{formatAiModelBadge(aiAdvice.model)}</span>
                )}
              </div>
              {aiAdvice.analysis && (
                <p className="m-0 mb-2.5 text-xs leading-relaxed text-muted">{aiAdvice.analysis}</p>
              )}

              {aiAdvice.changes.length > 0 && (
                <ul className="m-0 mb-3 list-none divide-y divide-line/70 rounded-control border border-line p-0">
                  {aiAdvice.changes.map((c) => {
                    const prevG = currentGramsByMat.get(c.material_id) ?? 0;
                    return (
                      <li key={c.material_id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium text-ink">{c.name}</span>
                          {c.reason && <span className="block text-2xs text-muted">{c.reason}</span>}
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums">
                          <span className="text-muted">{actionLabel(c.action)}</span>
                          <span className="text-ink">
                            {f.g(prevG, { dp: 2, fixed: true })} → <strong>{f.g(c.suggested_grams, { dp: 2, fixed: true })}</strong>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleCreateVersion(true)}
                disabled={applyingAi || cloning}
                aria-busy={applyingAi}
              >
                <FlaskConical className="size-3.5" aria-hidden="true" />
                {applyingAi
                  ? L.revApplyVersionBusy
                  : nl
                    ? `Maak v${(formulaVersion ?? 1) + 1} met AI-voorstel`
                    : `Create v${(formulaVersion ?? 1) + 1} with AI proposal`}
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Secundair: de enige hoofdactie van de batchpagina hoort bij de fase (het Nu-paneel, BatchNow). */}
      {/* Direct vervolg: nieuwe formuleversie in The Lab met de gemarkeerde geuren */}
      {showApplyCta && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-fill/35 px-3.5 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <FlaskConical className="size-4 shrink-0 text-accent-ink" aria-hidden="true" />
              <span>{L.revApplyVersion}</span>
            </div>
            {formulaVersion != null && (
              <p className="m-0 mt-0.5 text-2xs text-muted">
                {L.revApplyVersionHint
                  .replace('{v}', String(formulaVersion))
                  .replace('{next}', String(formulaVersion + 1))}
              </p>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleCreateVersion(false)}
            aria-busy={cloning}
            disabled={cloning || applyingAi}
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
