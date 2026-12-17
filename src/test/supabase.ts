/**
 * A small in-memory stand-in for the Supabase client, for unit tests of server code.
 *
 * Every query is recorded (table, operation, payload and filter calls). The result of a query comes
 * from responses registered with `on(table, op, result)`: several registrations for the same key are
 * used in order, the last one sticks. Unregistered queries resolve to `{ data: null, error: null }`.
 */
import { vi } from 'vitest';

export type Result = { data?: unknown; error?: unknown; count?: number | null };
type Responder = Result | ((q: Query) => Result);

export interface Query {
  table: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' | 'rpc';
  payload?: unknown;
  /** Every chained call after the first, e.g. ['eq', 'id', 'x']. */
  chain: unknown[][];
  /** Shortcut: arguments of the first `select(...)` call, also after insert/update. */
  columns?: unknown;
  options?: unknown;
}

const CHAIN = [
  'eq', 'neq', 'in', 'is', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'or', 'not', 'match', 'contains', 'filter',
  'order', 'limit', 'range', 'returns', 'throwOnError', 'abortSignal', 'overlaps', 'textSearch', 'csv',
] as const;

export function createDb(opts: { user?: { id: string; email?: string } | null; authError?: unknown } = {}) {
  const responses = new Map<string, Responder[]>();
  const queries: Query[] = [];
  /** Keys whose last (sticky) response was already served: a later on() replaces it instead of queueing behind it. */
  const used = new Set<string>();
  let user = opts.user === undefined ? { id: 'user-1', email: 'me@example.com' } : opts.user;

  const respond = (q: Query, tail: 'single' | 'maybeSingle' | null): Result => {
    const key = `${q.table}:${q.op}`;
    const list = responses.get(key) ?? responses.get(`${q.table}:*`);
    let r: Result = { data: null, error: null };
    if (list && list.length) {
      if (list.length === 1) used.add(responses.get(key) ? key : `${q.table}:*`);
      const next = list.length > 1 ? list.shift()! : list[0];
      r = typeof next === 'function' ? next(q) : next;
    }
    const out = { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
    if (tail && Array.isArray(out.data)) out.data = out.data[0] ?? null;
    return out;
  };

  const builder = (q: Query) => {
    queries.push(q);
    const b: Record<string, unknown> = {};
    for (const name of CHAIN) b[name] = (...args: unknown[]) => { q.chain.push([name, ...args]); return b; };
    b.select = (...args: unknown[]) => { if (q.columns === undefined) q.columns = args[0]; q.chain.push(['select', ...args]); return b; };
    b.single = () => Promise.resolve(respond(q, 'single'));
    b.maybeSingle = () => Promise.resolve(respond(q, 'maybeSingle'));
    b.then = (ok: (v: Result) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(respond(q, null)).then(ok, bad);
    return b as any;
  };

  const storageBucket = {
    upload: vi.fn(async (..._a: any[]) => ({ data: { path: 'p' }, error: null })),
    remove: vi.fn(async (..._a: any[]) => ({ data: [], error: null })),
    download: vi.fn(async (..._a: any[]) => ({ data: new Blob(['x']), error: null })),
    createSignedUrl: vi.fn(async (path: string) => ({ data: { signedUrl: `https://signed/${path}` }, error: null })),
    createSignedUrls: vi.fn(async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}`, error: null })), error: null })),
    getPublicUrl: vi.fn((path: string) => ({ data: { publicUrl: `https://public/${path}` } })),
    list: vi.fn(async (..._a: any[]) => ({ data: [], error: null })),
  };

  const auth = {
    getUser: vi.fn(async (..._a: any[]) => ({ data: { user }, error: opts.authError ?? null })),
    getSession: vi.fn(async (..._a: any[]) => ({ data: { session: user ? { user } : null }, error: null })),
    signInWithPassword: vi.fn(async (..._a: any[]) => ({ data: {}, error: null })),
    signUp: vi.fn(async (..._a: any[]) => ({ data: { user, session: null }, error: null })),
    signOut: vi.fn(async (..._a: any[]) => ({ error: null })),
    resetPasswordForEmail: vi.fn(async (..._a: any[]) => ({ data: {}, error: null })),
    updateUser: vi.fn(async (..._a: any[]) => ({ data: { user }, error: null })),
    exchangeCodeForSession: vi.fn(async (..._a: any[]) => ({ data: {}, error: null })),
    verifyOtp: vi.fn(async (..._a: any[]) => ({ data: {}, error: null })),
    signInWithOAuth: vi.fn(async (..._a: any[]) => ({ data: { url: 'https://oauth' }, error: null })),
    resend: vi.fn(async (..._a: any[]) => ({ data: {}, error: null })),
    onAuthStateChange: vi.fn((..._a: any[]) => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  };

  const client = {
    from: (table: string) => {
      const start = (op: Query['op']) => (payload?: unknown, options?: unknown) => builder({ table, op, payload, options, chain: [] });
      return {
        select: (columns?: unknown, options?: unknown) => { const b = builder({ table, op: 'select', columns, options, chain: [] }); return b; },
        insert: start('insert'),
        update: start('update'),
        upsert: start('upsert'),
        delete: start('delete'),
      };
    },
    rpc: (fn: string, payload?: unknown) => builder({ table: `rpc:${fn}`, op: 'rpc', payload, chain: [] }),
    storage: { from: vi.fn(() => storageBucket) },
    auth,
  };

  return {
    client: client as any,
    queries,
    storage: storageBucket,
    auth,
    /** Register a response for `table:op` (op may be '*'); for rpc use on('rpc:name', 'rpc', ...). */
    on(table: string, op: Query['op'] | '*', ...results: Responder[]) {
      const key = `${table}:${op}`;
      const prev = used.has(key) ? [] : (responses.get(key) ?? []);
      used.delete(key);
      responses.set(key, [...prev, ...results]);
      return this;
    },
    setUser(next: { id: string; email?: string } | null) { user = next; },
    /** All queries for a table (and optionally an operation). */
    find(table: string, op?: Query['op']) { return queries.filter((q) => q.table === table && (!op || q.op === op)); },
    reset() { responses.clear(); used.clear(); queries.length = 0; },
  };
}

export type Db = ReturnType<typeof createDb>;

/** Pull the value of the first `.eq(column, value)` on a query. */
export const eqOf = (q: Query | undefined, column: string) => q?.chain.find((c) => c[0] === 'eq' && c[1] === column)?.[2];
