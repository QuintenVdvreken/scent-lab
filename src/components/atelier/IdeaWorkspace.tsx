'use client';

import { HidePageLumen } from '@/components/ai/LumenContext';
import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ChevronLeft, FlaskConical, MoreHorizontal, Split } from 'lucide-react';
import { Button, PageHeader, cx, tabBar, tabItem } from '@/components/ui';
import { confirmAction } from '@/components/ui/Confirm';
import { pushToast } from '@/components/ui/ToastProvider';
import { setFormulaStatus } from '@/app/actions/formulas';
import { MenuButton, type MenuEntry } from './MenuButton';

export type AtelierTab = 'inspiration' | 'lab' | 'iterations' | 'settings';

/** Het open tabblad, voor onderdelen die een knop naar het tabblad waar je al bent willen verbergen. */
export const AtelierTabContext = createContext<AtelierTab | null>(null);

/**
 * Hoe "Idee afronden" in de kop staat:
 * hidden = niet (lege formule, of de reis biedt het zelf aan als hoofdactie);
 * direct = als knop, met bevestiging zolang er niets beoordeeld is;
 * more = onder Meer, altijd met bevestiging (nog vóór de stap Beoordelen).
 */
export type FinishMode = 'hidden' | 'direct' | 'more';

export interface IdeaHeaderLabels {
  finish: string;
  finishDone: string;
  more: string;
  trialNeedsTwo: string;
  finishTitle: string;
  finishBody: string;
  finishConfirm: string;
  cancel: string;
  error: string;
}

function parseTab(raw: string | null, fallback: AtelierTab = 'inspiration'): AtelierTab {
  return raw === 'inspiration' || raw === 'lab' || raw === 'iterations' || raw === 'settings' ? raw : fallback;
}

