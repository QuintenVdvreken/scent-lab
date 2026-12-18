// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const labels = vi.hoisted(() => ({
  loadLabelStudio: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ design: null, template: null, logo: null, mode: null, synced: false })),
  saveBatchLabelDesign: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  saveLabelStudio: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
}));
vi.mock('@/app/actions/labels', () => labels);
const toast = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.push }));

import BottleLabelStudio from '@/components/batches/BottleLabelStudio';

/* ---------- Browser stand-ins ---------- */

const env = {
  boxes: {} as Record<string, { x: number; y: number; width: number; height: number }>,
  throwBox: new Set<string>(),
  ctm: { inverse: () => ({ s: 1 }) } as null | { inverse: () => { s: number } },
  captured: true,
  img: { w: 200, h: 100, fail: (_src: string) => false },
  dataUrl: 'data:image/png;base64,AAAA',
  ctx: true,
  ro: null as null | ((entries: Any[]) => void),
};
class FakeImage {
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  naturalWidth = env.img.w;
  naturalHeight = env.img.h;
  private s = '';
  set src(v: string) {
    this.s = v;
    queueMicrotask(() => (env.img.fail(v) ? this.onerror?.() : this.onload?.()));
  }
  get src() {
    return this.s;
  }
}
const proto = (globalThis as Any).SVGElement.prototype;
const clicks: string[] = [];

beforeEach(() => {
  localStorage.clear();
  env.boxes = {};
  env.throwBox = new Set();
  env.ctm = { inverse: () => ({ s: 1 }) };
  env.captured = true;
  env.img = { w: 200, h: 100, fail: () => false };
  env.dataUrl = 'data:image/png;base64,AAAA';
  env.ctx = true;
  env.ro = null;
  clicks.length = 0;
  labels.loadLabelStudio.mockImplementation(async () => ({ design: null, template: null, logo: null, mode: null, synced: false }));
  labels.saveBatchLabelDesign.mockImplementation(async () => ({ ok: true }));
  labels.saveLabelStudio.mockImplementation(async () => ({ ok: true }));
  proto.getBBox = function (this: Element) {
    const id = this.getAttribute('data-el') ?? '';
    if (env.throwBox.has(id)) throw new Error('not drawn');
    return env.boxes[id] ?? { x: 2, y: 2, width: 10, height: 4 };
  };
  proto.getScreenCTM = () => env.ctm;
  proto.setPointerCapture = vi.fn();
  proto.hasPointerCapture = () => env.captured;
  proto.releasePointerCapture = vi.fn();
  (globalThis as Any).DOMPoint = class {
    constructor(
      public x = 0,
      public y = 0,
    ) {}
    matrixTransform(m: { s: number }) {
      return { x: this.x / m.s, y: this.y / m.s };
    }
  };
  (globalThis as Any).ResizeObserver = class {
    constructor(cb: (e: Any[]) => void) {
      env.ro = cb;
    }
    observe() {}
    disconnect() {}
  };
  (window as Any).Image = FakeImage;
  HTMLCanvasElement.prototype.getContext = (() => (env.ctx ? { drawImage: () => {} } : null)) as Any;
  HTMLCanvasElement.prototype.toDataURL = () => env.dataUrl;
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push(this.download);
  });
  window.print = vi.fn();
});
afterEach(() => {
  delete document.body.dataset.printingLabel;
});

const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const flush = () => act(async () => {});

const L: Record<string, string> = { pubBackToBatch: 'Back to batch', lblViewQr: 'View QR page' };
const base = {
  batchId: 'b1',
  number: 'B-001',
  productName: 'Rose',
  version: 2,
  bottleMl: 30,
  bottles: 3,
  concentratePct: 18,
  concentrationLabel: 'Eau de Parfum',
  publicUrl: '/b/tok',
  qrSize: 21,
  qrPath: 'M0 0h1v1H0z',
  L,
};
type Props = Partial<React.ComponentProps<typeof BottleLabelStudio>>;
async function setup(props: Props = {}) {
  const user = userEvent.setup();
  const r = render(<BottleLabelStudio {...base} {...props} />);
  await flush();
  return { user, ...r };
}

/* A small design with one of every kind of part. */
const D = {
  v: 1,
  w: 50,
  h: 30,
  theme: 'paper',
  frame: true,
  els: [
    { id: 'name', kind: 'text', x: 3, y: 10, text: '{name}', size: 4, weight: 700, font: 'sans', tone: 'ink', align: 'start', caps: false, track: 0 },
    { id: 'qr', kind: 'qr', x: 30, y: 5, size: 12 },
    { id: 'logo', kind: 'logo', x: 3, y: 18, w: 8, h: 4 },
    { id: 'ln', kind: 'line', x: 3, y: 26, w: 20 },
    { id: 'note', kind: 'text', x: 3, y: 15, text: 'Hello', size: 3, weight: 400, font: 'sans', tone: 'ink', align: 'start', caps: false, track: 0 },
  ],
};
const own = (d: object = D) => localStorage.setItem('scentlab:label:b1', JSON.stringify(d));
const withEls = (els: object[]) => ({ ...D, els });

const canvas = () => screen.getAllByRole('img').find((e) => e.tagName === 'svg' && /mm$/.test(e.getAttribute('aria-label') ?? ''))! as unknown as SVGSVGElement;
const part = (id: string) => canvas().querySelector(`[data-el="${id}"]`) as Element;
const list = () => screen.getByText(/^(On the label|Op het etiket)$/).parentElement!.querySelector('ul')!;
const listItem = (name: string) => within(list()).getByRole('button', { name: new RegExp(`^${name}$`) });
const addLogoBtn = () => screen.getAllByRole('button', { name: 'Logo' }).at(-1)!;
const undoBtn = () => screen.getByRole('button', { name: 'Undo' });
const redoBtn = () => screen.getByRole('button', { name: 'Redo' });
const labelSize = () => (screen.getByRole('textbox', { name: 'Width in mm' }) as HTMLInputElement).value + 'x' + (screen.getByRole('textbox', { name: 'Height in mm' }) as HTMLInputElement).value;

