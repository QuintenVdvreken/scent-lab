'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createFormula, type FormulaState } from '@/app/actions/formulas';
import MotifPicker from '@/components/materials/MotifPicker';
import type { MotifKey } from '@/lib/materials/photos';
import { Actions, AutoTextarea, Button, CONTROL, Card, ErrorSummary, Field, Input, cx, describedBy } from '@/components/ui';

const MAX = 2000;

/**
 * Een idee begin je met een naam, een paar regels tekst of een paar geuren op foto. Zonder naam nemen we
 * je eerste woorden, of de geuren. Geen AI hier: het idee komt van jou.
 */
export default function NewFormulaForm({
  L,
  nl = false,
  start,
  bare = false,
  onCancel,
}: {
  L: Record<string, string>;
  nl?: boolean;
  /** Vooraf ingevuld, bv. uit een voorstel van Lumen. */
  start?: { name: string; notes: string };
  /** In een dialoog: zonder kaartkader. */
  bare?: boolean;
  /** In een paneel: Annuleren links van de hoofdknop. */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const [name, setName] = useState(start?.name ?? '');
  const [text, setText] = useState(start?.notes ?? '');
  const [scents, setScents] = useState<MotifKey[]>([]);
  const [empty, setEmpty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const created = state.ok ? state.id : null;
  const failed = state.ok ? {} : state;
  /* Bezig tot de nieuwe pagina er staat: het formulier verdwijnt dan samen met deze pagina of het venster. */
  const busy = pending || created !== null;
  const errors = { ...failed.errors, ...(empty && { name: L.kIdeaEmpty }) };

  useEffect(() => {
    /* Een idee is een werkplek, geen editor: je landt op het overzicht met je inspiratie en bord. */
    if (created) router.push(`/app/atelier/${created}`);
  }, [created, router]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const missing = !name.trim() && !text.trim() && !scents.length;
    setEmpty(missing);
    if (missing) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    }
  };

  const fields = (
    <>
      <ErrorSummary ref={summary} title={L.summaryTitle} errors={errors} prefix="nf-" />

      <Field label={L.kIdeaName} htmlFor="nf-name" help={L.kIdeaNameHelp} error={errors.name}>
        <Input
          id="nf-name"
          name="name"
          type="text"
          value={name}
          maxLength={120}
          placeholder={L.kIdeaNamePh}
          autoComplete="off"
          autoFocus
          aria-invalid={Boolean(errors.name)}
          aria-describedby={describedBy('nf-name', L.kIdeaNameHelp, errors.name)}
          onChange={(event) => {
            setName(event.target.value);
            setEmpty(false);
          }}
        />
      </Field>

      <Field
        label={L.kIdeaWhat}
        htmlFor="nf-inspiration"
        action={text.length >= 1800 && <span className="text-xs tabular-nums text-muted">{`${text.length} / ${MAX}`}</span>}
      >
        <AutoTextarea
          id="nf-inspiration"
          name="inspiration"
          minRows={4}
          maxLength={MAX}
          value={text}
          placeholder={L.kIdeaWhatPh}
          className={cx(CONTROL, 'py-2')}
          onChange={(event) => {
            setText(event.target.value);
            setEmpty(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              form.current!.requestSubmit();
            }
          }}
        />
      </Field>

      <MotifPicker
        value={scents}
        nl={nl}
        onChange={(next) => {
          setScents(next);
          setEmpty(false);
        }}
      />
      <input type="hidden" name="scents" value={scents.join(',')} />

      {failed.error && (
        <p role="alert" className="mt-0 mb-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {failed.error}
        </p>
      )}

      <Actions inDrawer={Boolean(bare)}>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={busy} className="mr-auto">
            {L.cancel}
          </Button>
        )}
        <Button type="submit" variant="primary" aria-busy={busy} disabled={busy}>
          {busy ? L.kIdeaCreating : L.cCreateIdea}
        </Button>
      </Actions>
    </>
  );

  return (
    <form ref={form} action={action} onSubmit={submit} noValidate>
      {bare ? fields : <Card title={L.newIdeaTitle}>{fields}</Card>}
    </form>
  );
}
