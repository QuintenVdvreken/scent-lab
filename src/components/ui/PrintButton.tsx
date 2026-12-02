'use client';

import { Button } from '@/components/ui';

export default function PrintButton({ label }: { label: string }) {
  return (
    <Button variant="primary" className="print:hidden" onClick={() => window.print()}>
      {label}
    </Button>
  );
}
