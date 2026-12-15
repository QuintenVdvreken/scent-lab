'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { turnOnModule } from '@/app/actions/modules';
import type { Modules } from '@/lib/modules';
import { Button, Notice } from '@/components/ui';

/** De enige primaire knop op de pagina van een module die uit staat: zet hem aan en toont de pagina meteen. */
export default function TurnOnModule({ module, label, errorText }: { module: keyof Modules; label: string; errorText: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="mt-4 flex flex-col items-start gap-3">
      <Button
        variant="primary"
        aria-busy={pending}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            const result = await turnOnModule(module).catch(() => ({ ok: false }));
            if (result.ok) router.refresh();
            else setFailed(true);
          })
        }
      >
        {label}
      </Button>
      {failed && (
        <Notice tone="bad" role="alert">
          {errorText}
        </Notice>
      )}
    </div>
  );
}
