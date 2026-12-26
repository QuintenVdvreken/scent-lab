'use client';

import { useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Drawer as D } from '@animate-ui/react/primitives/base-ui/drawer';
import { X } from 'lucide-react';
import { LumenContext } from '@/components/ai/LumenContext';
import { LumenMark } from '@/components/ai/LumenEmblem';
import { cx } from './cx';
import { SPRING_SMOOTH, SPRING_SNAPPY } from './motion';

/**
 * Het paneel van de app: schuift in vanaf de rand (Animate UI op Base UI's Drawer).
 * Op een computer van rechts (of links), op een telefoon van onder en wegvegen naar beneden.
 * Focus, Escape, klikken buiten het paneel en scrollen van de pagina regelt Base UI.
 */
export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Korte uitleg onder de titel. */
  description?: ReactNode;
  children: ReactNode;
  /** Knoppen die onderaan blijven staan terwijl de inhoud scrolt. */
  footer?: ReactNode;
  /** Breedte op een computer. */
  size?: DrawerSize;
  /** Waar het paneel vandaan komt op een computer; op een telefoon altijd van onder. */
  side?: 'right' | 'left';
  /** Extra klassen voor het paneel zelf. */
  className?: string;
  /** Extra klassen voor de scrollende inhoud (standaard met binnenmarge). */
  bodyClassName?: string;
  /** Verberg de kop (titel blijft voor schermlezers); zet dan zelf een sluitknop in de inhoud. */
  hideHeader?: boolean;
  /** Op een telefoon: een blad van onder (standaard) of ook van de zijkant, zoals een menu. */
  phone?: 'sheet' | 'side';
  /** Wat focus krijgt bij openen, bv. een zoekveld. Standaard het eerste veld of de eerste knop. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Waar de focus heen gaat bij sluiten (standaard terug naar wat hem opende). Geef null terug voor de standaard. */
  finalFocus?: () => HTMLElement | null;
  /** Uit voor een werkvlak waar je zelf sleept: dan sluit vegen in de inhoud het paneel niet. */
  swipeInContent?: boolean;
  /** Uit als de inhoud Escape zelf afhandelt (bv. eerst een selectie wissen). */
  escapeCloses?: boolean;
  /** Uit voor een melding of menu: geen knop "Vraag Lumen" in de kop. */
  ask?: boolean;
}

export type DrawerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';

const WIDTH: Record<DrawerSize, string> = {
  xs: 'w-[min(300px,calc(100vw-3rem))]',
  sm: 'w-[min(400px,calc(100vw-1rem))]',
  md: 'w-[min(480px,calc(100vw-1rem))]',
  lg: 'w-[min(680px,calc(100vw-1rem))]',
  xl: 'w-[min(960px,calc(100vw-1rem))]',
  full: 'w-[calc(100vw-1rem)]',
};

const PHONE = '(max-width: 639.98px)';

const HEAD_BUTTON =
  'grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-fill hover:text-ink pointer-coarse:size-11';
const dutch = () => typeof document !== 'undefined' && document.documentElement.lang === 'nl';


