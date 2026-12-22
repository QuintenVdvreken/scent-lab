'use client';

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type Ref } from 'react';
import { cx } from './cx';

/** Hoogte = inhoud, met `maxRows` als bovengrens (daarna scrolt het vak zelf). */
function fit(el: HTMLTextAreaElement, maxRows?: number) {
  el.style.height = 'auto';
  const border = el.offsetHeight - el.clientHeight;
  let height = el.scrollHeight + border;
  let scrolls = false;
  if (maxRows) {
    const css = getComputedStyle(el);
    const max = maxRows * (parseFloat(css.lineHeight) || 20) + (parseFloat(css.paddingTop) || 0) + (parseFloat(css.paddingBottom) || 0) + border;
    scrolls = height > max;
    height = Math.min(height, max);
  }
  el.style.height = `${height}px`;
  el.style.overflowY = scrolls ? 'auto' : 'hidden';
}

/** Tekstvak dat meegroeit met de inhoud, ook als het smaller of breder wordt. */
export function AutoTextarea({
  className,
  value,
  minRows = 1,
  maxRows,
  ref: outer,
  ...rest
}: ComponentPropsWithoutRef<'textarea'> & { minRows?: number; maxRows?: number; ref?: Ref<HTMLTextAreaElement> }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    /* Een layout-effect loopt pas als de ref gezet is. */
    fit(ref.current!, maxRows);
  }, [value, maxRows]);
  useLayoutEffect(() => {
    const el = ref.current!;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      /* Alleen op breedte: onze eigen hoogte mag geen nieuwe meting starten. */
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit(el, maxRows);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [maxRows]);
  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        if (typeof outer === 'function') outer(el);
        else if (outer) outer.current = el;
      }}
      rows={minRows}
      value={value}
      className={cx('block w-full resize-none overflow-hidden', className)}
      {...rest}
    />
  );
}
