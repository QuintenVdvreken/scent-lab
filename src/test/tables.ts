/**
 * Real rows behind the fake Supabase client: `useTables(db, { batches: [...] })` answers selects, inserts,
 * updates and deletes from the arrays, with the filters the app uses (eq, in, contains, order, limit).
 * `fail` makes one operation fail, optionally only from the n-th call.
 */
import type { Db, Query } from '@/test/supabase';

export type Row = Record<string, any>;
export type Tables = Record<string, Row[]>;

const holds = (value: any, part: any): boolean =>
  part && typeof part === 'object' ? Boolean(value) && Object.entries(part).every(([key, inner]) => holds(value[key], inner)) : value === part;

function matching(rows: Row[], q: Query) {
  let out = rows;
  for (const [name, column, value] of q.chain as [string, string, any][]) {
    if (name === 'eq') out = out.filter((row) => row[column] === value);
    if (name === 'in') out = out.filter((row) => value.includes(row[column]));
    if (name === 'contains') out = out.filter((row) => holds(row[column], value));
    if (name === 'order') {
      const sign = (value as { ascending?: boolean } | undefined)?.ascending === false ? -1 : 1;
      out = [...out].sort((a, b) => (a[column] === b[column] ? 0 : (a[column] ?? '') < (b[column] ?? '') ? -sign : sign));
    }
  }
  const limit = q.chain.find((call) => call[0] === 'limit')?.[1] as number | undefined;
  return limit == null ? out : out.slice(0, limit);
}

/** What the database fills in itself on insert. */
const DEFAULTS: Record<string, Row> = { batches: { status: 'planned', locked: false, label: null, created_at: '2026-12-22T00:00:00Z' }, batch_items: { actual_g: null } };

export function useTables(db: Db, start: Tables) {
  const tables: Tables = structuredClone(start);
  let next = 0;
  const newId = () => `00000000-0000-4000-9000-${String(++next).padStart(12, '0')}`;
  const failures = new Map<string, { from: number; seen: number; error: { code?: string; message: string } | null }>();
  const failing = (key: string) => {
    const hit = failures.get(key);
    if (!hit || ++hit.seen < hit.from) return null;
    return { data: null, error: hit.error };
  };
  for (const table of Object.keys(tables)) {
    db.on(table, 'select', (q) => failing(`${table}:select`) ?? { data: matching(tables[table], q).map((row) => structuredClone(row)) });
    db.on(table, 'insert', (q) => {
      const bad = failing(`${table}:insert`);
      if (bad) return bad;
      const rows = [q.payload].flat().map((row) => ({ id: newId(), ...DEFAULTS[table], ...structuredClone(row as Row) }));
      tables[table].push(...rows);
      return { data: rows };
    });
    db.on(table, 'update', (q) => {
      const bad = failing(`${table}:update`);
      if (bad) return bad;
      const rows = matching(tables[table], q);
      for (const row of rows) Object.assign(row, structuredClone(q.payload as Row));
      return { data: rows.map((row) => structuredClone(row)) };
    });
    db.on(table, 'delete', (q) => {
      const bad = failing(`${table}:delete`);
      if (bad) return bad;
      const gone = new Set(matching(tables[table], q));
      tables[table] = tables[table].filter((row) => !gone.has(row));
      return { data: null };
    });
  }
  /* Formula versions are written through two functions in the database. */
  db.on('rpc:clone_formula_version', 'rpc', (q) => {
    const bad = failing('clone');
    if (bad) return bad;
    const from = tables.formula_versions.find((row) => row.id === (q.payload as Row).p_from)!;
    const id = newId();
    tables.formula_versions.push({ ...from, id, version: Math.max(...tables.formula_versions.map((row) => row.version)) + 1 });
    return { data: id };
  });
  db.on('rpc:replace_formula_items', 'rpc', (q) => {
    const bad = failing('items');
    if (bad) return bad;
    const { p_version, p_items, p_notes } = q.payload as Row;
    tables.formula_items = [...tables.formula_items.filter((row) => row.version_id !== p_version), ...p_items.map((item: Row) => ({ ...item, version_id: p_version }))];
    Object.assign(tables.formula_versions.find((row) => row.id === p_version)!, { notes: p_notes });
    return { data: null };
  });
  return {
    tables,
    /** Make `table:op` (or 'clone' / 'items') fail, from the n-th call on. `error: null` = no rows, no error. */
    fail(key: string, { from = 1, error = { message: 'x' } }: { from?: number; error?: { code?: string; message: string } | null } = {}) {
      failures.set(key, { from, seen: 0, error });
    },
    heal: () => failures.clear(),
  };
}
