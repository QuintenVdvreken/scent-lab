// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Any = Record<string, unknown>;
const acts = vi.hoisted(() => ({
  loadStarterMaterials: vi.fn(async (): Promise<Any> => ({ ok: true, n: 40, s: 2 })),
  loadIfraTable: vi.fn(async (_o: boolean): Promise<Any> => ({ standards: 300, matched: 12, unsure: 0, groups: 0 })),
  applyIfraStandards: vi.fn(async (_t: string, _o: boolean): Promise<Any> => ({ n: 5, matched: 3 })),
}));
vi.mock('@/app/actions/formulas', () => acts);

import StarterLoad from '@/components/materials/StarterLoad';
import IfraPanel from '@/components/materials/IfraPanel';
import TagInput from '@/components/materials/TagInput';
import { MAX_TAGS } from '@/lib/materials/tags';

const L = dict.en as Record<string, string>;
beforeEach(() => nav.reset());

describe('StarterLoad', () => {
  test('adds the library and says how many, also when some were there already', async () => {
    const user = userEvent.setup();
    render(<StarterLoad L={L} nl={false} count={120} />);
    const add = screen.getByRole('button', { name: 'Add 120 materials' });
    await user.click(add);
    expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.starterDone.replace('{n}', '40').replace('{s}', '2'), tone: 'ok' });
    expect(nav.router.refresh).toHaveBeenCalled();
    acts.loadStarterMaterials.mockResolvedValueOnce({ ok: true, n: 53, s: 0 });
    await user.click(add);
    expect(toast.pushToast).toHaveBeenLastCalledWith({ message: '53 materials added.', tone: 'ok' });
  });

  test('says so when it fails (error and thrown), in Dutch', async () => {
    const user = userEvent.setup();
    acts.loadStarterMaterials.mockClear();
    acts.loadStarterMaterials.mockResolvedValueOnce({ ok: false, n: 0, s: 0 }).mockRejectedValueOnce(new Error('x'));
    render(<StarterLoad L={dict.nl as Record<string, string>} nl count={5} variant="secondary" />);
    await user.click(screen.getByRole('button', { name: '5 grondstoffen toevoegen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(dict.nl.starterFail);
    await user.click(screen.getByRole('button', { name: '5 grondstoffen toevoegen' }));
    await waitFor(() => expect(acts.loadStarterMaterials).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('IfraPanel', () => {
  test('load the built-in table with extras, overwrite, failure', async () => {
    const user = userEvent.setup();
    render(<IfraPanel L={L} n={3} total={10} />);
    expect(screen.getByText(L.libIfraCount.replace('{n}', '3').replace('{total}', '10'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.ifraAutoBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.ifraAutoDone.replace('{n}', '300').replace('{m}', '12'), tone: 'ok' }));
    await user.click(screen.getByLabelText(L.ifraRefOverwrite));
    acts.loadIfraTable.mockResolvedValueOnce({ standards: 1, matched: 1, unsure: 2, groups: 3 });
    await user.click(screen.getByRole('button', { name: L.ifraAutoBtn }));
    await waitFor(() => expect(acts.loadIfraTable).toHaveBeenLastCalledWith(true));
    const last = toast.pushToast.mock.calls.at(-1)![0] as { message: string };
    expect(last.message).toContain(L.ifraAutoUnknown.replace('{n}', '2'));
    expect(last.message).toContain(L.ifraAutoGroups.replace('{n}', '3'));
    acts.loadIfraTable.mockResolvedValueOnce({ error: 'x' });
    await user.click(screen.getByRole('button', { name: L.ifraAutoBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.ifraAutoFail, tone: 'bad' }));
  });

  test('own CSV: paste, file, apply, failure; nothing loaded yet', async () => {
    const user = userEvent.setup();
    render(<IfraPanel L={L} n={0} total={0} />);
    expect(screen.getByText(L.libNotLoaded)).toBeInTheDocument();
    const apply = screen.getByRole('button', { name: L.ifraRefApply });
    expect(apply).toBeDisabled();
    const file = screen.getByLabelText(L.ifraRefFile, { selector: 'input' }) as HTMLInputElement;
    const click = vi.spyOn(file, 'click');
    await user.click(screen.getByRole('button', { name: L.ifraRefFile }));
    expect(click).toHaveBeenCalled();
    await user.type(screen.getByLabelText(L.ifraRefPaste), 'x');
    expect(apply).toBeEnabled();
    fireEvent.change(file, { target: { files: [] } });
    await user.upload(file, new File(['cas;cat4\n1-1-1;2'], 'ifra.csv', { type: 'text/csv' }));
    await waitFor(() => expect((screen.getByLabelText(L.ifraRefPaste) as HTMLTextAreaElement).value).toContain('cat4'));
    acts.applyIfraStandards.mockResolvedValueOnce({ error: 'bad' });
    await user.click(apply);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.ifraRefBad, tone: 'bad' }));
    await user.click(apply);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.ifraRefDone.replace('{n}', '5').replace('{m}', '3'), tone: 'ok' }));
    expect((screen.getByLabelText(L.ifraRefPaste) as HTMLTextAreaElement).value).toBe('');
    expect(nav.router.refresh).toHaveBeenCalled();
  });
});

function Tags({ initial = [] as string[], nl = false, suggestions = ['Summer', 'favourite', 'reorder'] }) {
  const [value, setValue] = useState(initial);
  return <TagInput id="t" value={value} onChange={setValue} suggestions={suggestions} nl={nl} />;
}

describe('TagInput', () => {
  test('add by Enter, comma, blur and suggestion; remove by button and Backspace', async () => {
    const user = userEvent.setup();
    const { container } = render(<Tags />);
    const input = screen.getByPlaceholderText(/favourite, summer/);
    await user.type(input, 'citrus{Enter}');
    await user.type(input, '{Enter}');
    await user.type(input, 'wood,');
    await user.type(input, 'citrus,');
    await user.type(input, 'sum');
    expect(screen.getByRole('button', { name: 'Summer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'reorder' })).toBeNull();
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'Summer' }));
    expect(screen.queryByRole('button', { name: 'Summer' })).toBeNull();
    await user.type(input, 'late');
    fireEvent.blur(input);
    fireEvent.blur(input);
    expect((container.querySelector('input[type=hidden]') as HTMLInputElement).value).toBe('citrus,wood,Summer,late');
    await user.click(screen.getByRole('button', { name: 'Remove tag wood' }));
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect((container.querySelector('input[type=hidden]') as HTMLInputElement).value).toBe('citrus,Summer');
    await user.type(input, 'x{Backspace}{Backspace}');
    expect((container.querySelector('input[type=hidden]') as HTMLInputElement).value).toBe('citrus');
  });

  test('full list disables typing and hides suggestions; Dutch; empty backspace', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`);
    const { unmount } = render(<Tags initial={many} nl />);
    expect(screen.getByRole('textbox')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Summer' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tag t0 verwijderen' })).toBeInTheDocument();
    unmount();
    render(<Tags nl suggestions={[]} />);
    const input = screen.getByPlaceholderText(/favoriet, zomer/);
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('default name and suggestions', () => {
    const { container } = render(<TagInput id="x" value={['a']} onChange={() => {}} nl={false} />);
    expect(container.querySelector('input[name=tags]')).not.toBeNull();
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', '');
  });
});