export function AtelierTabButton({
  targetTab,
  children,
  variant = 'secondary',
  size = 'sm',
}: {
  targetTab: AtelierTab;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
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
  closed = false,
  lines,
  finishMode,
  finishNeedsConfirm,
  labels,
  closedBanner,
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
  /** Knop om een afgerond idee te heropenen. */
  closeButton: ReactNode;
  /** Afgerond of gearchiveerd. */
  closed?: boolean;
  /** Regels met meer dan 0 g in de open versie. */
  lines: number;
  finishMode: FinishMode;
  /** Nog geen beoordeling na de ruikdatum: vraag eerst of het echt mag. */
  finishNeedsConfirm: boolean;
  labels: IdeaHeaderLabels;
  closedBanner?: ReactNode;
  /** Voortgang van idee tot afgeronde geur, met de volgende stap. */
  journey?: ReactNode;
  inspirationPanel: ReactNode;
  labPanel: ReactNode;
  iterationsPanel: ReactNode;
  settingsPanel: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AtelierTab>(initialTab);
  const [finishing, setFinishing] = useState(false);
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
      /* Altijd met ?tab: zonder opent het idee op het tabblad van zijn fase. */
      return `${base}?tab=${next}&v=${versionNumber}`;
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
      setTab(parseTab(sp.get('tab'), prevInitialTab.current));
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

  const finish = async () => {
    if (
      finishNeedsConfirm &&
      !(await confirmAction({ title: labels.finishTitle, body: labels.finishBody, confirmLabel: labels.finishConfirm, cancelLabel: labels.cancel }))
    )
      return;
    setFinishing(true);
    const res = await setFormulaStatus(formulaId, 'approved');
    setFinishing(false);
    if (!res.ok) {
      pushToast({ message: labels.error, tone: 'bad' });
      return;
    }
    pushToast({ message: labels.finishDone, tone: 'ok' });
    router.refresh();
  };

  /* Een lege formule heeft niets om af te wegen, te vergelijken of af te ronden. */
  const empty = lines === 0;
  const trialDisabled = lines < 2;
  const showFinish = !closed && !empty && finishMode !== 'hidden';

  /* In The Lab telt elke regel hoogte: de kop en de reis gaan daar op één regel, zodat je geuren meteen in beeld staan. */
  const lab = tab === 'lab';
  const roundIcon = <Split className="size-3.5 text-muted" aria-hidden="true" />;
  const finishItem: MenuEntry = { key: 'finish', label: `${labels.finish}…`, icon: <CheckCircle2 className="size-3.5 text-muted" aria-hidden="true" />, onSelect: () => void finish() };
  /* Op een telefoon zit in The Lab alles van de kop achter één knop; Batch maken staat daar al onderaan. */
  const phoneItems: MenuEntry[] = [
    ...(!empty && roundLabel
      ? [{ key: 'round', label: trialDisabled ? <span className="block py-1.5 whitespace-normal">{roundLabel}<span className="block text-xs">{labels.trialNeedsTwo}</span></span> : roundLabel, icon: roundIcon, onSelect: openRound, disabled: trialDisabled }]
      : []),
    ...(showFinish ? [finishItem] : []),
  ];

  return (
    <AtelierTabContext.Provider value={tab}>
      <PageHeader
        compact={lab}
        title={
          <span className={cx('items-baseline gap-2.5', lab ? 'inline' : 'flex flex-wrap')}>
            <span>{formulaName}</span>
            <span className={cx('font-mono text-sm font-medium text-muted', lab && 'ml-2.5')}>{formulaCode}</span>
          </span>
        }
        children={
          lab ? (
            <Link href="/app/atelier" aria-label={backLabel} title={backLabel} className="-ml-2 grid size-9 shrink-0 place-items-center rounded-control text-muted hover:bg-fill hover:text-ink pointer-coarse:size-11">
              <ChevronLeft className="size-5" aria-hidden="true" />
            </Link>
          ) : (
            <p className="text-sm text-muted">
              <Link href="/app/atelier">{backLabel}</Link>
            </p>
          )
        }
        sub={sub}
        actions={
          /* Op een telefoon zonder icoontjes, zodat de knoppen op een rij passen. */
          <>
          {closed && lab && closeButton}
          {lab && phoneItems.length > 0 && (
            <div className="sm:hidden [&_button]:pointer-coarse:h-11">
              <MenuButton label={<span className="sr-only">{labels.more}</span>} icon={<MoreHorizontal className="size-4" aria-hidden="true" />} iconOnly size="md" align="end" disabled={finishing} items={phoneItems} />
            </div>
          )}
          <div className={lab ? 'contents max-sm:hidden' : 'contents max-sm:[&_button]:px-3.5 max-sm:[&_svg]:hidden'}>
            {closed && !lab && closeButton}
            {showFinish && finishMode === 'direct' && (
              <Button variant="secondary" onClick={() => void finish()} aria-busy={finishing || undefined} disabled={finishing}>
                <CheckCircle2 className="size-4" aria-hidden="true" />
                {labels.finish}
              </Button>
            )}
            {!empty && roundLabel && (
              <Button variant="secondary" onClick={openRound} disabled={trialDisabled} aria-describedby={trialDisabled ? 'trial-help' : undefined}>
                <Split className="size-4" aria-hidden="true" />
                {roundLabel}
              </Button>
            )}
            {!empty && (
              <Button variant="secondary" onClick={openBatch} className={lab ? 'max-lg:hidden' : undefined}>
                <FlaskConical className="size-4" aria-hidden="true" />
                {batchNewLabel}
              </Button>
            )}
            {showFinish && finishMode === 'more' && (
              <MenuButton
                label={labels.more}
                icon={<MoreHorizontal className="size-4" aria-hidden="true" />}
                size="md"
                align="end"
                disabled={finishing}
                items={[finishItem]}
              />
            )}
            {!empty && roundLabel && trialDisabled && (
              /* Zichtbare uitleg: een tooltip werkt niet op een touchscreen. */
              <p id="trial-help" className="m-0 basis-full text-right text-xs text-muted">
                {labels.trialNeedsTwo}
              </p>
            )}
          </div>
          </>
        }
      />

      {closedBanner}
      {journey ? <div>{journey}</div> : null}

      <nav className={cx(tabBar, lab && 'mb-3!')} role="tablist" aria-label={navLabel}>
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
      {/* Het lab heeft zijn eigen Lumen, die de formule zelf aanpast. */}
      {tab === 'lab' && <HidePageLumen />}
      <div role="tabpanel" hidden={tab !== 'lab'}>
        {labPanel}
      </div>
      <div role="tabpanel" hidden={tab !== 'iterations'}>
        {iterationsPanel}
      </div>
      <div role="tabpanel" hidden={tab !== 'settings'}>
        {settingsPanel}
      </div>
    </AtelierTabContext.Provider>
  );
}