describe('BottleLabelStudio: start', () => {
  test('starts from the automatic design for this bottle', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Label for Rose' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to batch' })).toHaveAttribute('href', '/app/batches/b1');
    expect(screen.getByLabelText('Upload logo')).toBeInTheDocument();
    for (const n of ['Concentration', 'Name', 'Volume', 'Batch', 'QR code']) expect(listItem(n)).toBeInTheDocument();
    expect(screen.getByText('Fits this 30 ml bottle.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print 3/ })).toBeInTheDocument();
    expect(screen.getByText('24 per A4 with cut lines. Print at 100% scale.')).toBeInTheDocument();
    expect(canvas().textContent).toContain('EAU DE PARFUM · 18%');
    expect(canvas().textContent).toContain('v2 · B-001');
    expect(labelSize()).toBe('50x30');
    expect(screen.getByText('Click a part to change it, or drag it somewhere else.')).toBeInTheDocument();
  });

  test('fills the fields from what the batch knows', async () => {
    const { unmount } = await setup({ bottleMl: 7.25, productName: '', version: null, concentrationLabel: null, bottles: null, L: { ...L, bLogoUpload: 'Logo file' } });
    expect(screen.getByRole('heading', { name: 'Label for B-001' })).toBeInTheDocument();
    expect(canvas().textContent).toContain('7.3 ml');
    expect(canvas().textContent).not.toContain('v2');
    expect(screen.getByLabelText('Logo file')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Print$/ })).toBeInTheDocument();
    unmount();
    await setup({ concentratePct: null });
    expect(canvas().textContent).toContain('EAU DE PARFUM');
    expect(canvas().textContent).not.toContain('%');
  });

  test('shows what this browser remembers first', async () => {
    own();
    localStorage.setItem('scentlab:label', JSON.stringify({ mode: 'roll' }));
    localStorage.setItem('scentlab:label-logo', 'data:image/png;base64,LOGO');
    await setup();
    expect(listItem('Hello')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Label printer' })).toHaveAttribute('aria-pressed', 'true');
    expect(canvas().querySelector('image')).toHaveAttribute('href', 'data:image/png;base64,LOGO');
  });

  test('falls back to the saved default and ignores what is not valid', async () => {
    localStorage.setItem('scentlab:label-template', JSON.stringify(withEls([D.els[4]])));
    localStorage.setItem('scentlab:label', JSON.stringify({ mode: 'other' }));
    localStorage.setItem('scentlab:label-logo', 'https://example.com/logo.png');
    localStorage.setItem('scentlab:label:b1', '{oops');
    await setup();
    expect(listItem('Hello')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'A4 sheet' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('works without storage', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await setup();
    expect(listItem('Name')).toBeInTheDocument();
    get.mockRestore();
  });
});

describe('BottleLabelStudio: your account', () => {
  test('the account wins and takes over what only this browser had', async () => {
    own();
    localStorage.setItem('scentlab:label-template', JSON.stringify(D));
    localStorage.setItem('scentlab:label', JSON.stringify({ mode: 'sheet' }));
    localStorage.setItem('scentlab:label-logo', 'data:image/png;base64,LOCAL');
    labels.loadLabelStudio.mockResolvedValue({ design: null, template: withEls([D.els[1]]), logo: null, mode: null, synced: true });
    await setup();
    expect(within(list()).getAllByRole('button', { name: /^(QR code|Show|Hide)/ })).toHaveLength(2);
    expect(labels.saveBatchLabelDesign).toHaveBeenCalledWith('b1', expect.objectContaining({ w: 50 }));
    expect(labels.saveLabelStudio).toHaveBeenCalledWith({ logo: 'data:image/png;base64,LOCAL', mode: 'sheet' });
  });

  test('uses the account design, mode and logo and has nothing to take over', async () => {
    labels.loadLabelStudio.mockResolvedValue({ design: withEls([D.els[3]]), template: null, logo: 'data:image/png;base64,ACC', mode: 'roll', synced: true });
    await setup();
    expect(listItem('Line')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Label printer' })).toHaveAttribute('aria-pressed', 'true');
    expect(labels.saveLabelStudio).not.toHaveBeenCalledWith(expect.objectContaining({ logo: expect.anything() }));
    expect(labels.saveBatchLabelDesign).not.toHaveBeenCalled();
  });

  test('takes over the local default when the account has none', async () => {
    localStorage.setItem('scentlab:label-template', JSON.stringify(D));
    labels.loadLabelStudio.mockResolvedValue({ design: null, template: null, logo: null, mode: null, synced: true });
    await setup();
    expect(labels.saveLabelStudio).toHaveBeenCalledWith({ template: expect.objectContaining({ w: 50 }) });
  });

  test('stays on this browser when signed out or offline', async () => {
    own();
    await setup();
    expect(listItem('Hello')).toBeInTheDocument();
    labels.loadLabelStudio.mockRejectedValue(new Error('offline'));
    await setup();
    expect(labels.saveLabelStudio).not.toHaveBeenCalled();
  });

  test('ignores an answer that comes after closing', async () => {
    let resolve!: (v: Any) => void;
    labels.loadLabelStudio.mockImplementation(() => new Promise((r) => (resolve = r)));
    const { unmount } = await setup();
    unmount();
    await act(async () => resolve({ design: D, template: null, logo: null, mode: null, synced: true }));
    expect(labels.saveLabelStudio).not.toHaveBeenCalled();
  });

  test('saves changes to this browser and the account', async () => {
    labels.loadLabelStudio.mockResolvedValue({ design: null, template: null, logo: null, mode: null, synced: true });
    const { user } = await setup();
    await user.click(screen.getByRole('radio', { name: 'Kraft' }));
    await wait(750);
    expect(JSON.parse(localStorage.getItem('scentlab:label:b1')!).theme).toBe('kraft');
    expect(labels.saveBatchLabelDesign).toHaveBeenLastCalledWith('b1', expect.objectContaining({ theme: 'kraft' }));
    labels.saveBatchLabelDesign.mockRejectedValue(new Error('x'));
    labels.saveLabelStudio.mockRejectedValue(new Error('x'));
    await user.click(screen.getByRole('radio', { name: 'Atelier' }));
    await user.click(screen.getByRole('button', { name: 'Label printer' }));
    await wait(750);
    expect(JSON.parse(localStorage.getItem('scentlab:label')!)).toEqual({ mode: 'roll' });
    expect(labels.saveLabelStudio).toHaveBeenLastCalledWith({ mode: 'roll' });
  });

  test('only this browser keeps changes when not signed in', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('radio', { name: 'Kraft' }));
    await user.click(screen.getByRole('button', { name: 'Label printer' }));
    await wait(750);
    expect(JSON.parse(localStorage.getItem('scentlab:label:b1')!).theme).toBe('kraft');
    expect(labels.saveBatchLabelDesign).not.toHaveBeenCalled();
    expect(labels.saveLabelStudio).not.toHaveBeenCalled();
  });
});

