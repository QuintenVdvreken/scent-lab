'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui';
import type { TuneOption } from '@/lib/ai/tune';
import { kText } from '@/lib/i18n/wp/k';
import { useTune } from './useTune';

/** Eén variant invullen vanuit wat je wilt ("zoeter"): Lumen zet er de beste toevoeging in, en jij past aan. */
export default function WishFill({ batchId, g, wish, name, onFill, nl }: { batchId: string; g: number | null; wish: string; name: string; onFill: (lines: TuneOption['lines']) => void; nl: boolean }) {
  const k = kText(nl);
  const lumen = useTune(batchId, nl);
  const [say, setSay] = useState('');
  const fillIn = async () => {
    setSay('');
    const answer = await lumen.ask({ kind: 'adjust', wish, g: g! });
    if (!answer) return;
    const best = answer.options[0];
    setSay(best ? best.why || best.title : k.kTuneNothing);
    if (best) onFill(best.lines);
  };
  return (
    <div>
      <Button onClick={() => void fillIn()} disabled={!wish || g == null || lumen.busy} aria-busy={lumen.busy} aria-label={`${k.kTuneFill}, ${name}`}>
        <Sparkles aria-hidden="true" />
        {lumen.busy ? k.kTuneBusy : k.kTuneFill}
      </Button>
      {(say || lumen.error) && (
        <p role={say ? 'status' : 'alert'} className={say ? 'm-0 mt-2 text-sm text-ink' : 'm-0 mt-2 text-sm font-medium text-danger'}>
          {say || lumen.error}
        </p>
      )}
    </div>
  );
}
