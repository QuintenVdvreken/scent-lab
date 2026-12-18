'use client';

import { StickyNote } from 'lucide-react';
import { SaveIndicator, Textarea, cx } from '@/components/ui';
import { NOTES_MAX, NOTES_WARN, notesStore, useNotes } from './notesStore';

/**
 * Het tabblad Notities. Schrijft via de gedeelde notitiewinkel (notesStore), net als de snelle notitie in het
 * Nu-paneel en in de weegmodus: zo gaat er niets verloren als je hier typt en ondertussen een notitie toevoegt.
 */
export default function BatchNotesCard({
  batchId,
  initialNotes,
  locked,
  locale = 'en',
  L,
}: {
  batchId: string;
  initialNotes: string;
  locked: boolean;
  locale?: string;
  L: Record<string, string>;
}) {
  const { text, save } = useNotes(batchId, initialNotes);
  const store = notesStore(batchId);
  const near = text.length >= NOTES_WARN;

  return (
    <section aria-labelledby="bn-card-title" className="card rounded-card p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="bn-standalone" id="bn-card-title" className="flex items-center gap-2 text-base font-semibold">
          <StickyNote className="size-4 text-accent-ink" aria-hidden="true" />
          {L.bNotes}
        </label>
        {!locked && <SaveIndicator state={save} nl={locale === 'nl'} onRetry={() => void store.flush()} />}
      </div>

      <Textarea
        id="bn-standalone"
        value={text}
        disabled={locked}
        rows={3}
        maxLength={NOTES_MAX}
        aria-describedby={near ? 'bn-count' : undefined}
        className="min-h-[82px] border border-line/60 bg-fill/25 font-sans text-sm focus:bg-solid"
        onChange={(event) => store.edit(event.target.value)}
        /* Vergrendeld staat het veld uit, dus er is dan niets om te bewaren. */
        onBlur={() => void store.flush()}
      />
      {near && (
        <p id="bn-count" className={cx('m-0 mt-1 text-right font-mono text-xs tabular-nums', text.length >= NOTES_MAX ? 'text-danger' : 'text-muted')}>
          {L.hNotesCount.replace('{n}', String(text.length)).replace('{max}', String(NOTES_MAX))}
        </p>
      )}
    </section>
  );
}