describe('BottleLabelStudio: the label', () => {
  test('picks a size, a custom size or swaps width and height', async () => {
    const { user } = await setup();
    const sizeSel = screen.getByRole('combobox', { name: 'Size' });
    await user.selectOptions(sizeSel, 'ml50');
    expect(labelSize()).toBe('60x38');
    expect(screen.getByText(/For 30 ml, bottle 30 ml fits\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use it' }));
    expect(labelSize()).toBe('50x30');
    await user.selectOptions(sizeSel, 'custom');
    expect(labelSize()).toBe('50x30');
    expect(undoBtn()).not.toBeDisabled();

    const width = screen.getByRole('textbox', { name: 'Width in mm' });
    const height = screen.getByRole('textbox', { name: 'Height in mm' });
    await user.clear(width);
    await user.type(width, '0{Enter}');
    expect(labelSize()).toBe('50x30');
    await user.clear(width);
    await user.type(width, 'abc');
    await user.tab();
    expect(labelSize()).toBe('50x30');
    await user.clear(width);
    await user.type(width, '55{Enter}');
    expect(labelSize()).toBe('55x30');
    expect(screen.getByText(/Between 10 and 150 mm\./)).toBeInTheDocument();
    await user.clear(height);
    await user.type(height, '33,5{Enter}');
    expect(labelSize()).toBe('55x33.5');
    await user.click(screen.getByRole('button', { name: 'Swap width and height' }));
    expect(labelSize()).toBe('33.5x55');
    expect(screen.getByText(/33.5 × 55 mm/, { selector: 'div' })).toBeInTheDocument();
  });

  test('a size that does not change keeps the history clean', async () => {
    const { user } = await setup();
    const width = screen.getByRole('textbox', { name: 'Width in mm' });
    await user.clear(width);
    await user.type(width, '50{Enter}');
    expect(undoBtn()).toBeDisabled();
  });

  test('sets the background and frame, with undo and redo', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('radio', { name: 'Kraft' }));
    expect(screen.getByRole('radio', { name: 'Kraft' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('checkbox', { name: 'Thin frame line' }));
    expect(screen.getByRole('checkbox', { name: 'Thin frame line' })).not.toBeChecked();
    await user.click(undoBtn());
    expect(screen.getByRole('checkbox', { name: 'Thin frame line' })).toBeChecked();
    await user.click(undoBtn());
    expect(screen.getByRole('radio', { name: 'Paper' })).toHaveAttribute('aria-checked', 'true');
    expect(undoBtn()).toBeDisabled();
    await user.click(redoBtn());
    await user.click(redoBtn());
    expect(screen.getByRole('checkbox', { name: 'Thin frame line' })).not.toBeChecked();
    expect(redoBtn()).toBeDisabled();
  });

  test('lists the parts: hide, show, hover and pick one', async () => {
    own(withEls([...D.els, { id: 'gone', kind: 'text', x: 1, y: 1, text: 'Secret', size: 3, hidden: true }]));
    const { user } = await setup();
    await user.click(listItem('Secret'));
    expect(screen.getByText('On the label')).toBeInTheDocument();
    fireEvent.pointerEnter(listItem('Secret'));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).toBeNull();
    fireEvent.pointerEnter(listItem('Hello'));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).not.toBeNull();
    fireEvent.pointerLeave(listItem('Hello'));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show Secret' }));
    expect(canvas().textContent).toContain('Secret');
    await user.click(screen.getByRole('button', { name: 'Hide Secret' }));
    expect(canvas().textContent).not.toContain('Secret');
    await user.click(listItem('Hello'));
    expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Hello');
    await user.click(screen.getByRole('button', { name: 'Label' }));
    expect(screen.getByText('On the label')).toBeInTheDocument();
  });

  test('rearranges and keeps your own parts', async () => {
    own();
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Rearrange' }));
    expect(listItem('Concentration')).toBeInTheDocument();
    expect(listItem('Hello')).toBeInTheDocument();
    expect(listItem('Line')).toBeInTheDocument();
  });

  test('saves the design as the default for new labels', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Save as default' }));
    expect(JSON.parse(localStorage.getItem('scentlab:label-template')!).els[1].text).toBe('{name}');
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'Saved as the default for new labels.', tone: 'ok' });
    labels.saveLabelStudio.mockRejectedValue(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Save as default' }));
    expect(toast.push).toHaveBeenCalledTimes(2);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await user.click(screen.getByRole('button', { name: 'Save as default' }));
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'Saving failed. Check your connection and try again.', tone: 'bad' });
    set.mockRestore();
  });
});

