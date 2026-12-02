'use client';

import { FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui';

export default function BatchDialogButton({ label }: { label: string }) {
  return (
    <Button
      variant="primary"
      onClick={() => window.dispatchEvent(new CustomEvent('scentlab:open-batch'))}
    >
      <FlaskConical className="size-4" aria-hidden="true" />
      {label}
    </Button>
  );
}
