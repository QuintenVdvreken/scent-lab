import '@testing-library/jest-dom/vitest';

/* Browser APIs that jsdom does not have, for component tests (files with `@vitest-environment jsdom`). */
if (typeof window !== 'undefined') {
  const g = globalThis as Record<string, unknown>;
  if (!window.matchMedia) {
    window.matchMedia = (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }) as MediaQueryList;
  }
  if (!g.ResizeObserver) g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  if (!g.IntersectionObserver) {
    g.IntersectionObserver = class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe(el: Element) { this.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      unobserve() {} disconnect() {} takeRecords() { return []; }
    };
  }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  if (!Element.prototype.getAnimations) Element.prototype.getAnimations = () => [];
  if (!window.scrollTo) window.scrollTo = () => {};
}

/* Testing Library only cleans up by itself with test globals; unmount rendered trees after each component test. */
import { afterEach } from 'vitest';
afterEach(async () => {
  if (typeof window !== 'undefined') (await import('@testing-library/react')).cleanup();
});
