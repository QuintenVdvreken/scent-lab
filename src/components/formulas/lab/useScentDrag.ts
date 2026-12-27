'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { Tier } from '@/lib/types/materials';

/** Zo dicht bij een laag telt loslaten nog als "in die laag". */
const NEAR = 25;
/** Een vinger houdt even vast voor hij sleept, zodat scrollen blijft werken. */
const HOLD_MS = 220;
const EDGE = 70;

interface Drag {
  id: string;
  photo: string | null;
  x: number;
  y: number;
  startX: number;
  startY: number;
  touch: boolean;
  timer?: ReturnType<typeof setTimeout>;
  ghost?: HTMLElement;
  zone?: HTMLElement;
}

const distance = (box: DOMRect, x: number, y: number) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

/**
 * Sleept een geur naar een laag, met muis, pen of vinger. Alles met `data-drag` binnen `root` is te slepen,
 * alles met `data-zone` is een laag. Zonder slepen kan hetzelfde altijd met een klik of een menu.
 */
export function useScentDrag(root: RefObject<HTMLElement | null>, onDrop: (id: string, tier: Tier) => void, { enabled = true, scrollPage = true }: { enabled?: boolean; scrollPage?: boolean } = {}) {
  const drop = useRef(onDrop);
  drop.current = onDrop;

  useEffect(() => {
    const host = root.current;
    if (!enabled || !host) return;
    let drag: Drag | null = null;
    let release = () => {};

    const mark = (zone: HTMLElement | undefined) => {
      if (drag!.zone === zone) return;
      drag!.zone?.removeAttribute('data-over');
      zone?.setAttribute('data-over', '');
      drag!.zone = zone;
    };

    const follow = (x: number, y: number) => {
      drag!.ghost!.style.transform = `translate(${x - 44}px, ${y - 56}px) rotate(-3deg)`;
      const zones = [...host.querySelectorAll<HTMLElement>('[data-zone]')]
        .map((zone) => ({ zone, far: distance(zone.getBoundingClientRect(), x, y) }))
        .filter((entry) => entry.far < NEAR)
        .sort((a, b) => a.far - b.far);
      mark(zones[0]?.zone);
      if (!scrollPage) return;
      if (y < EDGE) window.scrollBy(0, -12);
      else if (y > window.innerHeight - EDGE) window.scrollBy(0, 12);
    };

    const lift = () => {
      const ghost = document.createElement('div');
      ghost.className = 'scent-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      if (drag!.photo) ghost.style.backgroundImage = `url("${drag!.photo}")`;
      document.body.append(ghost);
      drag!.ghost = ghost;
      document.documentElement.setAttribute('data-scent-drag', '');
      follow(drag!.x, drag!.y);
    };

    const end = (keep: boolean) => {
      if (!drag) return;
      const { ghost, zone, id, timer } = drag;
      clearTimeout(timer);
      zone?.removeAttribute('data-over');
      drag = null;
      if (!ghost) return;
      ghost.remove();
      document.documentElement.removeAttribute('data-scent-drag');
      /* Na het loslaten komt er nog een klik: die hoort bij het slepen, niet bij de foto. */
      const swallow = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
      };
      release();
      window.addEventListener('click', swallow, { capture: true, once: true });
      release = () => window.removeEventListener('click', swallow, { capture: true });
      setTimeout(release, 60);
      if (keep && zone) drop.current(id, zone.dataset.zone as Tier);
    };

    const onDown = (event: PointerEvent) => {
      if (event.button || drag) return;
      const source = (event.target as Element).closest<HTMLElement>('[data-drag]');
      if (!source) return;
      drag = {
        id: source.dataset.drag!,
        photo: source.dataset.photo || null,
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        touch: event.pointerType === 'touch',
      };
      if (drag.touch) drag.timer = setTimeout(lift, HOLD_MS);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (!drag.ghost) {
        const far = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
        /* Bewoog de vinger meteen, dan was het scrollen. */
        if (drag.touch) {
          if (far > 9) end(false);
          return;
        }
        if (far <= 5) return;
        lift();
        return;
      }
      follow(drag.x, drag.y);
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    const onTouchMove = (event: TouchEvent) => {
      if (drag?.ghost) event.preventDefault();
    };
    const onMenu = (event: Event) => {
      if (drag) event.preventDefault();
    };
    const onNativeDrag = (event: Event) => {
      if ((event.target as Element).closest('[data-drag]')) event.preventDefault();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !drag?.ghost) return;
      event.stopPropagation();
      event.preventDefault();
      end(false);
    };

    host.addEventListener('pointerdown', onDown);
    host.addEventListener('dragstart', onNativeDrag);
    host.addEventListener('contextmenu', onMenu);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      end(false);
      release();
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('dragstart', onNativeDrag);
      host.removeEventListener('contextmenu', onMenu);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey, { capture: true });
    };
  }, [root, enabled, scrollPage]);
}
