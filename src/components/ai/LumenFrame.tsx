'use client';

import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Maximize2, Minimize2, SquarePen, X } from 'lucide-react';
import { cx } from '@/components/ui/cx';
import { useIsPhone } from '@/components/ui/Drawer';
import { kText } from '@/lib/i18n/wp/k';
import { LumenEmblem, LumenMark } from './LumenEmblem';
import { useLumenHeight } from './useLumenHeight';

export const lumenIconButton =
  'grid size-8 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink pointer-coarse:size-11';

/** Ruimte die het schermtoetsenbord van een telefoon inneemt. */
function useKeyboard(on: boolean) {
  const [keyboard, setKeyboard] = useState({ inset: 0, room: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) return;
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKeyboard({ inset, room: Math.round(vv.height) });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [on]);
  /* Een balk van de browser is klein; pas vanaf een echt toetsenbord schuift het paneel mee. */
  return on && keyboard.inset > 100 ? keyboard : null;
}

/** Op een telefoon ligt de ronde knop over de inhoud: tijdens naar beneden scrollen gaat hij opzij, naar boven brengt hem terug. */
function useScrollAway(on: boolean) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!on) return setAway(false);
    let last = window.scrollY;
    const update = () => {
      const now = window.scrollY;
      if (Math.abs(now - last) < 8) return;
      setAway(now > last && now > 80);
      last = now;
    };
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [on]);
  return away;
}

/**
 * Knop rechtsonder en het paneel daarboven, voor elke Lumen in de app (pagina en lab).
 * Niet modaal: de pagina blijft bruikbaar. De hoogte versleep je aan de bovenrand.
 */
export default function LumenFrame({
  open,
  onOpenChange,
  busy,
  sub,
  tools,
  onClear,
  besideLauncher,
  launcher: showLauncher = true,
  nl,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  /** Regel onder de naam. */
  sub?: ReactNode;
  /** Extra in de kop, bv. de modelkeuze. */
  tools?: ReactNode;
  /** Nieuw gesprek; leeg = knop niet tonen. */
  onClear?: () => void;
  /** Knop naast de ronde knop, bv. inspreken. */
  besideLauncher?: ReactNode;
  /** Uit als de pagina zelf een knop heeft (`data-ask-lumen`): dan ligt er niets over de inhoud. */
  launcher?: boolean;
  nl: boolean;
  children: ReactNode;
}) {
  const k = kText(nl);
  const phone = useIsPhone();
  const size = useLumenHeight(phone);
  const keyboard = useKeyboard(phone && open);
  const launcher = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const away = useScrollAway(phone && !open);

  /* Na sluiten gaat de focus terug naar de knop die Lumen opent. */
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open) (launcher.current ?? document.querySelector<HTMLElement>('[data-ask-lumen]'))?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'j' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      /* Onder een open venster of op een ander tabblad is het paneel niet te zien. */
      if (document.querySelector('[role="dialog"]') || root.current?.closest('[hidden]')) return;
      e.preventDefault();
      onOpenChange(!open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) {
    if (!showLauncher) return <div ref={root as Ref<HTMLDivElement>} className="hidden" />;
    return (
      <div
        ref={root as Ref<HTMLDivElement>}
        data-lumen=""
        data-lumen-dock="float"
        className={cx(
          'fixed right-5 bottom-[calc(var(--dock)+var(--lab-bar)+12px)] z-[60] flex items-center gap-2 transition-[opacity,transform] duration-200 focus-within:translate-y-0 focus-within:opacity-100 motion-reduce:transition-none md:bottom-[calc(var(--lab-bar)+1.25rem)] print:hidden',
          away && 'pointer-events-none translate-y-4 opacity-0 focus-within:pointer-events-auto',
        )}
      >
        {besideLauncher && <span className="glass-thick grid place-items-center rounded-full border border-line p-1">{besideLauncher}</span>}
        <button
          ref={launcher}
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label={k.kLumenOpen}
          title={`${k.kLumenOpen} (⌘J / Ctrl J)`}
          className="glass-thick grid size-12 place-items-center rounded-full border border-line text-accent-ink transition-transform hover:scale-105 active:scale-95 motion-reduce:transition-none"
        >
          <LumenMark active={busy} className="size-5" />
        </button>
      </div>
    );
  }

  const height = keyboard ? Math.min(size.height, keyboard.room - 8) : size.height;
  return (
    <section
      ref={root}
      aria-label="Lumen"
      data-lumen=""
      data-lumen-dock="float"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onOpenChange(false);
      }}
      style={{ height, bottom: keyboard?.inset }}
      className={cx(
        'fixed z-[60] flex flex-col overflow-hidden border border-line glass-thick text-ink print:hidden',
        'animate-[panel-in_0.32s_cubic-bezier(0.32,0.72,0,1)_both] motion-reduce:animate-none',
        !dragging && 'transition-[height] duration-200 motion-reduce:transition-none',
        phone ? 'inset-x-0 bottom-0 rounded-t-shell border-b-0' : 'right-5 bottom-5 w-[min(420px,calc(100vw-2.5rem))] rounded-shell',
      )}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={k.kLumenHeight}
        aria-valuenow={size.height}
        aria-valuemin={size.min}
        aria-valuemax={size.max}
        tabIndex={0}
        onDoubleClick={size.toggle}
        onKeyDown={(e) => {
          const to = { ArrowUp: size.height + (phone ? size.max : 40), ArrowDown: size.height - (phone ? size.max : 40), Home: size.min, End: size.max }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          size.resize(to);
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, h: size.height };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (drag.current) size.resize(drag.current.h + drag.current.y - e.clientY, false);
        }}
        onLostPointerCapture={(e) => {
          const from = drag.current;
          drag.current = null;
          setDragging(false);
          /* Alleen aantikken verandert niets. */
          if (from && Math.abs(from.y - e.clientY) > 2) size.resize(from.h + from.y - e.clientY);
        }}
        className="group grid h-3 shrink-0 cursor-ns-resize touch-none place-items-center focus-visible:outline-none pointer-coarse:h-6"
      >
        <span className="h-1 w-9 rounded-full bg-muted/40 transition-colors group-hover:bg-muted group-focus-visible:bg-accent" />
      </div>
      <header className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 pb-2.5">
        <LumenEmblem active={busy} />
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-base font-semibold text-ink">Lumen</h2>
          {sub && <p className="m-0 truncate text-xs text-muted tabular-nums">{sub}</p>}
        </div>
        {tools}
        <div className="-mr-1.5 flex shrink-0">
          {onClear && (
            <button type="button" onClick={onClear} aria-label={k.kLumenNew} title={k.kLumenNew} className={lumenIconButton}>
              <SquarePen className="size-4" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={size.toggle} aria-label={size.full ? k.kLumenSmaller : k.kLumenFull} title={size.full ? k.kLumenSmaller : k.kLumenFull} className={lumenIconButton}>
            {size.full ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => onOpenChange(false)} aria-label={k.kClose} title={k.kClose} className={lumenIconButton}>
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </header>
      {children}
    </section>
  );
}
