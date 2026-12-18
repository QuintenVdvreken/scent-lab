// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveBatchNotes: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => acts);
const ui = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: ui.pushToast }));

import QuickNote from '@/components/batches/QuickNote';
import BatchNotesCard from '@/components/batches/BatchNotesCard';
import { NOTES_MAX, notesStore, resetNotesStores, stampNote } from '@/components/batches/notesStore';
import { dict } from '@/lib/i18n/dict';
import { fakeClock } from '@/test/fakeClock';

const L = dict.en;
const STAMP = /^\[[^\]]+\] /;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  resetNotesStores();
  acts.saveBatchNotes.mockClear();
  ui.pushToast.mockClear();
});

describe('QuickNote', () => {
  test('a quick note while the Notes tab has unsaved typing: one save keeps both', async () => {
    /* The tab's autosave waits 600 ms; on a busy machine typing can take longer than that. On a fake clock only
       this test decides when that pause is over. */
    const user = fakeClock();
    const onClose = vi.fn();
    render(
      <>
        <BatchNotesCard batchId="b1" initialNotes="Day 1" locked={false} L={L} />
        <QuickNote batchId="b1" notes="Day 1" open onClose={onClose} locale="en" L={L} />
      </>,
    );
    /* Het paneel maakt de rest van de pagina inert: het notitieveld via zijn id. */
    const tab = document.getElementById('bn-standalone') as HTMLTextAreaElement;
    fireEvent.change(tab, { target: { value: 'Day 1, bright' } });
    await user.type(screen.getByRole('textbox', { name: L.hNote }), 'sharper today');
    expect(acts.saveBatchNotes).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: L.hNoteAdd }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(1);
    const saved = acts.saveBatchNotes.mock.calls[0][1] as string;
    expect(saved.startsWith('Day 1, bright\n[')).toBe(true);
    expect(saved).toMatch(/\] sharper today$/);
    expect(ui.pushToast).toHaveBeenCalledWith({ message: L.hNoteAdded, tone: 'ok' });
    expect(onClose).toHaveBeenCalled();
    expect(tab).toHaveValue(saved);
    /* De wachtende bewaring van het tabblad is al meegenomen: geen tweede. */
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(1);
  });

  test('an append that would pass the cap is refused with a message and nothing is saved', async () => {
    const user = userEvent.setup();
    render(<QuickNote batchId="b1" notes={'a'.repeat(NOTES_MAX - 5)} open onClose={() => {}} locale="nl" L={dict.nl} />);
    await user.type(screen.getByRole('textbox', { name: dict.nl.hNote }), 'too long');
    await user.click(screen.getByRole('button', { name: dict.nl.hNoteAdd }));
    expect(await screen.findByRole('alert')).toHaveTextContent('De notities zitten vol (2000 tekens).');
    expect(acts.saveBatchNotes).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: dict.nl.hNote })).toHaveAttribute('aria-invalid', 'true');
    await user.type(screen.getByRole('textbox', { name: dict.nl.hNote }), '!');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('an empty note focuses the field; a failed save says so; cancel clears and closes', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    acts.saveBatchNotes.mockResolvedValueOnce({ ok: false });
    render(<QuickNote batchId="b1" notes="" open onClose={onClose} locale="en" L={L} />);
    const field = screen.getByRole('textbox', { name: L.hNote });
    await user.click(screen.getByRole('button', { name: L.hNoteAdd }));
    expect(field).toHaveFocus();
    expect(acts.saveBatchNotes).not.toHaveBeenCalled();
    await user.type(field, 'x');
    await user.click(screen.getByRole('button', { name: L.hNoteAdd }));
    expect(await screen.findByRole('alert')).toHaveTextContent(L.errSave);
    expect(acts.saveBatchNotes.mock.calls[0][1]).toMatch(STAMP);
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: L.cancel }));
    expect(onClose).toHaveBeenCalled();
    expect(field).toHaveValue('');
  });
});

describe('notesStore', () => {
  test('stamps carry the date and time; the first note has no leading newline', async () => {
    const at = new Date('2026-12-17T13:32:00Z');
    expect(stampNote('  hi ', at, 'en')).toMatch(/^\[17 Dec, \d\d:32\] hi$/);
    expect(stampNote('hoi', at, 'nl')).toMatch(/^\[17 dec\.?,? \d\d:32\] hoi$/);
    notesStore('x').seed('');
    expect(await notesStore('x').append('[a] b')).toBe('ok');
    expect(acts.saveBatchNotes).toHaveBeenCalledWith('x', '[a] b');
  });

  test('a new server value does not overwrite unsaved typing; the same value seeds once', () => {
    const s = notesStore('y');
    s.seed('one');
    expect(s.get().text).toBe('one');
    s.edit('one!');
    s.seed('two');
    expect(s.get().text).toBe('one!');
    s.seed('two');
    expect(s.get().text).toBe('one!');
  });
});
