'use client';

import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Drawer, Field, Input, chipClass, cx } from '@/components/ui';
import { num } from '@/lib/materials';
import { fill, kText } from '@/lib/i18n/wp/k';
import { useTune } from './useTune';

export interface RestItem {
  id: string;
  name: string;
}
const PRESETS = [14, 28, 42, 60];
const valid = (text: string) => {
  const days = num(text);
  return days != null && Number.isInteger(days) && days >= 1 && days <= 365 ? days : null;
};

/** Laten macereren: één batch, of alle varianten tegelijk met elk hun eigen aantal dagen. */
export default function MacerateDrawer({ open, onClose, items, defaultDays, aiEnabled, onStart, nl }: { open: boolean; onClose: () => void; items: RestItem[]; defaultDays: number; aiEnabled: boolean; onStart: (days: Record<string, number>) => Promise<void>; nl: boolean }) {
  const k = kText(nl);
  const [days, setDays] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setDays(Object.fromEntries(items.map((item) => [item.id, String(defaultDays)])));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const wrong = items.some((item) => valid(days[item.id] ?? '') == null);
  const start = async () => {
    setBusy(true);
    await onStart(Object.fromEntries(items.map((item) => [item.id, valid(days[item.id])!])));
    setBusy(false);
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={k.kRestTitle}
      description={items.length === 1 ? items[0].name : undefined}
      size="md"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            {k.kCancel}
          </Button>
          <Button variant="primary" onClick={() => void start()} disabled={busy || wrong} aria-busy={busy} aria-describedby={wrong ? 'rest-why' : undefined}>
            {items.length > 1 ? fill(k.kRestGoN, { n: items.length }) : k.kRestGo}
          </Button>
        </>
      }
    >
      <p className="m-0 mb-4 text-sm text-muted">{k.kRestHelp}</p>
      <div role="group" aria-label={items.length > 1 ? k.kRestAll : k.kRestDays} className="mb-5 flex flex-wrap items-center gap-1.5">
        {items.length > 1 && <span className="mr-1 text-sm font-medium text-ink">{k.kRestAll}</span>}
        {PRESETS.map((preset) => {
          const on = items.every((item) => days[item.id] === String(preset));
          return (
            <button key={preset} type="button" aria-pressed={on} onClick={() => setDays(Object.fromEntries(items.map((item) => [item.id, String(preset)])))} className={cx(chipClass(on), 'pointer-coarse:h-11')}>
              {fill(k.kRestN, { n: preset })}
            </button>
          );
        })}
      </div>
      <div className="grid gap-4">
        {items.map((item) => (
          <RestRow key={item.id} item={item} label={items.length > 1 ? item.name : k.kRestDays} value={days[item.id] ?? ''} onChange={(value) => setDays((cur) => ({ ...cur, [item.id]: value }))} aiEnabled={aiEnabled} nl={nl} />
        ))}
      </div>
      {wrong && (
        <p id="rest-why" className="m-0 mt-3 text-sm font-medium text-muted">
          {k.kRestRange}
        </p>
      )}
    </Drawer>
  );
}

function RestRow({ item, label, value, onChange, aiEnabled, nl }: { item: RestItem; label: string; value: string; onChange: (value: string) => void; aiEnabled: boolean; nl: boolean }) {
  const k = kText(nl);
  const lumen = useTune(item.id, nl);
  const [say, setSay] = useState('');
  const ask = async () => {
    setSay('');
    const answer = await lumen.ask({ kind: 'rest' });
    if (!answer) return;
    setSay(answer.say);
    if (answer.days) onChange(String(answer.days));
  };
  return (
    <Field label={label} htmlFor={`rest-${item.id}`} className="mb-0!">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-24">
          <Input id={`rest-${item.id}`} type="text" inputMode="numeric" value={value} onChange={(event) => onChange(event.target.value)} aria-label={`${k.kRestDays}, ${item.name}`} className="text-right tabular-nums" />
        </div>
        {aiEnabled && (
          <Button variant="quiet" onClick={() => void ask()} aria-busy={lumen.busy} aria-label={`${k.kRestAsk}, ${item.name}`}>
            <Sparkles aria-hidden="true" />
            {k.kRestAsk}
          </Button>
        )}
      </div>
      {(say || lumen.error) && (
        <p role={say ? 'status' : 'alert'} className={cx('m-0 mt-2 text-sm', say ? 'text-ink' : 'font-medium text-danger')}>
          {say || lumen.error}
        </p>
      )}
    </Field>
  );
}
