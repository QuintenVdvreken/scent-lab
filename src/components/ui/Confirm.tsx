'use client';

import { useEffect, useState } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { buttonClass } from './index';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Rood voor iets dat niet terug kan (verwijderen, de blinde test verklappen). */
  danger?: boolean;
}

interface Request extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

type Listener = (request: Request) => void;
const listeners = new Set<Listener>();

const isNl = () => typeof document !== 'undefined' && document.documentElement.lang === 'nl';

/**
 * Vraag om bevestiging in de stijl van de app, in plaats van de grijze browserpop-up.
 * Geeft `true` terug als de gebruiker bevestigt. Zonder gemonteerde provider valt het terug op window.confirm.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (!listeners.size) return Promise.resolve(window.confirm([options.title, options.body].filter(Boolean).join('\n\n')));
  return new Promise((resolve) => {
    for (const listener of listeners) listener({ ...options, resolve });
  });
}

/** Eén bevestigingsvenster voor de hele app; staat in de root-layout naast de meldingen. */
export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const listener: Listener = (next) => {
      setRequest((current) => {
        current?.resolve(false);
        return next;
      });
      setOpen(true);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const settle = (ok: boolean) => {
    request?.resolve(ok);
    /* Er is altijd een verzoek als het venster een knop toont. */
    setRequest((current) => ({ ...current!, resolve: () => {} }));
    setOpen(false);
  };

  const nl = isNl();

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && settle(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-[90] bg-black/35 backdrop-blur-[3px] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <AlertDialog.Popup className="card popover fixed top-1/2 left-1/2 z-[91] w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-shell p-5 text-ink shadow-lift outline-none transition-[opacity,transform] duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <AlertDialog.Title className="m-0 text-lg font-semibold">{request?.title}</AlertDialog.Title>
          {request?.body && <AlertDialog.Description className="m-0 mt-1.5 text-base text-muted">{request.body}</AlertDialog.Description>}
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Close className={buttonClass('secondary')}>{request?.cancelLabel ?? (nl ? 'Annuleren' : 'Cancel')}</AlertDialog.Close>
            <button type="button" className={buttonClass(request?.danger ? 'danger' : 'primary')} onClick={() => settle(true)}>
              {request?.confirmLabel ?? (nl ? 'Doorgaan' : 'Continue')}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
