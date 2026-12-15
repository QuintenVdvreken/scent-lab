'use client';

import { useActionState, useRef, useState } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/formulas';
import { Actions, Button, Card, ErrorSummary, Field, Input, cx, describedBy } from '@/components/ui';

/**
 * Een idee begin je met een naam, meer niet. Eén zin over wat je wil maken mag, maar hoeft niet:
 * het bord helpt je daarna verder. Geen AI hier: het idee komt van jou.
 */
export default function NewFormulaForm({
  L,
  locale = 'en',
  bare = false,
  onCancel,
}: {
  L: Record<string, string>;
  locale?: string;
  /** In een dialoog: zonder kaartkader. */
  bare?: boolean;
  /** In een paneel: Annuleren links van de hoofdknop. */
  onCancel?: () => void;
}) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<{ name?: string }>({});
  const summary = useRef<HTMLDivElement>(null);
  const allErrors = { ...errors, ...state.errors };
  const nl = locale === 'nl';
  const nameHelp = nl ? 'Een werktitel is genoeg. Je kan hem later nog wijzigen.' : 'A working title is enough. You can change it later.';
  const sentenceHelp = nl ? 'Mag leeg blijven: op het bord kan je kaartjes trekken of dit-of-dat spelen.' : 'Can stay empty: on the board you can draw cards or play this or that.';

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next = { name: name.trim() ? undefined : L.errFName };
    setErrors(next);
    if (next.name) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    }
  };

  const fields = (
    <>
      <ErrorSummary ref={summary} title={state.error ?? L.summaryTitle} errors={allErrors} prefix="nf-" />

      <Field label={nl ? 'Naam van je idee' : 'Name of your idea'} htmlFor="nf-name" help={nameHelp} error={allErrors.name}>
        <Input
          id="nf-name"
          name="name"
          type="text"
          value={name}
          maxLength={120}
          placeholder={nl ? 'bv. Zomeravond aan zee' : 'e.g. Summer evening by the sea'}
          autoComplete="off"
          autoFocus
          aria-invalid={Boolean(allErrors.name)}
          aria-describedby={describedBy('nf-name', nameHelp, allErrors.name)}
          onChange={(event) => {
            setName(event.target.value);
            if (errors.name) setErrors((current) => ({ ...current, name: undefined }));
          }}
        />
      </Field>

      <Field label={nl ? 'In één zin (optioneel)' : 'In one line (optional)'} htmlFor="nf-inspiration" help={sentenceHelp}>
        <Input
          id="nf-inspiration"
          name="inspiration"
          type="text"
          maxLength={240}
          autoComplete="off"
          placeholder={nl ? 'Wat wil je maken?' : 'What do you want to make?'}
          aria-describedby={describedBy('nf-inspiration', sentenceHelp)}
        />
      </Field>

      {state.error && !state.errors && (
        <p role="alert" className="mt-0 mb-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}

      <Actions inDrawer={Boolean(bare)}>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={pending} className="mr-auto">
            {L.cancel}
          </Button>
        )}
        <Button type="submit" variant="primary" aria-busy={pending} disabled={pending} className={cx(pending && 'opacity-60')}>
          {pending ? L.loading : L.cCreateIdea}
        </Button>
      </Actions>
    </>
  );

  return (
    <form action={action} onSubmit={submit} noValidate>
      {bare ? fields : <Card title={L.newIdeaTitle}>{fields}</Card>}
    </form>
  );
}
