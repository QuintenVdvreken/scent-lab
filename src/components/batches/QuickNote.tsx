'use client';

import { useRef, useState } from 'react';
import { Button, Drawer, DrawerActions, Field, Notice, Textarea } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';
import { NOTES_MAX, notesStore, stampNote, useNotes } from './notesStore';
import { useReturnFocus } from './now/focus';

/**
 * Snelle notitie (Nu-paneel en weegmodus): zet "[17 dec 14:32] tekst" onder de notities van de batch, via de
 * gedeelde notitiewinkel. Past het niet meer onder de grens van 2 000 tekens, dan zegt het paneel dat en
 * bewaart het niets (er wordt nooit stil afgeknipt).
 */
export default function QuickNote({
  batchId,
  notes,
  open,
  onClose,
  locale,
  L,
}: {
  batchId: string;
  /** De notities van de server (zaait de gedeelde winkel). */
  notes: string;
  open: boolean;
  onClose: () => void;
  locale: string;
  L: Record<string, string>;
}) {
  useNotes(batchId, notes);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const finalFocus = useReturnFocus(open);

  const close = () => {
    setText('');
    setError(null);
    onClose();
  };

  const add = async () => {
    if (!text.trim()) {
      field.current!.focus();
      return;
    }
    setBusy(true);
    const res = await notesStore(batchId).append(stampNote(text, new Date(), locale));
    setBusy(false);
    if (res === 'full') {
      setError(L.hNotesFull.replace('{max}', String(NOTES_MAX)));
      return;
    }
    if (res === 'error') {
      setError(L.errSave);
      return;
    }
    pushToast({ message: L.hNoteAdded, tone: 'ok' });
    close();
  };

  return (
    <Drawer open={open} onClose={close} title={L.hQuickNote} description={L.hQuickNoteHelp} size="sm" initialFocus={field} finalFocus={finalFocus}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <Field label={L.hNote} htmlFor="qn-text">
          <Textarea
            ref={field}
            id="qn-text"
            rows={3}
            value={text}
            maxLength={500}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'qn-error' : undefined}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
          />
        </Field>
        {error && (
          <Notice tone="bad" role="alert">
            <span id="qn-error">{error}</span>
          </Notice>
        )}
        <DrawerActions>
          <Button onClick={close}>{L.cancel}</Button>
          <Button type="submit" variant="primary" aria-busy={busy} disabled={busy}>
            {L.hNoteAdd}
          </Button>
        </DrawerActions>
      </form>
    </Drawer>
  );
}
