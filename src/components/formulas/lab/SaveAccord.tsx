'use client';

import { useState } from 'react';
import { Button, Dialog, Field, Input } from '@/components/ui';
import type { LText } from '@/lib/i18n/wp/m';

/** De geuren van nu bewaren als akkoord, om later in dezelfde verhouding terug te zetten. */
export function SaveAccord({ open, onClose, onSave, busy, l }: { open: boolean; onClose: () => void; onSave: (name: string) => Promise<boolean>; busy: boolean; l: LText }) {
  const [name, setName] = useState('');
  return (
    <Dialog open={open} onClose={onClose} title={l.lAccSaveTitle}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          void onSave(name.trim()).then((ok) => {
            if (!ok) return;
            setName('');
            onClose();
          });
        }}
      >
        <p className="m-0 mb-4 text-sm text-muted">{l.lAccSaveHelp}</p>
        <Field label={l.lAccName} htmlFor="accord-name">
          <Input id="accord-name" value={name} maxLength={80} autoFocus placeholder={l.lAccNamePh} onChange={(event) => setName(event.target.value)} />
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onClose}>{l.lCancel}</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {l.lSave}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
