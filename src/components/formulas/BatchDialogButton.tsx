'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

/** Opent de batchdialoog in de lab-editor. Sta je op een andere tab, dan gaan we eerst naar het lab. */
export default function BatchDialogButton({ label, labHref }: { label: string; labHref: string }) {
  const router = useRouter();
  return (
    <Button
      variant="primary"
      onClick={() => {
        const trigger = document.getElementById('lab-batch-trigger');
        if (trigger) trigger.click();
        else router.push(labHref);
      }}
    >
      {label}
    </Button>
  );
}
