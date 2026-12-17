import { describe, expect, test } from 'vitest';
import { fillText, toLocalTokens, fromLocalTokens, elName, autoDesign, rescaleDesign, templatize, parseDesign, designIssues, snapDelta, moveEl, labelPad, type LabelDesign } from '@/lib/batches/labelDesign';
import { sizeForBottle, layoutLabel, perA4 } from '@/lib/batches/labelLayout';

const values = { name: 'Dusk', conc: 'EDP', ml: '50 ml', batch: 'B-1', code: 'X', date: '2026-01-01' };

describe('label design', () => {
  test('tokens', () => {
    expect(fillText('{name} · {conc} {weird}', { name: 'A' })).toBe('A ·  {weird}');
    expect(toLocalTokens('{name} {weird}', true)).toBe('{naam} {weird}');
    expect(toLocalTokens('{name}', false)).toBe('{name}');
    expect(fromLocalTokens('{naam} {Volume} {zzz}')).toBe('{name} {ml} {zzz}');
  });
  test.each([true, false])('element names (nl=%s)', (nl) => {
    const t = (text: string) => elName({ id: 'a', kind: 'text', text, x: 0, y: 0, size: 3, weight: 400, font: 'sans', tone: 'ink', align: 'start', caps: false, track: 0 }, nl);
    expect(elName({ id: 'q', kind: 'qr', x: 0, y: 0, size: 10 }, nl)).toBe(nl ? 'QR-code' : 'QR code');
    expect(elName({ id: 'l', kind: 'logo', x: 0, y: 0, w: 1, h: 1 }, nl)).toBe('Logo');
    expect(elName({ id: 'n', kind: 'line', x: 0, y: 0, w: 1 }, nl)).toBe(nl ? 'Lijn' : 'Line');
    expect(t('{name}')).toBe(nl ? 'Naam' : 'Name');
    expect(t('{other}')).toBe('{other}');
    expect(t('x'.repeat(30))).toHaveLength(22);
    expect(t('short')).toBe('short');
    expect(t('  ')).toBe(nl ? 'Lege tekst' : 'Empty text');
  });
  test('auto design without concentration, rescale and templatize', () => {
    const d = autoDesign(50, 30, { ...values, conc: '' }, 'kraft');
    expect(d.theme).toBe('kraft');
    const withLogoLine: LabelDesign = { ...d, els: [...d.els, { id: 'logo', kind: 'logo', x: 1, y: 1, w: 5, h: 5 }, { id: 'line', kind: 'line', x: 1, y: 1, w: 10 }] };
    const big = rescaleDesign(withLogoLine, 100, 60);
    expect(big.els.find((e) => e.id === 'logo')).toMatchObject({ w: 10, h: 10 });
    expect(big.els.find((e) => e.id === 'line')).toMatchObject({ w: 20 });
    const t = templatize({ ...d, els: [{ id: 'a', kind: 'text', text: 'Dusk by me', x: 0, y: 0, size: 3, weight: 400, font: 'sans', tone: 'ink', align: 'start', caps: false, track: 0 }, { id: 'q', kind: 'qr', x: 0, y: 0, size: 10 }] }, values);
    expect((t.els[0] as any).text).toBe('{name} by me');
    expect(templatize(d, { ...values, name: ' ' })).toEqual(d);
    expect(labelPad(100, 100)).toBe(4);
  });
  test('parseDesign', () => {
    expect(parseDesign(null)).toBeNull();
    expect(parseDesign({ v: 2, els: [] })).toBeNull();
    const d = parseDesign({ v: 1, w: 'x', theme: 'dark', frame: false, els: [
      null, { id: '' }, { id: 'a', kind: 'text', text: 'x', hidden: true, weight: 700, font: 'mono', tone: 'muted', align: 'end', caps: true },
      { id: 'a', kind: 'qr' }, { id: 'b', kind: 'logo' }, { id: 'c', kind: 'line' }, { id: 'd', kind: 'text', text: 5 }, { id: 'e', kind: 'qr', size: 20 },
      { id: 'f', kind: 'text', text: 'y', align: 'middle' },
    ] })!;
    expect(d).toMatchObject({ w: 50, h: 30, theme: 'dark', frame: false });
    expect(d.els.map((e) => e.id)).toEqual(['a', 'b', 'c', 'e', 'f']);
    expect(d.els[0]).toMatchObject({ hidden: true, weight: 700, font: 'mono', tone: 'muted', align: 'end', caps: true });
    expect(parseDesign({ v: 1, els: [], theme: 'kraft' })!.theme).toBe('kraft');
  });
  test('design issues', () => {
    const d: LabelDesign = { v: 1, w: 50, h: 30, theme: 'paper', frame: true, els: [
      { id: 'q', kind: 'qr', x: 0, y: 0, size: 5 },
      { id: 't', kind: 'text', text: 'x', x: 0, y: 0, size: 0.8, weight: 400, font: 'sans', tone: 'ink', align: 'start', caps: false, track: 0 },
      { id: 'h', kind: 'qr', x: 0, y: 0, size: 5, hidden: true },
      { id: 'a', kind: 'line', x: 0, y: 0, w: 5 }, { id: 'b', kind: 'line', x: 0, y: 0, w: 5 }, { id: 'c', kind: 'line', x: 0, y: 0, w: 5 }, { id: 'n', kind: 'line', x: 0, y: 0, w: 5 },
    ] };
    const issues = designIssues(d, { a: { x: -1, y: 0, w: 1, h: 1 }, b: { x: 0, y: -1, w: 1, h: 1 }, c: { x: 49, y: 0, w: 5, h: 1 }, n: { x: 0, y: 29, w: 1, h: 5 }, q: { x: 1, y: 1, w: 5, h: 5 } });
    expect(issues.map((i) => i.kind)).toEqual(['qr-small', 'text-small', 'outside']);
    expect(issues[2].ids).toEqual(['a', 'b', 'c', 'n']);
  });
  test('snapping and moving', () => {
    const r = snapDelta({ x: 10, y: 10, w: 4, h: 4 }, 0.2, 0.2, [{ x: 10.5, y: 30, w: 2, h: 2 }, { x: 10.4, y: 40, w: 2, h: 2 }], 50, 50, 2, 1);
    expect(r.guideX).toBe(10.4);
    expect(r.guideY).toBeNull();
    expect(moveEl({ id: 'l', kind: 'line', x: 1, y: 1, w: 1 }, 0.333, 0.666)).toMatchObject({ x: 1.33, y: 1.67 });
  });
});

