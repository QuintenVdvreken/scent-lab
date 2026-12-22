'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Drawer, DrawerActions, Notice } from '@/components/ui';
import { markAiNoticeSeen, turnOffLumenFromNotice } from '@/app/actions/prefs';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

/**
 * Eenmalige AI-melding (WP-E). Elke knop die iets naar een AI-dienst stuurt, roept eerst
 * `if (!(await requestAiNotice())) return;` aan. De eerste keer verschijnt een paneel dat zegt wat er
 * meegaat; daarna nooit meer (profiles.layout.ai_notice_v2, met localStorage als vangnet).
 * v2: sinds Lumen op elke pagina staat, gaat er meer mee; iedereen ziet de nieuwe tekst één keer.
 * Zonder host (buiten /app), als de melding al gezien is of als Lumen uit staat, gaat de oproep meteen door:
 * de server weigert dan zelf met 'ai-off'.
 */

const STORAGE_KEY = 'scentlab.ai_notice_v2';

let host: { open: () => Promise<boolean> } | null = null;
let serverSeen = false;
let localSeen = false;
let aiOn = true;
let pending: Promise<boolean> | null = null;

function storedSeen(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export async function requestAiNotice(): Promise<boolean> {
  if (!host || !aiOn || serverSeen || localSeen) return true;
  if (storedSeen()) {
    localSeen = true;
    return true;
  }
  if (!pending) pending = host.open().finally(() => { pending = null; });
  return pending;
}

function strings() {
  /* Alleen aangeroepen vanuit het paneel, dus altijd in de browser. */
  return document.documentElement.lang === 'nl' ? eNl : eEn;
}

export function AiNoticeHost({ seen, aiEnabled }: { seen: boolean; aiEnabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<null | 'ok' | 'off'>(null);
  const [error, setError] = useState(false);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const [E, setE] = useState<typeof eEn>(eEn);

  useEffect(() => {
    serverSeen = seen;
    aiOn = aiEnabled;
  }, [seen, aiEnabled]);

  useEffect(() => {
    host = {
      open: () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setE(strings());
          setError(false);
          setOpen(true);
        }),
    };
    return () => {
      host = null;
      resolver.current?.(false);
      resolver.current = null;
    };
  }, []);

  function finish(value: boolean) {
    resolver.current?.(value);
    resolver.current = null;
    setOpen(false);
  }

  async function gotIt() {
    setBusy('ok');
    localSeen = true;
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* privémodus: de databasevlag volstaat */
    }
    /* Ook als bewaren mislukt gaat de vraag door: localStorage onthoudt het op dit toestel. */
    await markAiNoticeSeen().catch(() => null);
    setBusy(null);
    finish(true);
  }

  async function turnOff() {
    setBusy('off');
    setError(false);
    const res = await turnOffLumenFromNotice().catch(() => ({ ok: false }));
    setBusy(null);
    if (!res.ok) {
      setError(true);
      return;
    }
    aiOn = false;
    finish(false);
    router.refresh();
  }

  return (
    <Drawer open={open} onClose={() => finish(false)} title={E.eAiNoticeTitle} size="sm" ask={false}>
      <div className="grid gap-3 text-base leading-relaxed text-ink">
        <p className="m-0">{E.eAiNoticeBody}</p>
        <p className="m-0 text-muted">{E.eAiNoticeNever}</p>
        <p className="m-0">
          <Link href="/privacy#ai" target="_blank" rel="noopener" className="font-medium text-accent-ink">
            {E.eAiNoticeLink}
          </Link>
        </p>
        {error && (
          <Notice tone="bad" role="alert">
            {E.eAiNoticeError}
          </Notice>
        )}
      </div>
      <DrawerActions>
        <Button onClick={turnOff} disabled={busy === 'ok'} aria-busy={busy === 'off'}>
          {E.eAiNoticeOff}
        </Button>
        <Button variant="primary" onClick={gotIt} disabled={busy === 'off'} aria-busy={busy === 'ok'}>
          {E.eAiNoticeOk}
        </Button>
      </DrawerActions>
    </Drawer>
  );
}
