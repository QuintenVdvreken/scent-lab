// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { NOW_HEADLINE, NOW_PRIMARY, focusLost, returnFocus, useReturnFocus } from '@/components/batches/now/focus';

afterEach(() => {
  document.body.innerHTML = '';
});

const el = (tag: string, attrs: Record<string, string> = {}, parent: HTMLElement = document.body) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.appendChild(node);
  return node;
};

describe('returnFocus (C4)', () => {
  test('the opener while it is on the page, else the Now primary, else the headline, else nothing', () => {
    const opener = el('button');
    const primary = el('button', { [NOW_PRIMARY]: '' });
    const headline = el('h2', { [NOW_HEADLINE]: '', tabindex: '-1' });
    expect(returnFocus(opener)).toBe(opener);
    opener.remove();
    expect(returnFocus(opener)).toBe(primary);
    expect(returnFocus(null)).toBe(primary);
    expect(returnFocus(document.body)).toBe(primary);
    /* A primary or opener in a stage that is fading out (inert) does not count. */
    const fading = el('div', { inert: '' });
    const old = el('button', {}, fading);
    primary.remove();
    expect(returnFocus(old)).toBe(headline);
    headline.remove();
    expect(returnFocus(null)).toBeNull();
  });

  test('useReturnFocus remembers what had focus when the panel opened', () => {
    const opener = el('button');
    const primary = el('button', { [NOW_PRIMARY]: '' });
    opener.focus();
    const { result, rerender } = renderHook(({ open }) => useReturnFocus(open), { initialProps: { open: false } });
    expect(result.current()).toBe(primary);
    rerender({ open: true });
    expect(result.current()).toBe(opener);
    opener.remove();
    expect(result.current()).toBe(primary);
  });
});

describe('focusLost (G2)', () => {
  test('on <body>, nothing, or inside a fading (inert) stage: lost; a live control or field: not lost', () => {
    document.body.focus();
    expect(focusLost()).toBe(true);
    const field = el('input');
    field.focus();
    expect(focusLost()).toBe(false);
    const fading = el('div');
    const old = el('button', {}, fading);
    old.focus();
    fading.setAttribute('inert', '');
    expect(focusLost()).toBe(true);
    const spy = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    expect(focusLost()).toBe(true);
    spy.mockRestore();
  });
});
