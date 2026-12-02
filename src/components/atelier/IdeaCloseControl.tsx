'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { setFormulaStatus } from '@/app/actions/formulas';
import { useToast } from '@/components/common/useToast';
import { Button, Notice } from '@/components/ui';

export function IdeaCloseButton({
  formulaId,
  status,
  L,
}: {
  formulaId: string;
  status: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [busy, setBusy] = useState(false);
  const closed = status === 'approved' || status === 'archived';

  const toggle = async () => {
    setBusy(true);
    const next = closed ? 'testing' : 'approved';
    const res = await setFormulaStatus(formulaId, next);
    setBusy(false);
    if (!res.ok) {
      flash(L.errSave);
      return;
    }
    flash(closed ? L.bReopenIdea : L.bIdeaClosed);
    router.refresh();
  };

  return (
    <>
      <Button
        variant={closed ? 'outline' : 'tinted'}
        onClick={() => void toggle()}
        aria-busy={busy}
      >
        {closed ? (
          <>
            <RotateCcw className="size-4" aria-hidden="true" />
            {L.ideaReopenBtn}
          </>
        ) : (
          <>
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {L.ideaCloseBtn}
          </>
        )}
      </Button>
      {node}
    </>
  );
}

export function IdeaClosedBanner({
  formulaId,
  L,
}: {
  formulaId: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [busy, setBusy] = useState(false);

  const reopen = async () => {
    setBusy(true);
    const res = await setFormulaStatus(formulaId, 'testing');
    setBusy(false);
    if (!res.ok) {
      flash(L.errSave);
      return;
    }
    flash(L.bReopenIdea);
    router.refresh();
  };

  return (
    <>
      <Notice tone="ok" role="status">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
            {L.ideaClosedBanner}
          </span>
          <Button size="sm" variant="outline" onClick={() => void reopen()} aria-busy={busy}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {L.ideaReopenBtn}
          </Button>
        </div>
      </Notice>
      {node}
    </>
  );
}
