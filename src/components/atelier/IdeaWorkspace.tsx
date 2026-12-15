'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { FlaskConical, Split } from 'lucide-react';
import { Button, PageHeader, tabBar, tabItem } from '@/components/ui';

export type AtelierTab = 'inspiration' | 'lab' | 'iterations' | 'settings';

function parseTab(raw: string | null): AtelierTab {
  return raw === 'lab' || raw === 'iterations' || raw === 'settings' ? raw : 'inspiration';
}

export function AtelierTabButton({
  targetTab,
  children,
  variant = 'outline',
  size = 'sm',
}: {
  targetTab: AtelierTab;
  children: ReactNode;
  variant?: 'primary' | 'tinted' | 'quiet' | 'danger' | 'outline';
  size?: 'md' | 'sm';
}) {
  return (
    <Button
      variant={variant}
      size={size}
      onClick={() => window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: targetTab }))}
    >
      {children}
    </Button>
  );
}

export default function IdeaWorkspace({
  formulaId,
  formulaName,
  formulaCode,
  versionNumber,
  initialTab,
  sub,
  navLabel,
  backLabel,
  batchNewLabel,
  roundLabel,
  tabs,
  closeButton,
  closedBanner,
  roundBanner,
  journey,
  inspirationPanel,
  labPanel,
  iterationsPanel,
  settingsPanel,
}: {
  formulaId: string;
  formulaName: string;
  formulaCode: string;
  versionNumber: number;
  initialTab: AtelierTab;
  sub: string;
  navLabel: string;
  backLabel: string;
  batchNewLabel: string;
  roundLabel?: string;
  tabs: { key: AtelierTab; label: string }[];
  closeButton: ReactNode;
  closedBanner?: ReactNode;
  /** Een lopende proefronde: terug naar de ruiksessie. */
  roundBanner?: ReactNode;
  /** Voortgang van idee tot afgeronde geur, met de volgende stap. */
  journey?: ReactNode;
  inspirationPanel: ReactNode;
  labPanel: ReactNode;
  iterationsPanel: ReactNode;
  settingsPanel: ReactNode;
}) {
  const [tab, setTab] = useState<AtelierTab>(initialTab);
  const prevInitialTab = useRef<AtelierTab>(initialTab);

  useEffect(() => {
    if (initialTab !== prevInitialTab.current) {
      prevInitialTab.current = initialTab;
      setTab(initialTab);
    }
  }, [initialTab]);

  const buildUrl = useCallback(
    (next: AtelierTab) => {
      const base = `/app/atelier/${formulaId}`;
      return next === 'inspiration' ? `${base}?v=${versionNumber}` : `${base}?tab=${next}&v=${versionNumber}`;
    },
    [formulaId, versionNumber],
  );

  const switchTab = useCallback(
    (next: AtelierTab) => {
      setTab(next);
      const nextUrl = buildUrl(next);
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.replaceState(null, '', nextUrl);
      }
    },
    [buildUrl],
  );

  useEffect(() => {
    const onTabEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      const next = parseTab(detail);
      switchTab(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      setTab(parseTab(sp.get('tab')));
    };
    window.addEventListener('scentlab:atelier-tab', onTabEvent);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('scentlab:atelier-tab', onTabEvent);
      window.removeEventListener('popstate', onPopState);
    };
  }, [switchTab]);

  const openBatch = () => {
    if (tab !== 'lab') {
      switchTab('lab');
    }
    window.dispatchEvent(new CustomEvent('scentlab:open-batch'));
  };
  const openRound = () => {
    if (tab !== 'lab') switchTab('lab');
    window.dispatchEvent(new CustomEvent('scentlab:open-round'));
  };

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-baseline gap-2.5">
            <span>{formulaName}</span>
            <span className="font-mono text-[13px] font-medium text-muted">{formulaCode}</span>
          </span>
        }
        children={
          <p className="mb-1 text-[12.5px] text-muted">
            <Link href="/app/atelier" className="hover:underline">
              ← {backLabel}
            </Link>
          </p>
        }
        sub={sub}
        actions={
          <>
            {closeButton}
            {roundLabel && (
              <Button variant="tinted" onClick={openRound}>
                <Split className="size-4" aria-hidden="true" />
                {roundLabel}
              </Button>
            )}
            <Button variant="primary" onClick={openBatch}>
              <FlaskConical className="size-4" aria-hidden="true" />
              {batchNewLabel}
            </Button>
          </>
        }
      />

      {closedBanner}
      {roundBanner}
      {journey ? <div>{journey}</div> : null}

      <nav className={tabBar} role="tablist" aria-label={navLabel}>
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchTab(item.key)}
              className={tabItem(active)}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div role="tabpanel" hidden={tab !== 'inspiration'}>
        {inspirationPanel}
      </div>
      <div role="tabpanel" hidden={tab !== 'lab'}>
        {labPanel}
      </div>
      <div role="tabpanel" hidden={tab !== 'iterations'}>
        {iterationsPanel}
      </div>
      <div role="tabpanel" hidden={tab !== 'settings'}>
        {settingsPanel}
      </div>
    </>
  );
}
