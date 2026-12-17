'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, Eye, EyeOff, LayoutDashboard, RotateCcw } from 'lucide-react';
import { saveDashboard } from '@/app/actions/prefs';
import { Button, SaveIndicator, cx, type SaveState } from '@/components/ui';
import { DEFAULT_DASHBOARD, moveSlot, phoneOrder, switchColumn, type DashboardBlock, type DashboardSlot } from '@/lib/dashboard';

export interface DashboardBlockView {
  key: DashboardBlock;
  label: string;
  /** Null als het blok nu niets te tonen heeft (het blijft dan verborgen, ook in de bewerkmodus zichtbaar als leeg). */
  node: ReactNode | null;
}

/**
 * Het dashboard in blokken. Met "Aanpassen" verberg, verplaats of wissel je blokken van kolom; alles bewaart vanzelf.
 */
export default function DashboardGrid({
  blocks,
  initial,
  nl,
  startEditing = false,
}: {
  blocks: DashboardBlockView[];
  initial: DashboardSlot[];
  nl: boolean;
  startEditing?: boolean;
}) {
  const [editing, setEditing] = useState(startEditing);
  const [slots, setSlots] = useState(initial);
  const [status, setStatus] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const byKey = new Map(blocks.map((block) => [block.key, block]));
  const offered = slots.filter((slot) => byKey.has(slot.key));

  useEffect(() => () => clearTimeout(timer.current), []);

  const change = (next: DashboardSlot[]) => {
    setSlots(next);
    setStatus('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setStatus('saving');
      const result = await saveDashboard(next);
      setStatus(result.ok ? 'saved' : 'error');
    }, 500);
  };

  /* Telefoon: één kolom in PHONE_ORDER (verder werken en vandaag eerst). Tijdens aanpassen de echte kolomvolgorde. */
  const phone = phoneOrder(offered);
  const order = (key: DashboardBlock) => ({ '--po': phone.indexOf(key) }) as CSSProperties;

  const render = (slot: DashboardSlot, column: DashboardSlot[]) => {
    /* Alleen aangeboden blokken (offered) komen hier, dus er is altijd een blok. */
    const block = byKey.get(slot.key)!;
    if (!editing)
      return slot.hidden || !block.node ? null : (
        <div key={slot.key} style={order(slot.key)} className={cx('max-lg:[order:var(--po)]', slot.col === 'top' && 'lg:col-span-full')}>
          {block.node}
        </div>
      );
    const index = column.indexOf(slot);
    return (
      <div key={slot.key} className={cx('rounded-card ring-2 ring-accent/25 ring-offset-4 ring-offset-app transition-opacity', slot.col === 'top' && 'lg:col-span-full', slot.hidden && 'opacity-55')}>
        <div className="mb-1.5 flex items-center gap-0.5 px-1">
          {/* De kaart toont zijn eigen titel; enkel als ze verborgen of leeg is, zetten we de naam hier. */}
          <span className={cx('min-w-0 flex-1 truncate px-1 text-sm font-semibold text-muted', !slot.hidden && Boolean(block.node) && 'sr-only')}>{block.label}</span>
          {!slot.hidden && block.node && <span className="flex-1" aria-hidden="true" />}
          {slot.col !== 'top' && (
            <>
              <Button size="sm" variant="quiet" className="px-2" disabled={index === 0} onClick={() => change(moveSlot(slots, slot.key, -1))} aria-label={nl ? `${block.label} omhoog` : `Move ${block.label} up`}>
                <ArrowUp className="size-3.5" aria-hidden="true" />
              </Button>
              <Button size="sm" variant="quiet" className="px-2" disabled={index === column.length - 1} onClick={() => change(moveSlot(slots, slot.key, 1))} aria-label={nl ? `${block.label} omlaag` : `Move ${block.label} down`}>
                <ArrowDown className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                size="sm"
                variant="quiet"
                className="px-2 max-lg:hidden"
                onClick={() => change(switchColumn(slots, slot.key))}
                aria-label={nl ? `${block.label} naar de andere kolom` : `Move ${block.label} to the other column`}
                title={nl ? 'Andere kolom' : 'Other column'}
              >
                <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="quiet"
            className="px-2"
            onClick={() => change(slots.map((s) => (s.key === slot.key ? { ...s, hidden: !s.hidden } : s)))}
            aria-pressed={!slot.hidden}
            aria-label={slot.hidden ? (nl ? `${block.label} tonen` : `Show ${block.label}`) : nl ? `${block.label} verbergen` : `Hide ${block.label}`}
          >
            {slot.hidden ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
          </Button>
        </div>
        {slot.hidden ? null : block.node ?? (
          <p className="m-0 rounded-card border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
            {nl ? 'Nu niets te tonen; verschijnt zodra er iets is.' : 'Nothing to show right now; appears once there is.'}
          </p>
        )}
      </div>
    );
  };

  const top = offered.filter((slot) => slot.col === 'top');
  const main = offered.filter((slot) => slot.col === 'main');
  const side = offered.filter((slot) => slot.col === 'side');
  const visibleIn = (column: DashboardSlot[]) => column.some((slot) => editing || (!slot.hidden && byKey.get(slot.key)?.node));

  return (
    <div className="space-y-5">
      {editing && (
        <div className="flex w-full animate-pop-in flex-wrap items-center gap-2 rounded-card border border-accent/30 bg-tint/40 px-3 py-2">
          <LayoutDashboard className="size-4 text-accent-ink" aria-hidden="true" />
          <p className="m-0 min-w-0 flex-1 text-sm text-ink">
            {nl ? 'Verberg, verplaats of wissel blokken van kolom. Alles wordt meteen bewaard.' : 'Hide, move or switch blocks between columns. Everything saves right away.'}
          </p>
          <SaveIndicator state={status} nl={nl} />
          <Button size="sm" variant="quiet" onClick={() => change(DEFAULT_DASHBOARD.map((slot) => ({ ...slot })))}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {nl ? 'Standaard herstellen' : 'Reset to default'}
          </Button>
          <Button size="sm" variant="primary" onClick={() => setEditing(false)}>
            <Check className="size-3.5" aria-hidden="true" />
            {nl ? 'Klaar' : 'Done'}
          </Button>
        </div>
      )}

      {/* Onder lg vallen de kolommen weg (display: contents), zodat elk blok zijn telefoonplek krijgt via order. */}
      <div className={cx('flex flex-col gap-5 lg:grid lg:items-start', visibleIn(main) && visibleIn(side) && 'lg:grid-cols-[minmax(0,1.45fr)_minmax(310px,1fr)]')}>
        {top.map((slot) => render(slot, top))}
        {visibleIn(main) && <div className="stagger flex flex-col gap-5 max-lg:contents">{main.map((slot) => render(slot, main))}</div>}
        {visibleIn(side) && <div className="stagger flex flex-col gap-5 max-lg:contents">{side.map((slot) => render(slot, side))}</div>}
      </div>

      {/* Aanpassen doe je zelden: onderaan, zodat het de inhoud niet wegduwt. */}
      {!editing && (
        <div className="flex justify-center pt-1">
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              setEditing(true);
              /* De uitleg en Klaar staan bovenaan: daar naartoe. */
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <LayoutDashboard className="size-3.5" aria-hidden="true" />
            {nl ? 'Dashboard aanpassen' : 'Customize dashboard'}
          </Button>
        </div>
      )}
    </div>
  );
}