describe('label layout', () => {
  test('bottle sizes', () => {
    expect([5, 10, 30, 50, 100].map((ml) => sizeForBottle(ml).id)).toEqual(['vial', 'ml10', 'ml30', 'ml50', 'ml100']);
  });
  test.each([[60, 30], [30, 60]])('content subsets fit (%sx%s)', (w, h) => {
    for (const c of [
      { name: '', qr: false },
      { name: 'Dusk', conc: 'EDP', ml: '50 ml', batch: 'B-1', qr: true },
      { name: 'Dusk', ml: '50 ml', qr: true },
      { name: 'Dusk', batch: 'B-1', qr: false },
      { name: 'A very long perfume name that will not fit', conc: 'EAU DE PARFUM', ml: '50 ml', batch: 'B-2026-0001', qr: true },
    ]) {
      const l = layoutLabel(w, h, c);
      expect(l.name.size).toBeGreaterThan(0);
      expect(Boolean(l.qr)).toBe(c.qr);
      expect(Boolean(l.conc)).toBe(Boolean(c.conc));
      expect(Boolean(l.ml)).toBe(Boolean(c.ml));
      expect(Boolean(l.batch)).toBe(Boolean(c.batch));
    }
    expect(layoutLabel(w, h, { name: '', qr: false }).name.text).toBe('—');
  });
  test('tall label with little room for the QR', () => {
    const l = layoutLabel(35, 30, { name: 'Dusk', conc: 'EDP', ml: '5 ml', batch: 'B-1', qr: true });
    expect(l.qr!.size).toBeGreaterThan(0);
  });
  test('per A4', () => {
    expect(perA4(50, 30).total).toBeGreaterThan(10);
    expect(perA4(500, 500)).toEqual({ cols: 1, rows: 1, total: 1 });
  });
});
