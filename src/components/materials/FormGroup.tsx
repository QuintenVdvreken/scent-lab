'use client';

import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '@/components/ui';

/**
 * Een inklapbaar deel van een formulier: dicht zie je één regel met wat erin staat.
 * De velden blijven altijd gemonteerd (`hidden`), want wat niet in de DOM staat wordt leeg bewaard.
 */
export default function FormGroup({
  id,
  name,
  title,
  summary,
  open,
  onToggle,
  warn,
  children,
}: {
  /** Anker, bv. #m-ifra uit de batchcontrole. */
  id: string;
  /** Sleutel van de groep; een link naar een veld erin klapt de groep open. */
  name: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  /** Korte tekst bij een geel bolletje als hier nog iets ontbreekt. */
  warn?: string | null;
  children: ReactNode;
}) {
  return (
    <section id={id} data-group={name} className="card scroll-mt-20 rounded-card">
      <h2 className="m-0 text-base font-semibold">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${id}-body`} className="flex min-h-13 w-full items-center gap-3 px-5 py-3 text-left">
          <span className="shrink-0">{title}</span>
          <span className="ml-auto flex min-w-0 items-center gap-1.5 text-sm font-normal text-muted">
            {warn && <span className="size-2 shrink-0 rounded-full bg-warn" aria-hidden="true" />}
            <span className="truncate">{[warn, summary].filter(Boolean).join(' · ')}</span>
          </span>
          <ChevronDown className={cx('size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h2>
      <div id={`${id}-body`} hidden={!open} className="border-t border-line px-5 pt-4 pb-3">
        {children}
      </div>
    </section>
  );
}
