/**
 * Look inside a React element tree without rendering it: for page tests, where the page function
 * already ran and we only want to see which components it chose and with which props.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';

type El = ReactElement<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Every element in the tree (depth first), also inside props that hold elements. */
export function elements(node: ReactNode): El[] {
  const out: El[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isValidElement(n)) return;
    const el = n as El;
    out.push(el);
    for (const value of Object.values(el.props)) if (isValidElement(value) || Array.isArray(value)) walk(value);
  };
  walk(node);
  return out;
}

/** Elements of one component (or tag name). */
export const findAll = (node: ReactNode, type: unknown) => elements(node).filter((e) => e.type === type);
/** Props of the first element of that type; throws when it is missing. */
export function propsOf<P = Record<string, any>>(node: ReactNode, type: unknown): P { // eslint-disable-line @typescript-eslint/no-explicit-any
  const hit = findAll(node, type)[0];
  if (!hit) throw new Error(`No ${typeof type === 'string' ? type : ((type as { name?: string })?.name ?? 'element')} in the tree`);
  return hit.props as P;
}
/** All text in the tree, joined, for quick checks on headings and labels. */
export function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return '';
}
