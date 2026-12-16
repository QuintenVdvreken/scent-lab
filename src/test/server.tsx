/**
 * Render React Server Components in a jsdom test. Async components cannot render on the client,
 * so `resolveServer` first walks the tree: it calls every function component it can (awaiting async
 * ones) and keeps the ones that need a client render (hooks) as elements, with their props resolved.
 */
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { render } from '@testing-library/react';

const isNodeLike = (v: unknown) => isValidElement(v) || (Array.isArray(v) && v.some(isNodeLike));

async function resolveProps(props: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  let changed = false;
  for (const [key, value] of Object.entries(props)) {
    if (isNodeLike(value)) { out[key] = await resolveServer(value as ReactNode); changed = true; }
  }
  return changed ? out : null;
}

export async function resolveServer(node: ReactNode): Promise<ReactNode> {
  if (node == null || typeof node !== 'object') return node;
  if (Array.isArray(node)) return Promise.all(node.map((n) => resolveServer(n)));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === 'function') {
    let out: unknown;
    try {
      out = (el.type as (p: unknown) => unknown)(el.props);
    } catch {
      /* A client component (hooks): render it later, but resolve server pieces passed in as props. */
      const props = await resolveProps(el.props);
      return props ? cloneElement(el, props) : el;
    }
    return resolveServer((await out) as ReactNode);
  }
  const props = await resolveProps(el.props);
  return props ? cloneElement(el, props) : el;
}

export async function renderServer(node: ReactNode) {
  return render(<>{await resolveServer(node)}</>);
}
