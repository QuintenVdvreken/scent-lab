'use client';

import { useActionState, useEffect, useRef, useState, type RefObject } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/formulas';
import MotifPicker from '@/components/materials/MotifPicker';
import type { MotifKey } from '@/lib/materials/photos';
import { Actions, AutoTextarea, Button, CONTROL, Card, ErrorSummary, Field, Input, cx, describedBy } from '@/components/ui';

const MAX = 2000;

/** Wat er al ingevuld staat. */
export interface IdeaDraft {
  name: string;
  text: string;
  scents: MotifKey[];
}

/**
 * Een idee begin je met een naam, een paar regels tekst of een paar geuren op foto. Zonder naam nemen we
 * je eerste woorden, of de geuren. Geen AI hier: het idee komt van jou.
 */
export default function NewFormulaForm({
  L,
  nl = false,
  start,
  draft,
  bare = false,
  onCancel,
}: {
  L: Record<string, string>;
  nl?: boolean;
  /** Vooraf ingevuld, bv. uit een voorstel van Lumen. */
  start?: { name: string; notes: string };
  /** Bewaart wat je invult buiten het formulier, zodat een gesloten dialoog niets kwijtraakt. */
  draft?: RefObject<IdeaDraft | null>;
  /** In een dialoog: zonder kaartkader. */
  bare?: boolean;
  /** In een paneel: Annuleren links van de hoofdknop. */
  onCancel?: () => void;
}) {
  /* Bezig tot de nieuwe pagina er staat: de server stuurt zelf door. */
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const [name, setName] = useState(draft?.current?.name ?? start?.name ?? '');
  const [text, setText] = useState(draft?.current?.text ?? start?.notes ?? '');
  const [scents, setScents] = useState<MotifKey[]>(draft?.current?.scents ?? []);
  const [empty, setEmpty] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (draft) draft.current = { name, text, scents };
  }, [draft, name, text, scents]);
  const errors = { ...state.errors, ...(empty && { name: L.kIdeaEmpty }) };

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

      {state.error && (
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
        <Button type="submit" variant="primary" aria-busy={pending} disabled={pending}>
          {pending ? L.kIdeaCreating : L.cCreateIdea}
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
