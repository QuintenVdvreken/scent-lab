'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Plus } from 'lucide-react';
import { Button, Drawer, cx } from '@/components/ui';

export interface BatchIdea {
  id: string;
  code: string;
  name: string;
  status: string;
  version: number;
  /** Regels met gram in de laatste versie: zonder formule valt er niets af te wegen. */
  lines: number;
}

const STATUS: Record<string, { nl: string; en: string; dot: string }> = {
  draft: { nl: 'Concept', en: 'Draft', dot: 'bg-muted' },
  testing: { nl: 'In test', en: 'Testing', dot: 'bg-warn' },
  approved: { nl: 'Goedgekeurd', en: 'Approved', dot: 'bg-success' },
};

/**
 * "Nieuwe batch" op het batchbord: kies het idee en je landt in The Lab met het
 * batchpaneel al open, in plaats van zelf via het Atelier te moeten zoeken.
 */
export default function NewBatchButton({ ideas, label, nl }: { ideas: BatchIdea[]; label: string; nl: boolean }) {
  const [open, setOpen] = useState(false);
  const ready = ideas.filter((idea) => idea.lines > 0);
  const notYet = ideas.filter((idea) => idea.lines === 0);

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        {label}
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={nl ? 'Van welk idee?' : 'From which idea?'}
        description={nl ? 'Je batch volgt de laatste versie van de formule.' : 'Your batch follows the latest version of the formula.'}
        size="sm"
        bodyClassName="p-3"
      >
        {ready.length ? (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {ready.map((idea) => {
              const status = STATUS[idea.status] ?? STATUS.draft;
              return (
                <li key={idea.id}>
                  <Link
                    href={`/app/atelier/${idea.id}?tab=lab&v=${idea.version}#make-batch`}
                    onClick={() => setOpen(false)}
                    className="group flex items-center gap-3 rounded-card px-3 py-2.5 text-ink no-underline transition-colors hover:bg-fill/70 hover:no-underline"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{idea.name}</span>
                      <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
                        <span className={cx('size-1.5 rounded-full', status.dot)} aria-hidden="true" />
                        {nl ? status.nl : status.en}
                        <span aria-hidden="true">·</span>
                        {nl ? `versie ${idea.version}` : `version ${idea.version}`}
                        <span aria-hidden="true">·</span>
                        {nl ? `${idea.lines} grondstoffen` : `${idea.lines} materials`}
                      </span>
                    </span>
                    <span className="text-[12px] text-muted tabular-nums">{idea.code}</span>
                    <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 px-3 py-4 text-[13.5px] text-muted">
            {nl ? 'Nog geen idee met een formule. Zet eerst grondstoffen in gram in The Lab.' : 'No idea with a formula yet. Put materials in grams in The Lab first.'}
          </p>
        )}

        {notYet.length > 0 && (
          <div className="mt-4 border-t border-line px-3 pt-3">
            <p className="m-0 mb-1.5 text-[12.5px] text-muted">{nl ? 'Nog zonder formule' : 'No formula yet'}</p>
            <ul className="m-0 flex list-none flex-col p-0">
              {notYet.map((idea) => (
                <li key={idea.id}>
                  <Link
                    href={`/app/atelier/${idea.id}?tab=lab`}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between gap-3 py-1.5 text-[13.5px] text-ink no-underline hover:no-underline"
                  >
                    <span className="truncate">{idea.name}</span>
                    <span className="shrink-0 text-[12.5px] font-medium text-accent-ink">{nl ? 'Open The Lab' : 'Open The Lab'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Drawer>
    </>
  );
}
