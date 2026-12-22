/**
 * Wat er nu op het scherm staat, als tekst voor Lumen: ook wat je nog niet bewaard hebt.
 * Loopt in de browser, op het moment dat je verstuurt. Nooit mee: wachtwoorden, verborgen velden, bestanden,
 * alles in [data-ai-skip], onzichtbare delen en Lumen zelf. E-mailadressen worden [email].
 */
export const MAX_VIEW = 6000;

const SKIP = 'script,style,svg,noscript,template,[data-ai-skip],[data-lumen],[aria-hidden="true"],[hidden]';
const BLOCK = /^(P|DIV|LI|TR|SECTION|ARTICLE|HEADER|FOOTER|UL|OL|TABLE|TBODY|THEAD|DL|DT|DD|FIELDSET|FORM|LABEL|LEGEND|ASIDE|H[1-6])$/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

const visible = (el: HTMLElement) => {
  const css = getComputedStyle(el);
  return css.display !== 'none' && css.visibility !== 'hidden';
};

function labelOf(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string {
  const label = el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent ?? el.getAttribute('placeholder') ?? '';
  return label.replace(/\s+/g, ' ').trim();
}

function fieldText(el: HTMLElement): string | null {
  if (el instanceof HTMLSelectElement) return `${labelOf(el)}: ${el.selectedOptions[0]?.textContent?.trim() ?? ''}`;
  if (el instanceof HTMLTextAreaElement) return `${labelOf(el)}: ${el.value.trim()}`;
  if (!(el instanceof HTMLInputElement)) return null;
  if (['password', 'hidden', 'file', 'submit', 'button', 'email'].includes(el.type)) return '';
  if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? `[x] ${labelOf(el)}` : '';
  return `${labelOf(el)}: ${el.value.trim()}`;
}

function walk(node: Node, out: string[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    out.push(node.textContent!.replace(/\s+/g, ' '));
    return;
  }
  if (!(node instanceof HTMLElement)) return;
  /* Een formulier dat even achter Lumen zit (Drawer) is wel wat je bekijkt. */
  const behind = node.hasAttribute('data-ai-behind');
  if (!behind && (node.matches(SKIP) || !visible(node))) return;
  const field = fieldText(node);
  if (field !== null) {
    if (field) out.push('\n', field, '\n');
    return;
  }
  /* Een gekozen knop (chip, tab) is ook informatie. */
  if (node.getAttribute('aria-pressed') === 'true' || node.getAttribute('aria-selected') === 'true') out.push(' [x] ');
  const heading = /^H[1-6]$/.test(node.tagName);
  const block = heading || BLOCK.test(node.tagName);
  out.push(block ? '\n' : ' ', heading ? '# ' : '');
  for (const child of node.childNodes) walk(child, out);
  out.push(block ? '\n' : ' ');
}

const textOf = (el: Element) => {
  const out: string[] = [];
  /* De wortel zelf telt altijd mee: een open paneel zet aria-hidden op de rest van de pagina. */
  for (const child of el.childNodes) walk(child, out);
  return out
    .join('')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && line !== '#')
    .join('\n');
};

/** Hele regels, tot de tekst past. */
export function fitLines(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const kept = cut.slice(0, Math.max(0, cut.lastIndexOf('\n')));
  const rest = text.slice(kept.length).split('\n').filter(Boolean).length;
  return `${kept}\n(${rest} more rows not shown)`.trimStart();
}

export function takeSnapshot(root: Document, path: string): string | null {
  const settings = path.startsWith('/app/settings');
  const sources = settings
    ? [...root.querySelectorAll('[data-ai-include]')]
    : /* Het open paneel eerst: daar ben je mee bezig. */
      [...root.querySelectorAll('[role="dialog"]:not([data-lumen],[data-closed],[data-ending-style])'), ...root.querySelectorAll('main')];
  const text = sources.map(textOf).filter(Boolean).join('\n---\n').replace(EMAIL, '[email]');
  return text ? fitLines(text, MAX_VIEW - 40) : null;
}
