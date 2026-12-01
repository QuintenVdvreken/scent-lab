'use client';

import { useActionState, useRef, useState } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/atelier';
import { Button, Card, ErrorSummary, Field, Input, Textarea, chipClass, cx } from './ui';

/**
 * Een idee begint klein: kies een geurfamilie, geeft het een naam en schrijft op wat je voor ogen hebt.
 * De technische code maken we zelf; die hoort niet in dit gesprek.
 */
export default function NewFormulaForm({ L, scents }: { L: Record<string, string>; scents: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const labels = scents.map((scent) => scent.label);
  const [scent, setScent] = useState('');
  const [name, setName] = useState('');
  const [inspiration, setInspiration] = useState('');
  const [errors, setErrors] = useState<{ name?: string }>({});
  const summary = useRef<HTMLDivElement>(null);
  const allErrors = { ...errors, ...state.errors };

  /* Eén klik op een geur vult de naam; typ je zelf een naam, dan blijft die staan. */
  const pick = (label: string) => {
    setScent(label);
    setName((current) => (!current.trim() || labels.includes(current.trim()) ? label : current));
    setErrors((current) => ({ ...current, name: undefined }));
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next = { name: name.trim() || scent ? undefined : L.errFName };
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

        <Field label={L.fScent} help={L.fScentHelp}>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={L.fScent}>
            {scents.map((option) => (
              <button key={option.key} type="button" className={chipClass(scent === option.label)} aria-pressed={scent === option.label} onClick={() => pick(option.label)}>
                {option.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label={L.fNameLabel} htmlFor="nf-name" help={L.fNameHelp} error={allErrors.name}>
          <Input
            id="nf-name"
            name="name"
            type="text"
            value={name}
            placeholder={scent || L.fNamePh}
            autoComplete="off"
            aria-invalid={Boolean(allErrors.name)}
            aria-describedby="nf-name-h nf-name-e"
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
            }}
          />
        </Field>
        <input type="hidden" name="scent" value={scent} />

        <Field label={L.fInspiration} htmlFor="nf-inspiration" help={L.fInspirationHelp}>
          <Textarea
            id="nf-inspiration"
            name="inspiration"
            rows={4}
            maxLength={2000}
            value={inspiration}
            placeholder={L.fInspirationPh}
            className="resize-y"
            onChange={(event) => setInspiration(event.target.value)}
          />
        </Field>

        <Button type="submit" variant="primary" aria-busy={pending} className={cx(pending && 'opacity-60')}>
          {pending ? L.loading : L.fCreateIdea}
        </Button>
      </Card>
    </form>
  );
}
