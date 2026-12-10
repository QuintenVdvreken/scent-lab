'use client';

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { cx } from './cx';

/** Tekstvak dat meegroeit met de inhoud: geen scrollbalkjes, geen lege vlakken. */
export function AutoTextarea({ className, value, minRows = 1, ...rest }: ComponentPropsWithoutRef<'textarea'> & { minRows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} rows={minRows} value={value} className={cx('block w-full resize-none overflow-hidden', className)} {...rest} />;
}
