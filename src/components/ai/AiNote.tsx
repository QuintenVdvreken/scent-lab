'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { cx } from '@/components/ui';

export interface AiNoteData {
  say: string;
  reasoning?: string;
  contextUsed?: string[];
  model?: string | null;
}

/** Wat Lumen net deed, met het model en een uitklapbare “Waarom?”. Overal dezelfde vorm. */
export function AiNote({ note, nl, onDismiss, className }: { note: AiNoteData; nl: boolean; onDismiss?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const hasWhy = Boolean(note.reasoning || note.contextUsed?.length);
  return (
    <div className={cx('animate-pop-in rounded-control bg-tint/50 px-3 py-2 text-[12.5px]', className)} role="status">
      <div className="flex items-start gap-2">
        <p className="m-0 min-w-0 flex-1 text-ink">{note.say}</p>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={nl ? 'Sluiten' : 'Dismiss'}
            className="-mr-1 grid size-5 shrink-0 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        )}
      </div>
      {(note.model || hasWhy) && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
          {note.model && <span>{formatAiModelBadge(note.model)}</span>}
          {hasWhy && (
            <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="font-medium text-accent-ink hover:underline">
              {open ? (nl ? 'Verberg uitleg' : 'Hide reasoning') : nl ? 'Waarom?' : 'Why?'}
            </button>
          )}
        </div>
      )}
      {open && hasWhy && (
        <div className="mt-1.5 animate-fade-in space-y-1 text-[12px] leading-relaxed text-muted">
          {note.reasoning && <p className="m-0 text-ink/85">{note.reasoning}</p>}
          {note.contextUsed && note.contextUsed.length > 0 && (
            <p className="m-0 text-[11px]">
              {nl ? 'Gebruikt: ' : 'Used: '}
              {note.contextUsed.join(' · ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
