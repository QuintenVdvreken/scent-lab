'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { cx, tabBar, tabItem } from '@/components/ui';
import { Glide, GlideItem } from '@/components/ui/Glide';

export interface BatchTab {
  key: string;
  label: string;
  /** Klein getal achter het label, bv. het aantal beoordelingen. */
  count?: number;
  content: ReactNode;
}

/**
 * De batchpagina in delen: wat bij de fase hoort staat open, de rest zit één klik verder.
 * Alle panelen blijven gemount, zodat half ingevulde velden niet verdwijnen. Het tabblad staat in de URL (?tab=).
 */
export default function BatchTabs({ tabs, initial, label }: { tabs: BatchTab[]; initial: string; label: string }) {
  const keys = tabs.map((t) => t.key);
  /* Het tabblad van de fase, of het eerste als die fase geen eigen tabblad heeft. */
  const pick = () => (keys.includes(initial) ? initial : keys[0]);
  const [chosen, setTab] = useState(() => pick());
  /* Een tabblad dat in deze fase niet meer bestaat (bv. Wegen na het bottelen) valt terug op dat van de fase. */
  const tab = keys.includes(chosen) ? chosen : pick();

  // Naar een volgende fase: open het tabblad dat daarbij hoort.
  const [lastInitial, setLastInitial] = useState(initial);
  if (lastInitial !== initial) {
    setLastInitial(initial);
    setTab(pick());
  }

  // Een gedeelde of herladen link met ?tab= opent op dat tabblad.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('tab');
    if (fromUrl && keys.includes(fromUrl)) setTab(fromUrl);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const switchTab = (next: string) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url.toString());
  };

  if (tabs.length === 1) return <div className="space-y-4">{tabs[0].content}</div>;

  return (
    <div>
      <div className={cx(tabBar, 'mb-4')} role="tablist" aria-label={label}>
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
                  onClick={() => switchTab(item.key)}
                  className={tabItem(active, true)}
                >
                  {item.label}
                  {item.count ? <span className="text-xs text-muted tabular-nums">{item.count}</span> : null}
                </button>
              </GlideItem>
            );
          })}
        </Glide>
      </div>
      {tabs.map((item) => (
        <div key={item.key} role="tabpanel" id={`bp-${item.key}`} aria-labelledby={`bt-${item.key}`} hidden={tab !== item.key} className="space-y-4">
          {item.content}
        </div>
      ))}
    </div>
  );
}
