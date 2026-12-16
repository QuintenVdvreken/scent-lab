// @vitest-environment jsdom
import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';

const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({
  savePerfume: vi.fn(async (_s: unknown, _fd: FormData): Promise<Record<string, unknown>> => ({})),
  deletePerfume: vi.fn(async (_id: string) => ({ ok: true })),
  restorePerfume: vi.fn(async (_r: unknown) => ({ ok: true })),
}));
vi.mock('@/app/actions/perfumes', () => acts);

import CollectionList from '@/components/perfumes/CollectionList';
import PerfumeForm from '@/components/perfumes/PerfumeForm';
import type { PerfumeRow } from '@/lib/types';

const L = dict.en as Record<string, string>;
const row = (over: Partial<PerfumeRow> = {}): PerfumeRow => ({
  id: 'p1', name: 'Rose Noir', house: 'Maison', color: '#E0A030', is_tester: false, profile: [1, 2, 3, 4, 5, 0], projection: 4, longevity: 2,
  pyramid: { top: ['bergamot'], heart: ['rose'], base: ['musk', 'amber'] }, pyramid_src: 'user', note_check: true, ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe('CollectionList', () => {
  const rows = [row(), row({ id: 'p2', name: 'Vetiver', house: 'Other', is_tester: true, pyramid: null, note_check: false }), row({ id: 'p3', name: 'Plain', pyramid: { top: [], heart: [], base: [] }, note_check: false })];
  test('tabs, search, delete with undo, failed delete', async () => {
    const user = userEvent.setup();
    render(<CollectionList rows={rows} L={L} />);
    expect(screen.getByText('bergamot, rose, musk')).toBeInTheDocument();
    expect(screen.getByText(L.checkName)).toBeInTheDocument();
    await user.type(screen.getByLabelText(L.searchPerfume), 'maison');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await user.clear(screen.getByLabelText(L.searchPerfume));
    await user.type(screen.getByLabelText(L.searchPerfume), 'zzz');
    expect(screen.getByText(L.noResults)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: L.addPerfume })).toBeNull();
    await user.clear(screen.getByLabelText(L.searchPerfume));
    await user.click(screen.getByRole('button', { name: L.tabTesters }));
    expect(screen.getByText('Vetiver')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.tabCollection }));

    await user.click(screen.getByRole('button', { name: `${L.del} Rose Noir` }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalled());
    expect(screen.queryByText('Rose Noir')).toBeNull();
    const payload = toast.pushToast.mock.calls[0][0] as { message: string; action: { run: () => Promise<void> } };
    expect(payload.message).toBe(L.deleted.replace('{name}', 'Rose Noir'));
    await act(async () => payload.action.run());
    expect(acts.restorePerfume).toHaveBeenCalled();
    expect(screen.getByText('Rose Noir')).toBeInTheDocument();

    acts.deletePerfume.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: `${L.del} Plain` }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.errSave, tone: 'ok' }));
    expect(screen.getByText('Plain')).toBeInTheDocument();
  });

  test('empty shelf', () => {
    render(<CollectionList rows={[]} L={L} />);
    expect(screen.getByText(L.emptyShelf)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: L.addPerfume })).toHaveAttribute('href', '/app/collection/edit/new');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

const axes = ['fresh', 'fruity', 'sweet', 'woody', 'spicy', 'musky'];

