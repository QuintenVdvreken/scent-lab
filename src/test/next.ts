/**
 * Shared fakes for Next.js server APIs. Import this module *after* calling
 * `vi.mock('next/headers', ...)` etc., or use `mockNext()` inside `vi.hoisted`.
 */
export class RedirectError extends Error {
  constructor(public url: string) { super(`NEXT_REDIRECT:${url}`); }
}
export class NotFoundError extends Error {
  constructor() { super('NEXT_NOT_FOUND'); }
}

export function cookieJar(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const sets: { name: string; value: string; options?: unknown }[] = [];
  return {
    get: (name: string) => (store.has(name) ? { name, value: store.get(name)! } : undefined),
    getAll: () => [...store].map(([name, value]) => ({ name, value })),
    has: (name: string) => store.has(name),
    set: (name: string | { name: string; value: string }, value?: string, options?: unknown) => {
      if (typeof name === 'object') { store.set(name.name, name.value); sets.push(name); return; }
      store.set(name, value ?? ''); sets.push({ name, value: value ?? '', options });
    },
    delete: (name: string) => { store.delete(name); },
    sets,
    store,
  };
}

export function headerBag(initial: Record<string, string> = {}) {
  const h = new Headers(initial);
  return h;
}
