'use client';

import { useActionState, useRef, useState } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/atelier';
import { Button, Card, ErrorSummary, Field, Input, chipClass, cx } from './ui';

export default function NewFormulaForm({ L, scents }: { L: Record<string, string>; scents: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const labels = scents.map((scent) => scent.label);
  const [scent, setScent] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({});
  const summary = useRef<HTMLDivElement>(null);
  const allErrors = { ...errors, ...state.errors };

  /* Eén klik op een geur vult de naam; typ je zelf een naam, dan blijft die staan. */
  const pick = (label: string) => {
    setScent(label);
    setName((current) => (!current.trim() || labels.includes(current.trim()) ? label : current));
    setErrors((current) => ({ ...current, name: undefined }));
  };

  const checkCode = (value: string) => (!value.trim() || /^[A-Za-z0-9]{2,8}$/.test(value.trim()) ? undefined : L.errFCode);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next = { code: checkCode(code), name: name.trim() || scent ? undefined : L.errFName };
    setErrors(next);
    if (next.code || next.name) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    }
  };

  return (
    <form action={action} onSubmit={submit} noValidate>
      <Card title={L.fNew}>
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

        <details className="mb-4">
          <summary className="py-1.5 text-[13px] font-semibold text-muted">{L.fCodeAdv}</summary>
          <div className="mt-2">
            <Field label={L.fCode} htmlFor="nf-code" help={L.fCodeAuto} error={allErrors.code}>
              <Input
                id="nf-code"
                name="code"
                type="text"
                value={code}
                maxLength={8}
                autoComplete="off"
                aria-invalid={Boolean(allErrors.code)}
                aria-describedby="nf-code-h nf-code-e"
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  if (errors.code) setErrors((current) => ({ ...current, code: checkCode(event.target.value) }));
                }}
                onBlur={(event) => setErrors((current) => ({ ...current, code: checkCode(event.target.value) }))}
              />
            </Field>
          </div>
        </details>

        <Button type="submit" variant="primary" aria-busy={pending} className={cx(pending && 'opacity-60')}>
          {pending ? L.loading : L.fCreate}
        </Button>
      </Card>
    </form>
  );
}