describe('BottleLabelStudio: editing a part', () => {
  test('text: words, fields, typeface, weight, size, alignment, colour, spacing and capitals', async () => {
    own();
    const { user } = await setup();
    await user.click(listItem('Hello'));
    const ta = screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement;
    await user.type(ta, ' you');
    expect(canvas().textContent).toContain('Hello you');
    /* A field without focus goes at the end … */
    ta.blur();
    fireEvent.click(screen.getByRole('button', { name: '+ name' }));
    expect(ta).toHaveValue('Hello you{name}');
    await wait(5);
    expect(document.activeElement).toBe(ta);
    /* … with focus at the caret. */
    ta.setSelectionRange(0, 5);
    fireEvent.click(screen.getByRole('button', { name: '+ date' }));
    expect(ta).toHaveValue('{date} you{name}');
    fireEvent.mouseDown(screen.getByRole('button', { name: '+ code' }));

    await user.click(screen.getByRole('button', { name: 'Serif' }));
    expect(screen.getByRole('button', { name: 'Serif' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Right' }));
    expect(screen.getByRole('button', { name: 'Right' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Left' }));
    await user.click(screen.getByRole('button', { name: 'Center' }));
    expect(screen.getByRole('button', { name: 'Center' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Grey' }));
    expect(screen.getByRole('button', { name: 'Grey' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByRole('slider', { name: 'Letter spacing' }), { target: { value: '0.2' } });
    expect(screen.getByRole('slider', { name: 'Letter spacing' })).toHaveValue('0.2');
    await user.click(screen.getByRole('checkbox', { name: 'Capitals' }));
    expect(canvas().textContent).toContain('YOU');

    const size = screen.getByRole('textbox', { name: 'Font size' });
    expect(size).toHaveValue('8.5');
    await user.click(screen.getByRole('button', { name: 'Font size: +' }));
    expect(size).toHaveValue('9');
    await user.click(screen.getByRole('button', { name: 'Font size: −' }));
    expect(size).toHaveValue('8.5');
    await user.clear(size);
    await user.type(size, '2,5{Enter}');
    expect(size).toHaveValue('2.5');
    expect(screen.getByText('Smaller than 3 pt is hard to read on paper.')).toBeInTheDocument();
    expect(screen.getByText('Some text is smaller than 3 pt and hard to read.')).toBeInTheDocument();
    await user.clear(size);
    await user.type(size, 'x');
    await user.tab();
    expect(size).toHaveValue('2.5');
    await user.clear(size);
    await user.type(size, '1{Enter}');
    expect(size).toHaveValue('2');
  });

  test('qr code, logo and line each have their own size', async () => {
    own();
    const { user } = await setup();
    await user.click(listItem('QR code'));
    expect(screen.getByText('Links to the page with notes and ingredients.')).toBeInTheDocument();
    const qr = screen.getByRole('textbox', { name: 'QR size' });
    await user.clear(qr);
    await user.type(qr, '6{Enter}');
    expect(screen.getByText('Below 1 cm a phone struggles to scan it.')).toBeInTheDocument();
    expect(screen.getByText('The QR code is smaller than 1 cm and scans poorly.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.getByRole('button', { name: 'Show QR code' })).toBeInTheDocument();

    await user.click(listItem('Logo'));
    expect(screen.getByText('No logo chosen yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Logo width: +' }));
    expect(screen.getByRole('textbox', { name: 'Logo width' })).toHaveValue('8.5');
    const fileClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: 'Choose logo' }));
    expect(fileClick).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Label' }));
    await user.click(listItem('Line'));
    await user.click(screen.getByRole('button', { name: 'Line length: −' }));
    expect(screen.getByRole('textbox', { name: 'Line length' })).toHaveValue('19');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(within(list()).queryByRole('button', { name: /^Line$/ })).toBeNull();
  });

  test('a logo you chose shows in the panel', async () => {
    own();
    localStorage.setItem('scentlab:label-logo', 'data:image/png;base64,LOGO');
    const { user } = await setup();
    await user.click(listItem('Logo'));
    expect(screen.getByRole('button', { name: 'Choose another logo' })).toBeInTheDocument();
    expect(document.querySelector('aside img')).toHaveAttribute('src', 'data:image/png;base64,LOGO');
  });

  test('moves a part by its position in mm and duplicates it', async () => {
    own();
    const { user } = await setup();
    await user.click(listItem('Hello'));
    const x = screen.getByRole('textbox', { name: 'Distance from left in mm' });
    await user.clear(x);
    await user.type(x, '7,5{Enter}');
    expect(screen.getByRole('textbox', { name: 'Distance from left in mm' })).toHaveValue('7.5');
    const y = screen.getByRole('textbox', { name: 'Distance from top in mm' });
    await user.clear(y);
    await user.type(y, 'up');
    await user.tab();
    expect(part('note').querySelector('text')).toHaveAttribute('y', '15');
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(canvas().querySelectorAll('[data-el^="text"]')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Distance from left in mm' })).toHaveValue('9');
  });
});

const pngFile = (name = 'logo.png', type = 'image/png') => new File(['png-bytes'], name, { type });
/* Every file read the studio starts; `upload` waits for these instead of a fixed pause, so a busy machine cannot outrun it. */
const reads: Promise<unknown>[] = [];
const realRead = FileReader.prototype.readAsDataURL;
beforeEach(() => {
  reads.length = 0;
  FileReader.prototype.readAsDataURL = function (this: FileReader, blob: Blob) {
    reads.push(new Promise((r) => this.addEventListener('loadend', r, { once: true })));
    return realRead.call(this, blob);
  };
});
afterEach(() => {
  FileReader.prototype.readAsDataURL = realRead;
});
const upload = (file?: File) => act(async () => {
  reads.length = 0;
  fireEvent.change(screen.getByLabelText(/^(Upload logo|Logo uploaden)$/), { target: { files: file ? [file] : [] } });
  await Promise.all(reads);
  /* After the read the rest (picture, save, placing) is promise work: one task later it is all done. */
  await new Promise((r) => setTimeout(r, 0));
});

describe('BottleLabelStudio: adding parts', () => {
  test('adds a text and a line', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Text' }));
    expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('New text');
    await wait(60);
    expect((screen.getByRole('textbox', { name: 'Text' }) as HTMLTextAreaElement).selectionEnd).toBe(8);
    await user.click(screen.getByRole('button', { name: 'Label' }));
    await user.click(screen.getByRole('button', { name: 'Line' }));
    expect(screen.getByRole('textbox', { name: 'Line length' })).toHaveValue('44');
  });

  test('a logo: pick a file, then place it', async () => {
    const fileClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    const { user } = await setup();
    await user.click(addLogoBtn());
    expect(fileClick).toHaveBeenCalledTimes(1);
    await upload(pngFile());
    expect(localStorage.getItem('scentlab:label-logo')).toBe('data:image/png;base64,AAAA');
    expect(labels.saveLabelStudio).toHaveBeenCalledWith({ logo: 'data:image/png;base64,AAAA' });
    expect(screen.getByRole('textbox', { name: 'Logo width' })).toHaveValue('17.5');
    expect((screen.getByLabelText('Upload logo') as HTMLInputElement).value).toBe('');
    /* With a logo already chosen, adding places it again without asking for a file. */
    await user.click(screen.getByRole('button', { name: 'Label' }));
    env.img = { w: 0, h: 0, fail: () => false };
    await user.click(addLogoBtn());
    await flush();
    expect(fileClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: 'Logo width' })).toHaveValue('9');
  });

  test('a logo that cannot be measured is placed square, and a chosen file goes straight in', async () => {
    localStorage.setItem('scentlab:label-logo', 'data:image/png;base64,OLD');
    env.img.fail = (src) => src.includes('OLD');
    const { user } = await setup();
    await user.click(addLogoBtn());
    await flush();
    expect(screen.getByRole('textbox', { name: 'Logo width' })).toHaveValue('9');
    await user.click(screen.getByRole('button', { name: 'Label' }));
    await upload();
    expect(labels.saveLabelStudio).not.toHaveBeenCalled();
  });

  test('a new logo file on an existing logo keeps its width', async () => {
    own();
    env.img = { w: 100, h: 100, fail: () => false };
    await setup();
    await upload(pngFile('logo.svg', 'image/svg+xml'));
    expect(localStorage.getItem('scentlab:label-logo')).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(part('logo').querySelector('image')).toHaveAttribute('height', '8');
  });

  test('without an existing logo, a file goes straight on the label', async () => {
    env.dataUrl = 'x'.repeat(1_500_000);
    env.img = { w: 0, h: 0, fail: () => false };
    env.ctx = false;
    await setup();
    await upload(pngFile());
    expect(screen.getByRole('textbox', { name: 'Logo width' })).toHaveValue('9');
  });

  test('warns when the logo cannot be remembered and refuses files it cannot read', async () => {
    const orig = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'scentlab:label-logo') throw new Error('full');
      orig.call(this, k, v);
    });
    labels.saveLabelStudio.mockRejectedValue(new Error('too big'));
    await setup();
    await upload(pngFile());
    expect(toast.push).toHaveBeenCalledWith({ message: 'The logo is too large to remember; it stays until you close this window.', tone: 'warn' });

    const big = pngFile();
    Object.defineProperty(big, 'size', { value: 9 * 1024 * 1024 });
    await upload(big);
    const bad = { message: 'This file could not be read as a logo. Choose a PNG, JPG or SVG up to 8 MB.', tone: 'bad' };
    expect(toast.push).toHaveBeenLastCalledWith(bad);
    toast.push.mockClear();
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.({} as Any));
    });
    await upload(pngFile());
    expect(toast.push).toHaveBeenLastCalledWith(bad);
  });

  test('a picture that does not load is refused too', async () => {
    env.img.fail = () => true;
    await setup();
    await upload(pngFile());
    expect(toast.push).toHaveBeenCalledWith(expect.objectContaining({ tone: 'bad' }));
  });

  test('closing while the logo is saved does not break', async () => {
    let done!: (v: Any) => void;
    labels.saveLabelStudio.mockImplementation(() => new Promise((r) => (done = r)));
    const { unmount } = await setup();
    await upload(pngFile());
    unmount();
    await act(async () => done({ ok: true }));
    expect(labels.saveLabelStudio).toHaveBeenCalledTimes(1);
  });
});

describe('BottleLabelStudio: keyboard', () => {
  const key = (k: string, o: object = {}, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key: k, ...o }));

  test('undo, redo, duplicate, delete and nudge', async () => {
    own();
    const { user } = await setup();
    await key('z', { ctrlKey: true });
    await key('y', { metaKey: true });
    expect(undoBtn()).toBeDisabled();
    await key('Delete');
    expect(listItem('Hello')).toBeInTheDocument();

    await user.click(listItem('Hello'));
    await key('ArrowRight');
    await key('ArrowDown', { shiftKey: true });
    expect(part('note').querySelector('text')).toHaveAttribute('x', '3.5');
    expect(part('note').querySelector('text')).toHaveAttribute('y', '17');
    await key('ArrowLeft');
    await key('ArrowUp');
    await key('a');
    await key('z', { ctrlKey: true });
    expect(part('note').querySelector('text')).toHaveAttribute('y', '15');
    await key('z', { ctrlKey: true, shiftKey: true });
    expect(part('note').querySelector('text')).toHaveAttribute('y', '16.5');
    await key('z', { ctrlKey: true });
    await key('y', { ctrlKey: true });
    expect(part('note').querySelector('text')).toHaveAttribute('y', '16.5');

    await key('d', { ctrlKey: true });
    expect(canvas().querySelectorAll('[data-el^="text"]')).toHaveLength(1);
    /* After undo the copy is gone, so duplicating it again does nothing. */
    await key('z', { ctrlKey: true });
    await key('d', { ctrlKey: true });
    expect(canvas().querySelectorAll('[data-el^="text"]')).toHaveLength(0);

    await user.click(listItem('Hello'));
    await key('Backspace');
    expect(within(list()).queryByRole('button', { name: /^Hello$/ })).toBeNull();
    await user.click(listItem('Name'));
    await key('Delete');
    expect(screen.getByRole('button', { name: 'Show Name' })).toBeInTheDocument();
  });

  test('Escape leaves a field, then the part, then the editor', async () => {
    const onClose = vi.fn();
    own();
    const { user, unmount } = await setup({ onClose });
    await user.click(listItem('Hello'));
    const ta = screen.getByRole('textbox', { name: 'Text' });
    ta.focus();
    await key('z', { ctrlKey: true }, ta);
    await key('Escape', {}, ta);
    expect(document.activeElement).not.toBe(ta);
    await key('Escape');
    expect(screen.getByText('On the label')).toBeInTheDocument();
    await key('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
    const sel = screen.getByRole('combobox', { name: 'Size' });
    await key('Delete', {}, sel);
    const div = document.createElement('div');
    Object.defineProperty(div, 'isContentEditable', { value: true });
    document.body.appendChild(div);
    await key('z', { ctrlKey: true }, div);
    div.remove();
    unmount();
    await setup();
    await key('Escape');
  });
});

