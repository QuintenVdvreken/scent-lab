'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { requestAiNotice } from '@/components/ai/AiNotice';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { openNewIdea } from '@/components/formulas/NewIdeaDialog';
import { takeSnapshot } from '@/lib/ai/pageSnapshot';
import { offerHref, type Offer } from '@/lib/ai/offers';
import { kText, type KText } from '@/lib/i18n/wp/k';
import { LumenContext } from './LumenContext';
import LumenChatView, { type LumenChat, type LumenMessage } from './LumenChatView';
import LumenFrame from './LumenFrame';
import { offerToPage } from './useOffer';

const SHARE_KEY = 'scent:lumen-ctx';

interface PageChat {
  messages: LumenMessage[];
  busy: boolean;
  error: string | null;
  trimmed: boolean;
}
const EMPTY: PageChat = { messages: [], busy: false, error: null, trimmed: false };
let seq = 0;

function suggestionsFor(path: string, k: KText): string[] {
  const [, , page, id] = path.split('/');
  if (page === 'batches' && id) return [k.kSugBatch1, k.kSugBatch2, k.kSugBatch3];
  if (page === 'materials' && id) return [k.kSugMat1, k.kSugMat2, k.kSugMat3];
  if (page === 'rounds') return [k.kSugRound1, k.kSugRound2, k.kSugPage];
  if (page === 'atelier') return [k.kSugIdea1, k.kSugIdea2, k.kSugPage];
  if (page === 'settings') return [k.kSugSet1, k.kSugSet2];
  return [k.kSugNext, k.kSugIdea1, k.kSugPage];
}

/** Eén gesprek per pagina, alleen in het geheugen: herladen begint opnieuw. */
function usePageChats(path: string, share: boolean, nl: boolean) {
  const [chats, setChats] = useState<Record<string, PageChat>>({});
  const running = useRef(new Map<string, AbortController>());
  const chat = chats[path] ?? EMPTY;
  const patch = useCallback((key: string, change: (cur: PageChat) => Partial<PageChat>) => {
    setChats((all) => {
      const cur = all[key] ?? EMPTY;
      return { ...all, [key]: { ...cur, ...change(cur) } };
    });
  }, []);

  /** `before` = het gesprek tot aan deze vraag. */
  const ask = async (text: string, before: LumenMessage[]) => {
    const k = kText(nl);
    const question: LumenMessage = { id: ++seq, role: 'user', text };
    patch(path, () => ({ messages: [...before, question], error: null, busy: true }));
    if (!navigator.onLine) {
      patch(path, () => ({ busy: false, error: k.kLumenOffline }));
      return;
    }
    const abort = new AbortController();
    running.current.set(path, abort);
    try {
      const res = await fetch('/api/lumen/page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          message: text,
          history: before.slice(-12).map((m) => ({ role: m.role, text: m.text.slice(0, 1000) })),
          locale: nl ? 'nl' : 'en',
          page: share ? { path: window.location.pathname + window.location.search, view: takeSnapshot(document, path) } : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        patch(path, () => ({ busy: false, error: formatAiErrorMessage(res.status, data, nl) }));
        return;
      }
      const answer: LumenMessage = { id: ++seq, role: 'assistant', text: data.say, offers: data.offers };
      patch(path, (cur) => ({ busy: false, trimmed: Boolean(data.trimmed), messages: [...cur.messages, answer] }));
    } catch {
      /* Zelf gestopt is geen fout: de vraag blijft staan. */
      patch(path, () => ({ busy: false, error: abort.signal.aborted ? null : k.kLumenLost }));
    }
  };

  const api: LumenChat = {
    ...chat,
    send: async (text) => {
      if (!(await requestAiNotice())) return false;
      void ask(text, chat.messages);
      return true;
    },
    stop: () => running.current.get(path)?.abort(),
    retry: () => {
      /* Na een fout is het laatste bericht altijd de vraag zelf. */
      const last = chat.messages[chat.messages.length - 1];
      void ask(last.text, chat.messages.slice(0, -1));
    },
  };
  return {
    chat: api,
    clear: () => {
      running.current.get(path)?.abort();
      setChats((all) => ({ ...all, [path]: EMPTY }));
    },
  };
}

/** Lumen op elke pagina van de app. Staat AI uit, dan verandert er niets aan de app. */
export default function LumenProvider({ aiEnabled, nl, children }: { aiEnabled: boolean; nl: boolean; children: ReactNode }) {
  if (!aiEnabled) return children;
  return <ActiveLumen nl={nl}>{children}</ActiveLumen>;
}

function ActiveLumen({ nl, children }: { nl: boolean; children: ReactNode }) {
  const k = kText(nl);
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [share, setShare] = useState(true);
  const [label, setLabel] = useState('');
  const { chat, clear } = usePageChats(path, share, nl);

  useEffect(() => {
    try {
      setShare(window.localStorage.getItem(SHARE_KEY) !== 'off');
    } catch {
      /* privémodus: aan, zoals standaard */
    }
  }, []);
  const onShare = (on: boolean) => {
    setShare(on);
    try {
      window.localStorage.setItem(SHARE_KEY, on ? 'on' : 'off');
    } catch {
      /* geldt dan tot je herlaadt */
    }
  };

  /* De titel van de pagina kan later komen dan het pad (laadscherm), dus we volgen hem. */
  useEffect(() => {
    const main = document.querySelector('main');
    const read = () => setLabel(main?.querySelector('h1')?.textContent?.trim() || k.kLumenThisPage);
    read();
    if (!main) return;
    const watch = new MutationObserver(read);
    watch.observe(main, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [path, k]);

  const onOffer = (offer: Offer) => {
    if (offer.kind === 'new_idea') openNewIdea({ name: offer.name, notes: offer.notes });
    else if (!offerToPage(offer)) router.push(offerHref(offer));
  };

  const common = { chat, label, share, onShare, suggestions: suggestionsFor(path, k), nl };
  const value = useMemo(
    () => ({ setHidden, view: (props: { back: () => void; backLabel: ReactNode }) => <LumenChatView {...common} {...props} /> }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat.messages, chat.busy, chat.error, label, share, path, nl],
  );

  return (
    <LumenContext.Provider value={value}>
      {children}
      {!hidden && (
        <LumenFrame open={open} onOpenChange={setOpen} busy={chat.busy} onClear={chat.messages.length ? clear : undefined} nl={nl}>
          <LumenChatView {...common} onOffer={onOffer} />
        </LumenFrame>
      )}
    </LumenContext.Provider>
  );
}
