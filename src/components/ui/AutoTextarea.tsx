'use client';

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { cx } from './cx';

/** Tekstvak dat meegroeit met de inhoud: geen scrollbalkjes, geen lege vlakken. */
export function AutoTextarea({ className, value, minRows = 1, ...rest }: ComponentPropsWithoutRef<'textarea'> & { minRows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    /* Een layout-effect loopt pas als de ref gezet is. */
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} rows={minRows} value={value} className={cx('block w-full resize-none overflow-hidden', className)} {...rest} />;
}
