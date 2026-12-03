'use client';

import { useActionState, useRef, useState } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/formulas';
import { Button, Card, ErrorSummary, Field, Input, Textarea, cx, describedBy } from '@/components/ui';

/**
 * Een idee begint met een naam. De inspiratie is optioneel en klapt pas open als je erop duwt.
 * De technische code maken we zelf; die hoort hier niet.
 */
export default function NewFormulaForm({ L }: { L: Record<string, string> }) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const [name, setName] = useState('');
  const [inspiration, setInspiration] = useState('');
  const [showInspiration, setShowInspiration] = useState(false);
  const [errors, setErrors] = useState<{ name?: string }>({});
  const summary = useRef<HTMLDivElement>(null);
  const allErrors = { ...errors, ...state.errors };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next = { name: name.trim() ? undefined : L.errFName };
    setErrors(next);
    if (next.name) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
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
            }}
          />
        </Field>

        {!showInspiration ? (
          <button
            type="button"
            onClick={() => setShowInspiration(true)}
            aria-expanded={false}
            className="mb-4 flex w-full items-center gap-2 rounded-control border border-line bg-fill/50 px-3 py-2 text-left text-[13px] text-muted transition-colors hover:bg-fill hover:text-ink"
          >
            <span className="text-[15px] leading-none" aria-hidden="true">
              +
            </span>
            {L.inspirationToggle}
          </button>
        ) : (
          <Field
            label={L.fInspiration}
            htmlFor="nf-inspiration"
            help={L.fInspirationHelp}
            action={
              <button
                type="button"
                onClick={() => setShowInspiration(false)}
                aria-expanded
                className="text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
              >
                {L.inspirationHide}
              </button>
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
        <input type="hidden" name="inspiration" value={inspiration} />

        <Button type="submit" variant="primary" aria-busy={pending} className={cx(pending && 'opacity-60')}>
          {pending ? L.loading : L.fCreateIdea}
        </Button>
      </Card>
    </form>
  );
}