describe('BottleLabelStudio: dragging on the label', () => {
  const down = (el: Element, x: number, y: number, o: object = {}) => act(() => void fireEvent.pointerDown(el, { button: 0, pointerId: 1, clientX: x, clientY: y, ...o }));
  const move = (x: number, y: number, o: object = {}) => act(() => void fireEvent.pointerMove(canvas(), { pointerId: 1, clientX: x, clientY: y, ...o }));
  const up = () => act(() => void fireEvent.pointerUp(canvas(), { pointerId: 1 }));
  const handle = () => canvas().querySelector('rect[pointer-events="all"]')!;
  const guideLines = () => canvas().querySelectorAll('line[stroke="#d1338a"]');

  test('moves a part with snapping, or freely with Alt', async () => {
    own();
    env.boxes = { note: { x: 3, y: 12, width: 10, height: 4 }, name: { x: 3, y: 6, width: 12, height: 4 } };
    await setup();
    await move(9, 9);
    await down(part('note'), 5, 16);
    expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Hello');
    expect(proto.setPointerCapture).toHaveBeenCalled();
    await move(5.05, 16);
    expect(part('note').querySelector('text')).toHaveAttribute('x', '3');
    await move(5.1, 19.3);
    expect(guideLines().length).toBeGreaterThan(0);
    expect(part('note').querySelector('text')).toHaveAttribute('x', '3');
    await move(9, 18, { altKey: true });
    expect(guideLines()).toHaveLength(0);
    expect(part('note').querySelector('text')).toHaveAttribute('x', '7');
    await up();
    expect(proto.releasePointerCapture).toHaveBeenCalled();
    await act(() => void fireEvent.click(undoBtn()));
    expect(part('note').querySelector('text')).toHaveAttribute('x', '3');
  });

  test('a click without moving only selects; other buttons and unmeasured parts are ignored', async () => {
    own();
    env.captured = false;
    env.throwBox = new Set(['ln']);
    await setup();
    await down(part('note'), 5, 16, { button: 2 });
    expect(screen.getByText('On the label')).toBeInTheDocument();
    await down(part('ln'), 5, 26);
    expect(screen.getByText('On the label')).toBeInTheDocument();
    env.ctm = null;
    await down(part('note'), 5, 16);
    await up();
    expect(undoBtn()).toBeDisabled();
    expect(proto.releasePointerCapture).not.toHaveBeenCalled();
    /* Clicking next to the label clears the selection. */
    await act(() => void fireEvent.pointerDown(canvas().closest('.overflow-auto')!));
    expect(screen.getByText('On the label')).toBeInTheDocument();
  });

  test('resizes text, qr code, logo and line by the corner handle', async () => {
    own();
    env.boxes = { note: { x: 3, y: 12, width: 10, height: 4 }, qr: { x: 30, y: 5, width: 12, height: 12 }, logo: { x: 3, y: 18, width: 8, height: 4 }, ln: { x: 3, y: 25, width: 20, height: 2 } };
    const { user } = await setup();
    const resize = async (dx: number, dy: number) => {
      await down(handle(), 20, 20);
      await move(20 + dx, 20 + dy);
      await up();
    };
    await user.click(listItem('Hello'));
    await resize(5, 0);
    expect(screen.getByRole('textbox', { name: 'Font size' })).toHaveValue('12.8');
    await user.click(screen.getByRole('button', { name: 'Label' }));
    await user.click(listItem('QR code'));
    await resize(1, 2);
    expect(screen.getByRole('textbox', { name: 'QR size' })).toHaveValue('14');
    await user.click(screen.getByRole('button', { name: 'Label' }));
    await user.click(listItem('Logo'));
    await resize(4, 0);
    expect(screen.getByRole('textbox', { name: 'Logo width' })).toHaveValue('12');
    await user.click(screen.getByRole('button', { name: 'Label' }));
    await user.click(listItem('Line'));
    await resize(-30, 0);
    expect(screen.getByRole('textbox', { name: 'Line length' })).toHaveValue('2');
  });

  test('double-click edits a text or picks a logo, and hovering outlines a part', async () => {
    own();
    const fileClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await setup();
    await down(part('note'), 5, 16);
    await up();
    await act(() => void fireEvent.doubleClick(part('note')));
    await wait(5);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Text' }));
    await act(() => void fireEvent.doubleClick(part('logo')));
    expect(fileClick).toHaveBeenCalledTimes(1);
    await act(() => void fireEvent.doubleClick(part('qr')));
    expect(fileClick).toHaveBeenCalledTimes(1);
    /* The selected part has its own outline, so hovering it adds none. */
    await act(() => void fireEvent.pointerEnter(part('note')));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).toBeNull();
    await act(() => void fireEvent.pointerEnter(part('qr')));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).not.toBeNull();
    await act(() => void fireEvent.pointerLeave(part('note')));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).not.toBeNull();
    await act(() => void fireEvent.pointerLeave(part('qr')));
    expect(canvas().querySelector('rect[stroke-opacity="0.5"]')).toBeNull();
  });
});

