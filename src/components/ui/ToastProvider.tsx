'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cx } from '@/components/ui';
import { ConfirmHost } from './Confirm';

export type ToastTone = 'ok' | 'bad' | 'warn' | 'info';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastPayload {
  id?: string;
  message: string;
  tone?: ToastTone;
  action?: ToastAction;
  durationMs?: number;
}

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

type Listener = (toast: ToastPayload) => void;
const listeners = new Set<Listener>();

/** Globale melding activeren vanuit elk clientcomponent. */
export function pushToast(payload: ToastPayload | string) {
  const normalized: ToastPayload = typeof payload === 'string' ? { message: payload, tone: 'ok' } : payload;
  if (!normalized.message.trim()) return;
  for (const listener of listeners) listener(normalized);
}

const ICONS: Record<ToastTone, typeof CheckCircle2> = {
  ok: CheckCircle2,
  bad: AlertCircle,
  warn: AlertCircle,
  info: Info,
};

const TONE_CLS: Record<ToastTone, string> = {
  ok: 'text-success-ink',
  bad: 'text-danger',
  warn: 'text-warn-ink',
  info: 'text-accent-ink',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const timers = new Map<string, number>();

    const onToast: Listener = (payload) => {
      const id = payload.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tone = payload.tone ?? 'ok';
      const duration = payload.durationMs ?? (payload.action ? 6500 : 4200);

      setItems((prev) => {
        const filtered = prev.filter((item) => item.id !== id && item.message !== payload.message);
        return [...filtered.slice(-2), { id, message: payload.message, tone, action: payload.action }];
      });

      const oldTimer = timers.get(id);
      if (oldTimer) window.clearTimeout(oldTimer);
      const timer = window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
        timers.delete(id);
      }, duration);
      timers.set(id, timer);
    };

    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const dismiss = (id: string) => setItems((prev) => prev.filter((item) => item.id !== id));

  return (
    <>
      {children}
      <ConfirmHost />
      {items.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="pointer-events-none fixed right-3 bottom-[calc(var(--dock)+var(--lab-bar)+12px)] left-3 z-[95] flex flex-col items-end gap-2 sm:right-5 md:bottom-[calc(var(--lab-bar)+1.25rem)] sm:left-auto sm:w-[min(390px,calc(100vw-2.5rem))]"
        >
          {items.map((item) => {
            const Icon = ICONS[item.tone];
            return (
              <div
                key={item.id}
                role="status"
                className="glass popover pointer-events-auto flex w-full animate-fade-up items-center gap-2.5 rounded-card px-3.5 py-2.5 text-sm text-ink"
              >
                <Icon className={cx('size-4 shrink-0', TONE_CLS[item.tone])} aria-hidden="true" />
                <span className="min-w-0 flex-1 leading-snug">{item.message}</span>
                {item.action && (
                  <button
                    type="button"
                    className="shrink-0 rounded-control px-2 py-1 text-xs font-semibold text-accent-ink hover:bg-fill"
                    onClick={() => {
                      item.action?.run();
                      dismiss(item.id);
                    }}
                  >
                    {item.action.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label={typeof document !== 'undefined' && document.documentElement.lang === 'nl' ? 'Sluiten' : 'Close'}
                  className="grid size-6 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