/** Op een telefoon komt het paneel van onder. */
export function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  side = 'right',
  className,
  bodyClassName,
  hideHeader = false,
  phone: phoneMode = 'sheet',
  initialFocus,
  finalFocus,
  swipeInContent = true,
  escapeCloses = true,
  ask = true,
}: DrawerProps) {
  const lumen = useContext(LumenContext);
  const canAsk = ask && lumen !== null && side === 'right' && !hideHeader;
  /* Lumen in het paneel: het formulier blijft staan maar is even verborgen, dus niets gaat verloren. */
  const [asking, setAsking] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const showLumen = canAsk && asking;
  const back = () => {
    setAsking(false);
    askButton.current?.focus();
  };
  useEffect(() => {
    if (!open) setAsking(false);
  }, [open]);
  const isPhone = useIsPhone();
  const sheet = isPhone && phoneMode === 'sheet';
  const direction = sheet ? 'down' : side;

  return (
    <D.Root
      open={open}
      onOpenChange={(next, details) => {
        /* v8 ignore next -- no trigger inside the drawer: Base UI only reports opening from a trigger */
        if (next) return;
        if (showLumen && details.reason === 'escape-key') {
          details.cancel();
          back();
          return;
        }
        if (!escapeCloses && details.reason === 'escape-key') {
          details.cancel();
          return;
        }
        onClose();
      }}
      swipeDirection={direction}
      modal
    >
      <D.Portal>
        {/* Zoals shadcn/ui's Base UI-drawer: klikken gaan er al doorheen terwijl hij verdwijnt; op iOS absolute zodat hij het hele scherm dekt. */}
        <D.Backdrop className="fixed inset-0 z-[70] min-h-dvh bg-black/35 backdrop-blur-[3px] select-none data-ending-style:pointer-events-none supports-[-webkit-touch-callout:none]:absolute" />
        <D.Viewport className="pointer-events-auto fixed inset-0 z-[70] select-none">
          <D.Popup
            initialFocus={initialFocus}
            finalFocus={finalFocus ? () => finalFocus() ?? true : undefined}
            transition={SPRING_SMOOTH}
            exitTransition={SPRING_SNAPPY}
            className={cx(
              'pointer-events-auto fixed z-[70] flex min-h-0 flex-col border border-line glass-thick text-ink outline-none will-change-transform select-text data-swiping:select-none',
              /* Laat Base UI de exit-transitie afwachten (zoals shadcn/ui). */
              'data-ending-style:opacity-[0.9999]',
              sheet
                ? // Telefoon: een blad van onder, tot net onder de bovenrand. Het veert een haar voorbij zijn rust:
                  // de "bleed" eronder vult dat gat met dezelfde kleur.
                  'inset-x-0 bottom-0 max-h-[calc(100dvh-2.5rem)] rounded-t-shell border-b-0 [--closed-transform:translate3d(0,calc(100%+2px),0)] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-[var(--glass-thick)]'
                : // Een paneel over de volle hoogte, 8 px los van de rand: dicht schuift het die 8 px extra weg.
                  cx(
                    'top-2 bottom-2 rounded-shell',
                    side === 'left'
                      ? 'left-2 [--closed-transform:translate3d(calc(-100%-0.5rem-2px),0,0)]'
                      : 'right-2 [--closed-transform:translate3d(calc(100%+0.5rem+2px),0,0)]',
                    WIDTH[size],
                  ),
              className,
            )}
          >
            {sheet && (
              <div className="flex shrink-0 justify-center pt-2.5 pb-1" aria-hidden="true">
                <span className="h-1.5 w-10 rounded-full bg-line" />
              </div>
            )}
            <D.Content className="flex min-h-0 flex-1 flex-col">
              {hideHeader ? (
                <D.Title className="sr-only">{title}</D.Title>
              ) : (
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-3.5">
                  <div className="min-w-0">
                    <D.Title className="m-0 text-md font-semibold text-ink">{title}</D.Title>
                    {description && <D.Description className="m-0 mt-0.5 text-sm text-muted">{description}</D.Description>}
                  </div>
                  <div className="-mr-1.5 flex shrink-0">
                    {canAsk && (
                      <button
                        ref={askButton}
                        type="button"
                        onClick={() => (asking ? back() : setAsking(true))}
                        aria-pressed={asking}
                        aria-label={dutch() ? 'Vraag Lumen' : 'Ask Lumen'}
                        title={dutch() ? 'Vraag Lumen' : 'Ask Lumen'}
                        className={cx(HEAD_BUTTON, asking ? 'bg-fill text-accent-ink' : 'text-muted')}
                      >
                        <LumenMark className="size-4" />
                      </button>
                    )}
                    <D.Close aria-label={dutch() ? 'Sluiten' : 'Close'} className={cx(HEAD_BUTTON, 'text-muted')}>
                      <X className="size-4" aria-hidden="true" />
                    </D.Close>
                  </div>
                </div>
              )}
              {showLumen && lumen.view({ back, backLabel: title })}
              <div
                hidden={showLumen}
                data-ai-behind=""
                className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain', bodyClassName ?? 'p-5')}
                data-base-ui-swipe-ignore={swipeInContent ? undefined : ''}
              >
                {children}
              </div>
              {footer && (
                <div hidden={showLumen} className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                  {footer}
                </div>
              )}
            </D.Content>
          </D.Popup>
        </D.Viewport>
      </D.Portal>
    </D.Root>
  );
}

/**
 * De knoppenbalk onderaan een formulier in een paneel. Plakt aan de onderrand terwijl de inhoud scrolt
 * en ziet eruit als de vaste `footer` van het paneel, zodat elk paneel op dezelfde plek eindigt.
 * -bottom-5: de binnenmarge van het paneel telt bij sticky mee, anders schuift de inhoud eronderdoor.
 */
export function DrawerActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'sticky -bottom-5 z-10 -mx-5 mt-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-[var(--glass-thick)] px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur-xl',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Knoppen onder een formulier: in een paneel de vaste balk onderaan, op een pagina rechts uitgelijnd. */
export function Actions({ inDrawer, children }: { inDrawer: boolean; children: ReactNode }) {
  return inDrawer ? <DrawerActions>{children}</DrawerActions> : <div className="mt-2 flex flex-wrap items-center justify-end gap-2">{children}</div>;
}
