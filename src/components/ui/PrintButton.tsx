'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui';

/** Afdrukken is nooit de hoofdactie van een scherm: standaard rustig. */
export default function PrintButton({ label, variant = 'quiet', size = 'sm' }: { label: string; variant?: 'secondary' | 'quiet'; size?: 'sm' | 'md' }) {
  return (
    <Button variant={variant} size={size} className="print:hidden" onClick={() => window.print()}>
      <Printer className="size-3.5" aria-hidden="true" />
      {label}
    </Button>
  );
}
