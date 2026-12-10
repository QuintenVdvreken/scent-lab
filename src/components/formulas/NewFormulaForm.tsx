'use client';

import { useActionState, useRef, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { createFormula, type FormulaState } from '@/app/actions/formulas';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { Button, Card, ErrorSummary, Field, Input, Textarea, cx, describedBy } from '@/components/ui';

/**
 * Een idee begint met een naam. De inspiratie is optioneel en klapt pas open als je erop duwt,
 * of je laat AI op basis van naam en steekwoorden een parfum-brief schrijven.
 */
export default function NewFormulaForm({
  L,
  locale = 'nl',
  aiEnabled = true,
}: {
  L: Record<string, string>;
  locale?: string;
  aiEnabled?: boolean;
}) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const [name, setName] = useState('');
  const [inspiration, setInspiration] = useState('');
  const [showInspiration, setShowInspiration] = useState(false);
  const [errors, setErrors] = useState<{ name?: string }>({});
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [undoInspiration, setUndoInspiration] = useState<string | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const allErrors = { ...errors, ...state.errors };
  const nl = locale === 'nl';

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next = { name: name.trim() ? undefined : L.errFName };
    setErrors(next);
    if (next.name) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    }
  };

  const runAiConcept = async () => {
    if (aiBusy) return;
    if (!name.trim() && !inspiration.trim()) {
      setAiError(
        nl
          ? 'Vul eerst een naam of enkele steekwoorden in zodat AI een idee kan uitwerken.'
          : 'Enter a name or a few keywords first so AI can draft an idea.',
      );
      return;
    }
    setShowInspiration(true);
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'new_concept',
          formulaName: name.trim(),
          brief: inspiration.trim(),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        brief?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok || !body.brief) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      setUndoInspiration(inspiration);
      setInspiration(body.brief);
    } catch {
      setAiError(nl ? 'Netwerkfout bij het uitwerken van je idee.' : 'Network error drafting concept.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <form action={action} onSubmit={submit} noValidate>
      <Card title={L.newIdeaTitle}>
        <ErrorSummary ref={summary} title={state.error ?? L.summaryTitle} errors={allErrors} prefix="nf-" />

        <Field label={L.fNameLabel} htmlFor="nf-name" help={L.fNameHelp} error={allErrors.name}>
          <Input
            id="nf-name"
            name="name"
            type="text"
            value={name}
            placeholder={L.fNamePh}
            autoComplete="off"
            aria-invalid={Boolean(allErrors.name)}
            aria-describedby={describedBy('nf-name', L.fNameHelp, allErrors.name)}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
              if (aiError) setAiError(null);
            }}
          />
        </Field>

        {!showInspiration ? (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowInspiration(true)}
              aria-expanded={false}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-control border border-line bg-fill/50 px-3 py-2 text-left text-[13px] text-muted transition-colors hover:bg-fill hover:text-ink"
            >
              <span className="text-[15px] leading-none" aria-hidden="true">
                +
              </span>
              {L.inspirationToggle}
            </button>
            {aiEnabled && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void runAiConcept()}
                disabled={aiBusy}
                aria-busy={aiBusy}
              >
                <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
                {aiBusy ? (nl ? 'Schrijven…' : 'Drafting…') : nl ? 'Werk idee uit met AI' : 'Draft idea with AI'}
              </Button>
            )}
          </div>
        ) : (
          <Field
            label={L.fInspiration}
            htmlFor="nf-inspiration"
            help={L.fInspirationHelp}
            action={
              <div className="flex items-center gap-2">
                {undoInspiration !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspiration(undoInspiration);
                      setUndoInspiration(null);
                    }}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-ink"
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    {nl ? 'Terugdraaien' : 'Undo'}
                  </button>
                )}
                {aiEnabled && (
                  <button
                    type="button"
                    onClick={() => void runAiConcept()}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent-ink hover:underline disabled:opacity-60"
                  >
                    <Sparkles className="size-3" aria-hidden="true" />
                    {aiBusy
                      ? nl ? 'Uitwerken…' : 'Drafting…'
                      : inspiration.trim()
                        ? nl ? 'Verfijn met AI' : 'Expand with AI'
                        : nl ? 'Schrijf met AI' : 'Draft with AI'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowInspiration(false)}
                  aria-expanded
                  className="text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
                >
                  {L.inspirationHide}
                </button>
              </div>
            }
          >
            <Textarea
              id="nf-inspiration"
              rows={4}
              maxLength={2000}
              value={inspiration}
              placeholder={L.fInspirationPh}
              className="resize-y"
              onChange={(event) => setInspiration(event.target.value)}
            />
          </Field>
        )}

        {aiError && (
          <p role="alert" className="mt-0 mb-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
            {aiError}
          </p>
        )}

        <input type="hidden" name="inspiration" value={inspiration} />

        <Button type="submit" variant="primary" aria-busy={pending} className={cx(pending && 'opacity-60')}>
          {pending ? L.loading : L.fCreateIdea}
        </Button>
      </Card>
    </form>
  );
}