describe('PerfumeForm', () => {
  test('client validation and fixing errors', async () => {
    const user = userEvent.setup();
    render(<PerfumeForm L={L} axes={axes} initial={null} defaultColor="#3F8FB8" onCancel={() => {}} />);
    expect(screen.getByRole('radio', { name: '#3F8FB8' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: L.savePerfume }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(L.errName);
    expect(alert).toHaveTextContent(L.errHouse);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    await user.type(screen.getByLabelText(L.fName), 'New');
    await user.type(screen.getByLabelText(L.fHouse), 'Me');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(screen.getByLabelText(L.fName), { target: { value: '' } });
    expect(screen.getByRole('alert')).toHaveTextContent(L.errName);
    fireEvent.blur(screen.getByLabelText(L.fName), { target: { value: 'New' } });
    fireEvent.blur(screen.getByLabelText(L.fHouse), { target: { value: ' ' } });
    expect(screen.getByRole('alert')).toHaveTextContent(L.errHouse);
    fireEvent.blur(screen.getByLabelText(L.fHouse), { target: { value: 'Me' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a valid form saves and reports back to the panel', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    acts.savePerfume.mockResolvedValueOnce({ saved: { id: 'n1', name: 'New' } });
    render(<PerfumeForm L={L} axes={axes} initial={null} defaultColor="#3F8FB8" onCancel={() => {}} onSaved={onSaved} />);
    await user.type(screen.getByLabelText(L.fName), 'New');
    await user.type(screen.getByLabelText(L.fHouse), 'Me');
    await user.click(screen.getByRole('button', { name: L.savePerfume }));
    await waitFor(() => expect(acts.savePerfume).toHaveBeenCalled());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('New'));
    const fd = acts.savePerfume.mock.calls[0][1];
    expect(fd.get('then')).toBe('stay');
    expect(fd.get('name')).toBe('New');
  });

  test('editing all fields marks dirty; cancel asks first; keep editing; discard link', async () => {
    const user = userEvent.setup();
    render(<PerfumeForm L={L} axes={axes} initial={row()} defaultColor="#3F8FB8" />);
    expect(screen.getByRole('link', { name: L.cancel })).toHaveAttribute('href', '/app/collection');
    await user.click(screen.getByLabelText(L.fTester));
    await user.click(screen.getByRole('radio', { name: '#C4513D' }));
    fireEvent.change(screen.getByLabelText('Fresh'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(L.fProjection), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(L.fLongevity), { target: { value: '5' } });
    await user.type(screen.getByLabelText(L.fTop), ', lemon');
    await user.click(screen.getByRole('button', { name: L.cancel }));
    expect(screen.getByRole('alertdialog', { name: L.unsaved })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: L.discard })).toHaveAttribute('href', '/app/collection');
    await user.click(screen.getByRole('button', { name: L.keepEditing }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  test('panel cancel without and with changes; notes without source set it to user', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    acts.savePerfume.mockResolvedValueOnce({ error: 'Database down', errors: { name: 'Taken' } });
    render(<PerfumeForm L={L} axes={axes} initial={row({ pyramid_src: null, pyramid: null })} defaultColor="#3F8FB8" onCancel={onCancel} />);
    await user.click(screen.getByRole('button', { name: L.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText(L.fHeart), 'iris');
    expect((document.querySelector('input[name=pyramid_src]') as HTMLInputElement).value).toBe('user');
    await user.type(screen.getByLabelText(L.fBase), 'oud');
    await user.click(screen.getByRole('button', { name: L.cancel }));
    await user.click(screen.getByRole('button', { name: L.discard }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: L.savePerfume }));
    await waitFor(() => expect(acts.savePerfume).toHaveBeenCalled());
    expect(await screen.findByText('Database down')).toBeInTheDocument();
    expect(screen.getAllByText('Taken').length).toBeGreaterThan(0);
  });

  test('perfume database: search, none, error, pick fills the form', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn(async (url: string) => {
      if (url.includes('?q=none')) return Response.json({});
      if (url.includes('?q=boom')) throw new Error('offline');
      if (url.includes('?q=')) return Response.json({ results: [{ id: 'a b', name: 'Aventus', house: 'Creed' }, { id: 'bad', name: 'Broken', house: 'X' }, { id: 'thin', name: 'Thin', house: 'Y' }, { id: 'bare', name: 'Bare', house: 'Z' }] });
      if (url.includes('/bad?')) return Response.json({});
      if (url.includes('/bare?')) return Response.json({ perfume: { name: 'Bare', house: 'Z' } });
      if (url.includes('/thin?')) return Response.json({ perfume: { name: 'Thin', house: 'Y', projection: 9, longevity: 0, pyramid: { heart: ['iris'] } } });
      return Response.json({ perfume: { name: 'Aventus', house: 'Creed', accords: ['fruity', 'woody'], key_notes: ['pineapple'], projection: 4.4, longevity: 3.6, pyramid: { top: ['pineapple'] } } });
    });
    vi.stubGlobal('fetch', fetch);
    render(<PerfumeForm L={L} axes={axes} initial={null} defaultColor="#3F8FB8" />);
    await user.click(screen.getByRole('button', { name: L.dbBtn }));
    expect(fetch).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(L.dbSearch), 'none{Enter}');
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.dbNone, tone: 'warn' }));
    await user.clear(screen.getByLabelText(L.dbSearch));
    await user.type(screen.getByLabelText(L.dbSearch), 'boom');
    await user.click(screen.getByRole('button', { name: L.dbBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.dbError, tone: 'bad' }));
    await user.clear(screen.getByLabelText(L.dbSearch));
    await user.type(screen.getByLabelText(L.dbSearch), 'aventus{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Broken (X)' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(3));
    await user.click(screen.getByRole('button', { name: 'Bare (Z)' }));
    await waitFor(() => expect((screen.getByLabelText(L.fName) as HTMLInputElement).value).toBe('Bare'));
    await user.type(screen.getByLabelText(L.dbSearch), '{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Thin (Y)' }));
    await waitFor(() => expect((screen.getByLabelText(L.fName) as HTMLInputElement).value).toBe('Thin'));
    expect((screen.getByLabelText(L.fProjection) as HTMLInputElement).value).toBe('3');
    await user.type(screen.getByLabelText(L.dbSearch), '{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Aventus (Creed)' }));
    await waitFor(() => expect((screen.getByLabelText(L.fName) as HTMLInputElement).value).toBe('Aventus'));
    expect(fetch.mock.calls.some(([u]) => String(u).includes('/a%20b?format=detailed'))).toBe(true);
    expect((screen.getByLabelText(L.fHouse) as HTMLInputElement).value).toBe('Creed');
    expect((screen.getByLabelText(L.fProjection) as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText(L.fLongevity) as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText(L.fTop) as HTMLInputElement).value).toBe('pineapple');
    expect((screen.getByLabelText(L.fHeart) as HTMLInputElement).value).toBe('');
    expect((document.querySelector('input[name=pyramid_src]') as HTMLInputElement).value).toBe('db');
    expect(toast.pushToast).toHaveBeenCalledWith({ message: L.dbFilled, tone: 'ok' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