describe('BottleLabelStudio: view, print and download', () => {
  test('warns about parts outside the label and marks them', async () => {
    own(withEls([D.els[0], { ...D.els[4], size: 0.8 }]));
    env.boxes = { name: { x: -5, y: 2, width: 10, height: 4 } };
    const { user } = await setup();
    expect(screen.getByText('Something falls (partly) outside the label and gets cut off.')).toBeInTheDocument();
    expect(canvas().querySelectorAll('rect[stroke-dasharray]').length).toBe(2);
    await user.click(listItem('Name'));
    expect(canvas().querySelectorAll('rect[stroke-dasharray]').length).toBe(1);
  });

  test('zooms to actual size and follows the workspace size', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Actual size' }));
    expect(canvas()).toHaveStyle({ width: `${50 * (96 / 25.4)}px` });
    await user.click(screen.getByRole('button', { name: 'Fit' }));
    await act(() => env.ro!([{ contentRect: { width: 150, height: 150 } }]));
    expect(canvas()).toHaveStyle({ width: '100px' });
    expect(document.querySelectorAll('svg[aria-hidden="true"] line').length).toBeGreaterThan(0);
  });

  test('prints on an A4 sheet or a label printer', async () => {
    const { user } = await setup({ bottles: 30 });
    expect(screen.getByText('24 per A4 with cut lines, 2 sheets. Print at 100% scale.')).toBeInTheDocument();
    const count = screen.getByRole('textbox', { name: 'Number of labels' });
    await user.clear(count);
    await user.type(count, 'x');
    expect(count).toHaveValue('1');
    expect(screen.getByRole('button', { name: 'One less' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'One more' }));
    expect(count).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: 'One less' }));
    expect(count).toHaveValue('1');
    await user.type(count, '999');
    expect(count).toHaveValue('200');
    expect(document.querySelectorAll('[data-label-print] svg')).toHaveLength(200);
    await user.click(screen.getByRole('button', { name: 'Label printer' }));
    expect(screen.getByText('One per 50 × 30 mm page. Choose that paper size for your label printer.')).toBeInTheDocument();
    expect(document.querySelector('[data-label-print] style')!.textContent).toBe('@page { size: 50mm 30mm; margin: 0; }');

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: /Print 200/ }));
      expect(document.body.dataset.printingLabel).toBe('1');
      act(() => vi.advanceTimersByTime(30));
      expect(window.print).toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1500));
      expect(document.body.dataset.printingLabel).toBeUndefined();
      fireEvent.click(screen.getByRole('button', { name: /Print 200/ }));
      window.dispatchEvent(new Event('afterprint'));
      expect(document.body.dataset.printingLabel).toBeUndefined();
      act(() => vi.runAllTimers());
    } finally {
      vi.useRealTimers();
    }
  });

  test('downloads an SVG and a PNG', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'SVG' }));
    expect(clicks).toEqual(['etiket-B-001-50x30mm.svg']);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await flush();
    expect(clicks).toEqual(['etiket-B-001-50x30mm.svg', 'etiket-B-001-50x30mm.png']);
    env.ctx = false;
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await flush();
    expect(clicks).toHaveLength(2);
    env.img.fail = (src) => src.startsWith('blob:');
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await flush();
    expect(toast.push).toHaveBeenCalledWith({ message: 'The PNG could not be made. Try the SVG.', tone: 'bad' });
    expect(screen.getByRole('button', { name: 'PNG' })).toHaveAttribute('aria-busy', 'false');
  });

  test('in a dialog it has a heading and a close button', async () => {
    const onClose = vi.fn();
    const { user } = await setup({ embedded: true, onClose });
    expect(screen.getByRole('heading', { level: 2, name: 'Label for Rose' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back to batch' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('BottleLabelStudio: in Dutch', () => {
  test('every panel, warning and message speaks Dutch', async () => {
    own(withEls([...D.els.map((e) => (e.id === 'qr' ? { ...e, size: 6 } : e.id === 'note' ? { ...e, size: 0.8 } : e)), { id: 'out', kind: 'text', x: 1, y: 1, text: 'Buiten', size: 3 }]));
    env.boxes = { out: { x: -5, y: 1, width: 4, height: 3 } };
    localStorage.setItem('scentlab:label-logo', 'data:image/png;base64,LOGO');
    const onClose = vi.fn();
    const { user } = await setup({ locale: 'nl', bottleMl: 7.5, bottles: 1, onClose });
    expect(screen.getByRole('heading', { name: 'Etiket voor Rose' })).toBeInTheDocument();
    for (const t of ['De QR-code is kleiner dan 1 cm en scant dan slecht.', 'Er staat tekst kleiner dan 3 pt; die is moeilijk leesbaar.', 'Iets valt (deels) buiten het etiket en wordt afgesneden.', 'Klik een onderdeel aan om het te wijzigen, of sleep het naar een andere plek.'])
      expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.getByText(/Voor 7,5 ml past flesje 10 ml\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gebruiken' }));
    expect(screen.getByText('Past bij dit flesje van 7,5 ml.')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Maat' }), 'custom');
    const breedte = screen.getByRole('textbox', { name: 'Breedte in mm' });
    await user.clear(breedte);
    await user.type(breedte, '41{Enter}');
    expect(screen.getByText(/Tussen 10 en 150 mm\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Breedte en hoogte omwisselen' }));
    expect(screen.getByRole('textbox', { name: 'Hoogte in mm' })).toHaveValue('41');
    for (const n of ['Papier', 'Kraft', 'Atelier']) expect(screen.getByRole('radio', { name: n })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Dunne kaderlijn' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Naam verbergen' }));
    expect(screen.getByRole('button', { name: 'Naam tonen' })).toBeInTheDocument();
    expect(screen.getByText(/^\d+ per A4 met kniplijnen\. Druk af op schaal 100%\.$/)).toBeInTheDocument();

    /* Text */
    await user.click(listItem('Hello'));
    expect(screen.getByText('Velden tussen accolades vullen we per batch in.')).toBeInTheDocument();
    expect(screen.getByText('Kleiner dan 3 pt is op papier moeilijk te lezen.')).toBeInTheDocument();
    const ta = screen.getByRole('textbox', { name: 'Tekst' }) as HTMLTextAreaElement;
    ta.blur();
    fireEvent.click(screen.getByRole('button', { name: '+ naam' }));
    expect(ta).toHaveValue('Hello{naam}');
    for (const n of ['Normaal', 'Half vet', 'Vet', 'Links', 'Midden', 'Rechts', 'Inkt', 'Grijs', 'Dupliceren', 'Verwijderen']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument();
    for (const n of ['Lettertype', 'Uitlijning', 'Kleur', 'Lettergrootte']) expect(screen.getAllByRole('group', { name: n }).length).toBeGreaterThan(0);
    expect(screen.getByRole('slider', { name: 'Letterafstand' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Hoofdletters' })).toBeInTheDocument();
    expect((screen.getByRole('textbox', { name: 'Afstand van links in mm' }) as HTMLInputElement).value).toMatch(/^[\d,]+$/);
    expect((screen.getByRole('textbox', { name: 'Afstand van boven in mm' }) as HTMLInputElement).value).toMatch(/^\d+,\d$/);
    expect(screen.getByText('Of sleep op het etiket. Pijltjestoetsen schuiven 0,5 mm, met Shift 2 mm.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Etiket' }));

    /* QR code, logo and line */
    await user.click(listItem('QR-code'));
    expect(screen.getByText('Onder 1 cm scant een telefoon de code slecht.')).toBeInTheDocument();
    const qr = screen.getByRole('textbox', { name: 'QR-grootte' });
    await user.clear(qr);
    await user.type(qr, '12{Enter}');
    expect(screen.getByText('Leidt naar de pagina met geurnoten en ingrediënten.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verbergen' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Etiket' }));
    await user.click(listItem('Logo'));
    expect(screen.getByRole('button', { name: 'Ander logo kiezen' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Logobreedte' })).toBeInTheDocument();
    expect(screen.getByText('De hoogte schaalt mee. Je logo wordt in deze browser onthouden.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Etiket' }));
    await user.click(listItem('Lijn'));
    expect(screen.getByRole('textbox', { name: 'Lijnlengte' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Etiket' }));

    /* Adding */
    await user.click(screen.getByRole('button', { name: 'Tekst' }));
    expect(screen.getByRole('textbox', { name: 'Tekst' })).toHaveValue('Nieuwe tekst');
    await user.click(screen.getByRole('button', { name: 'Etiket' }));
    await user.click(addLogoBtn());
    await flush();
    expect((screen.getByRole('textbox', { name: 'Logobreedte' }) as HTMLInputElement).value).toMatch(/^\d+(\.\d)?$/);
    await user.click(screen.getByRole('button', { name: 'Etiket' }));

    /* Saving the default */
    await user.click(screen.getByRole('button', { name: 'Als standaard bewaren' }));
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'Bewaard als standaard voor nieuwe etiketten.', tone: 'ok' });
    labels.saveLabelStudio.mockRejectedValue(new Error('x'));
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await user.click(screen.getByRole('button', { name: 'Als standaard bewaren' }));
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'Bewaren lukte niet. Controleer je verbinding en probeer opnieuw.', tone: 'bad' });

    /* Logo file messages */
    await upload(pngFile());
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'Het logo is te groot om te onthouden; het blijft tot je dit venster sluit.', tone: 'warn' });
    set.mockRestore();
    env.img.fail = () => true;
    await upload(pngFile());
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'Dit bestand kon niet als logo gelezen worden. Kies een PNG, JPG of SVG tot 8 MB.', tone: 'bad' });
    await user.click(screen.getByRole('button', { name: 'PNG' }));
    await flush();
    expect(toast.push).toHaveBeenLastCalledWith({ message: 'De PNG kon niet gemaakt worden. Probeer de SVG.', tone: 'bad' });

    /* Header and printing */
    for (const n of ['Ongedaan maken', 'Opnieuw', 'Passend', 'Ware grootte', 'Sluiten', 'A4-vel', 'Labelprinter', 'Eén minder', 'Eén meer', 'Afdrukken', 'Opnieuw schikken'])
      expect(screen.getByRole('button', { name: n })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Aantal etiketten' })).toBeInTheDocument();
    expect(screen.getByLabelText('Logo uploaden')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eén meer' }));
    expect(screen.getByRole('button', { name: '2 afdrukken' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Labelprinter' }));
    expect(screen.getByText(/^Eén per pagina van .* mm\. Kies die papiermaat bij je labelprinter\.$/)).toBeInTheDocument();
  });

  test('a page of its own with many copies counts the sheets', async () => {
    own();
    const { user } = await setup({ locale: 'nl', bottles: 30, embedded: true });
    await user.click(listItem('Logo'));
    expect(screen.getByText('Nog geen logo gekozen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Logo kiezen' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Etiket voor Rose' })).toBeInTheDocument();
    expect(screen.getByText('24 per A4 met kniplijnen, 2 vellen. Druk af op schaal 100%.')).toBeInTheDocument();
  });
});
