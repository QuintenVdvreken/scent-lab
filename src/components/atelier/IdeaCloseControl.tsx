'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { setFormulaStatus } from '@/app/actions/formulas';
import { useToast } from '@/components/common/useToast';
import { Button } from '@/components/ui';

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
  L,
}: {
  formulaId?: string;
  L: Record<string, string>;
}) {
  return (
    <div className="mb-4 flex items-center gap-2 rounded-control border border-success/25 bg-success/8 px-3.5 py-2 text-[13px] font-medium text-ink" role="status">
      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
      <span>{L.ideaClosedBanner}</span>
    </div>
  );
}
