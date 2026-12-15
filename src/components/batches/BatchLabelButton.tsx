'use client';

import { useState } from 'react';
import { QrCode } from 'lucide-react';
import { Button } from '@/components/ui';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';

export default function BatchLabelButton({
  title,
  label,
  studio,
}: {
  title: string;
  label: string;
  studio: Omit<BottleLabelStudioProps, 'embedded'>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <QrCode className="size-4" aria-hidden="true" />
        {label}
      </Button>
      <BottleLabelDialog open={open} onClose={() => setOpen(false)} title={title} studio={studio} />
    </>
  );
}
