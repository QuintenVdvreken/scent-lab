'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ArrowUpRight, ChevronDown, ChevronLeft, Square } from 'lucide-react';
import { AutoTextarea, Check, Spinner, cx } from '@/components/ui';
import { fill, kText } from '@/lib/i18n/wp/k';
import type { Offer } from '@/lib/ai/offers';

export interface LumenMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  offers?: Offer[];
}
export interface LumenChat {
  messages: LumenMessage[];
  busy: boolean;
  error: string | null;
  /** De pagina had meer rijen dan er meegaan. */
  trimmed: boolean;
  /** false = niet verstuurd (de AI-melding is weggeklikt); de tekst blijft dan staan. */
  send: (text: string) => Promise<boolean>;
  stop: () => void;
  retry: () => void;
}

const offerButton =
  'inline-flex min-h-8 items-center gap-1 rounded-control border border-line bg-solid px-2.5 text-sm font-medium text-ink transition-colors hover:bg-fill pointer-coarse:min-h-11';

export default function LumenChatView({
  chat,
  label,
  share,
  onShare,
  suggestions,
  onOffer,
  back,
  backLabel,
  nl,
}: {
  chat: LumenChat;
  /** Naam van de pagina, bv. "Batch B-0412". */
  label: string;
  share: boolean;
  onShare: (on: boolean) => void;
  suggestions: string[];
  /** Ontbreekt in een paneel: een voorstel zou er een paneel bovenop openen. */
  onOffer?: (offer: Offer) => void;
  back?: () => void;
  backLabel?: ReactNode;
  nl: boolean;
}) {
  const k = kText(nl);
  const [draft, setDraft] = useState('');
  const [details, setDetails] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => input.current!.focus({ preventScroll: true }), []);
  useEffect(() => {
    list.current!.scrollTop = list.current!.scrollHeight;
  }, [chat.messages, chat.busy, chat.error]);

  const send = async (text: string) => {
    if (!text.trim() || chat.busy) return;
    setDraft('');
    if (!(await chat.send(text.trim()))) setDraft(text);
  };

  return (
    <div data-lumen="" className="flex min-h-0 flex-1 flex-col">
      {back && (
        <button type="button" onClick={back} className="flex min-h-11 shrink-0 items-center gap-1 border-b border-line px-4 text-left text-sm font-medium text-accent-ink hover:bg-fill">
          <ChevronLeft className="size-4" aria-hidden="true" />
          {k.kLumenBack} {backLabel}
        </button>
      )}
      <div className="shrink-0 border-b border-line px-4 py-1 text-xs text-muted">
        <button type="button" onClick={() => setDetails(!details)} aria-expanded={details} className="flex min-h-7 w-full items-center gap-1 text-left hover:text-ink pointer-coarse:min-h-11">
          <span className="min-w-0 flex-1 truncate">{share ? fill(k.kLumenSees, { page: label }) : k.kLumenSeesNothing}</span>
          <ChevronDown className={cx('size-3.5 shrink-0 transition-transform', details && 'rotate-180')} aria-hidden="true" />
        </button>
        {details && (
          <div className="grid gap-1.5 pb-2">
            <Check label={k.kLumenShare} checked={share} onChange={(e) => onShare(e.target.checked)} />
            {share && <p className="m-0">{k.kLumenSends}</p>}
            <p className="m-0">{k.kLumenNever}</p>
          </div>
        )}
      </div>

      <div ref={list} aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3.5">
        {chat.messages.length === 0 && (
          <div>
            <p className="m-0 text-sm text-muted">{k.kLumenEmpty}</p>
            <div className="mt-1 flex flex-col">
              {suggestions.map((text) => (
                <button key={text} type="button" onClick={() => void send(text)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-ink transition-colors hover:text-accent-ink">
                  <span className="min-w-0 flex-1">{text}</span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
        {chat.messages.map((m) =>
          m.role === 'user' ? (
            <p key={m.id} className="m-0 ml-auto w-fit max-w-[85%] rounded-card bg-accent px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-on-accent">
              {m.text}
            </p>
          ) : (
            <div key={m.id} className="max-w-[92%]">
              <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink">{m.text}</p>
              {onOffer && m.offers && m.offers.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.offers.map((offer, i) => (
                    <button key={i} type="button" onClick={() => onOffer(offer)} className={offerButton}>
                      {k[`kOffer_${offer.kind}`]}
                      <ArrowUpRight className="size-3.5 text-muted" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ),
        )}
        {chat.trimmed && !chat.busy && <p className="m-0 text-xs text-muted">{k.kLumenTrimmed}</p>}
        {chat.busy && (
          <p className="m-0 flex items-center gap-2 text-sm text-muted">
            <Spinner size={14} />
            {k.kLumenBusy}
          </p>
        )}
        {chat.error && (
          <div role="alert" className="text-sm text-danger">
            <p className="m-0">{chat.error}</p>
            <button type="button" onClick={chat.retry} className={cx(offerButton, 'mt-2')}>
              {k.kLumenRetry}
            </button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
        className="shrink-0 border-t border-line px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2 rounded-control border border-line bg-solid py-1.5 pr-1.5 pl-3 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
          <AutoTextarea
            ref={input}
            maxRows={6}
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              /* Op een aanraakscherm is Enter een nieuwe regel, zoals in elke berichtenapp. */
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia('(pointer: coarse)').matches) return;
              e.preventDefault();
              void send(draft);
            }}
            placeholder={k.kLumenPh}
            aria-label={k.kLumenAsk}
            className="min-h-8 flex-1 border-0 bg-transparent py-1.5 text-sm leading-5 text-ink placeholder:text-muted focus:outline-none pointer-coarse:text-base"
          />
          {chat.busy ? (
            <button type="button" onClick={chat.stop} aria-label={k.kLumenStop} title={k.kLumenStop} className="grid size-8 shrink-0 place-items-center rounded-full bg-fill text-ink pointer-coarse:size-11">
              <Square className="size-3.5 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" disabled={!draft.trim()} aria-label={k.kLumenSend} title={k.kLumenSend} className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-on-accent disabled:bg-fill disabled:text-muted pointer-coarse:size-11">
              <ArrowUp className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
