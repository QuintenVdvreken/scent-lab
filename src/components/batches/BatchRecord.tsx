'use client';

import type { KeyboardEvent, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SaveErrorContext, cx, tabBar, tabItem } from '@/components/ui';
import { Glide, GlideItem } from '@/components/ui/Glide';
import { BATCH_TAB_EVENT, resolveTab } from '@/lib/batches/tabs';

export interface RecordTab {
  key: string;
  label: string;
  /** Klein getal achter het label, bv. het aantal beoordelingen. */
  count?: number;
  content: ReactNode;
}

/**
 * Het dossier van een batch in tabbladen (vervangt de oude tabbladen). De server kiest het eerste tabblad uit ?tab=
 * (met de oude sleutels als alias) of de fase, zodat er niets verspringt. WAI-ARIA-tabs: één tabstop, pijltjes,
 * Home en End. Alle panelen blijven gemount, zodat half ingevulde velden niet verdwijnen.
 */
export default function BatchRecord({ tabs, initial, label, notSaved }: { tabs: RecordTab[]; initial: string; label: string; /** Schermlezertekst bij het bolletje van een tabblad met een bewaarfout. */ notSaved: string }) {
  const keys = tabs.map((t) => t.key);
  /* Bewaarfouten per tabblad: elke SaveIndicator in een paneel meldt zich met zijn eigen id (D16/D26). */
  const failing = useRef(new Map<string, Set<string>>());
  const [warn, setWarn] = useState<string[]>([]);
  const reportFor = useCallback((key: string) => (id: string, error: boolean) => {
    const ids = failing.current.get(key) ?? new Set<string>();
    if (error) ids.add(id);
    else ids.delete(id);
    failing.current.set(key, ids);
    const next = [...failing.current].filter(([, set]) => set.size > 0).map(([k]) => k);
    setWarn((cur) => (cur.join() === next.join() ? cur : next));
  }, []);
  const keyList = keys.join();
  const reporters = useMemo(() => Object.fromEntries(keyList.split(',').map((k) => [k, reportFor(k)])), [keyList, reportFor]);
  const pick = () => (keys.includes(initial) ? initial : keys[0]);
  const [chosen, setTab] = useState(() => pick());
  /* Een tabblad dat in deze fase niet meer bestaat (bv. Etiket na een stap terug) valt terug. */
  const tab = keys.includes(chosen) ? chosen : pick();
  const list = useRef<HTMLDivElement>(null);

  // Naar een volgende fase: open het tabblad dat daarbij hoort.
  const [lastInitial, setLastInitial] = useState(initial);
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setTab(pick());
  }

  const select = (next: string) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(window.history.state, '', url.toString());
  };

  const keysRef = useRef(keys);
  keysRef.current = keys;
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const selectRef = useRef(select);
  selectRef.current = select;

  useEffect(() => {
    /* Terug of vooruit in de browser: volg ?tab=. */
    const onPop = () => {
      const fromUrl = resolveTab(new URLSearchParams(window.location.search).get('tab'));
      setTab(keysRef.current.includes(fromUrl) ? fromUrl : pickRef.current());
    };
    /* Het Nu-paneel opent een tabblad (bv. "Etiket maken" → Etiket & kaart) en zet de focus op een veld. */
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: string; focus?: string } | null>).detail;
      const next = resolveTab(detail?.tab);
      if (!keysRef.current.includes(next)) return;
      selectRef.current(next);
      if (detail?.focus) {
        const id = detail.focus;
        requestAnimationFrame(() => document.getElementById(id)?.focus());
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener(BATCH_TAB_EVENT, onOpen);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener(BATCH_TAB_EVENT, onOpen);
    };
  }, []);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = keys.indexOf(tab);
    const target =
      event.key === 'ArrowRight' ? (at + 1) % keys.length : event.key === 'ArrowLeft' ? (at - 1 + keys.length) % keys.length : event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : -1;
    if (target < 0) return;
    event.preventDefault();
    select(keys[target]);
    list.current!.querySelector<HTMLElement>(`#bt-${keys[target]}`)!.focus();
  };

  if (tabs.length === 1) return <div className="space-y-4">{tabs[0].content}</div>;

  return (
    <div>
      <div ref={list} className={cx(tabBar, 'mb-4')} role="tablist" aria-label={label} onKeyDown={onKey}>
        <Glide value={tab} kind="tab">
          {tabs.map((item) => {
            const active = tab === item.key;
            return (
              <GlideItem key={item.key} value={item.key} className="-mb-px flex shrink-0">
                <button
                  type="button"
                  role="tab"
                  id={`bt-${item.key}`}
                  aria-selected={active}
                  aria-controls={`bp-${item.key}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => select(item.key)}
                  className={tabItem(active, true)}
                >
                  {item.label}
                  {item.count ? <span className="text-xs text-muted tabular-nums">{item.count}</span> : null}
                  {warn.includes(item.key) && (
                    <>
                      <span aria-hidden="true" className="size-1.5 shrink-0 animate-pop rounded-full bg-danger" />
                      <span className="sr-only">{notSaved}</span>
                    </>
                  )}
                </button>
              </GlideItem>
            );
          })}
        </Glide>
      </div>
      {tabs.map((item) => (
        <div
          key={item.key}
          role="tabpanel"
          id={`bp-${item.key}`}
          aria-labelledby={`bt-${item.key}`}
          hidden={tab !== item.key}
          /* Geen eigen tabstop (B16): elk paneel heeft zelf knoppen of velden, en een onzichtbare stop verwart. */
          className={cx('space-y-4', tab === item.key && 'animate-fade-in')}
        >
          <SaveErrorContext.Provider value={reporters[item.key]}>{item.content}</SaveErrorContext.Provider>
        </div>
      ))}
    </div>
  );
}
