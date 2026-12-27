// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { render } from '@testing-library/react';
import HashScroll from '@/components/ui/HashScroll';

afterEach(() => { window.location.hash = ''; });

test('jumps to the part in the address, and does nothing without one', () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  render(<HashScroll />);
  window.location.hash = '#gone';
  render(<HashScroll />);
  expect(scroll).not.toHaveBeenCalled();
  window.location.hash = '#modules';
  render(<><section id="modules" /><HashScroll /></>);
  expect(scroll).toHaveBeenCalledTimes(1);
});
