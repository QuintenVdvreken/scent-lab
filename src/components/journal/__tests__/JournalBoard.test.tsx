// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const confirm = vi.hoisted(() => ({ confirmAction: vi.fn(async (_o: unknown) => true) }));
vi.mock('@/components/ui/Confirm', async (orig) => ({ ...(await orig<object>()), confirmAction: confirm.confirmAction }));
type R = { ok: boolean; error?: string; formulaId?: string };
const acts = vi.hoisted(() => ({
  saveJournalEntry: vi.fn(async (_fd: FormData): Promise<R> => ({ ok: true })),
  deleteJournalEntry: vi.fn(async (_id: string): Promise<R> => ({ ok: true })),
  journalToIdea: vi.fn(async (_id: string): Promise<R> => ({ ok: true, formulaId: 'f9' })),
}));
vi.mock('@/app/actions/journal', () => acts);
const media = vi.hoisted(() => ({ shrinkPhoto: vi.fn(async (_f: File): Promise<Blob> => new Blob(['x'], { type: 'image/jpeg' })) }));
vi.mock('@/lib/media/shrink', () => media);

import JournalBoard, { NewJournalButton, type JournalEntry } from '@/components/journal/JournalBoard';

const entries: JournalEntry[] = [
  { id: 'e1', title: 'Wet pavement', body: 'After rain', place: 'Ghent', moods: ['fresh', 'earthy'], smelled_on: '2026-06-01', photo_url: 'https://x.test/p.jpg', formula_id: null },
  { id: 'e2', title: 'Old cupboard', body: '', place: null, moods: [], smelled_on: '2026-05-01', photo_url: null, formula_id: 'f1' },
];

let created = 0;
beforeEach(() => {
  nav.reset();
  created = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++created}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { delete (window as { SpeechRecognition?: unknown }).SpeechRecognition; delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition; });

class FakeRec {
  static last: FakeRec;
  lang = ''; continuous = false; interimResults = true;
  start = vi.fn(); stop = vi.fn();
  onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
  constructor() { FakeRec.last = this; }
}

const titleBox = () => screen.getByPlaceholderText(/wet pavement after|natte stoep/);

describe('JournalBoard', () => {
  test('capture a new scent with moods, place, date, photo and dictation', async () => {
    const user = userEvent.setup();
    (window as { SpeechRecognition?: unknown }).SpeechRecognition = FakeRec;
    render(<><NewJournalButton nl={false} /><JournalBoard entries={[]} nl={false} /></>);
    expect(screen.getByText('Your journal is still empty.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Capture a scent' }));
    expect(await screen.findByRole('dialog', { name: 'What did you smell?' })).toBeInTheDocument();
    fireEvent.submit(titleBox().closest('form')!);
    expect(acts.saveJournalEntry).not.toHaveBeenCalled();
    await user.type(titleBox(), ' Rain ');
    expect(FakeRec.last.lang).toBe('en-GB');
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(FakeRec.last.start).toHaveBeenCalled();
    act(() => FakeRec.last.onresult!({ resultIndex: 0, results: [Object.assign([{ transcript: 'smells green' }], { isFinal: true }), Object.assign([{ transcript: 'ignored' }], { isFinal: false })] }));
    act(() => FakeRec.last.onresult!({ resultIndex: 0, results: [Object.assign([{ transcript: ' and wet ' }], { isFinal: true })] }));
    act(() => FakeRec.last.onresult!({ resultIndex: 0, results: [Object.assign([{ transcript: '  ' }], { isFinal: true })] }));
    expect((screen.getByLabelText('What made it special?') as HTMLTextAreaElement).value).toBe('smells green and wet');
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(FakeRec.last.stop).toHaveBeenCalled();
    act(() => FakeRec.last.onend!());
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    act(() => FakeRec.last.onerror!());
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false');

    await user.type(screen.getByPlaceholderText(/market in Ghent/), 'Park');
    fireEvent.change(screen.getByLabelText('When'), { target: { value: '2026-12-01' } });
    await user.click(screen.getByRole('button', { name: 'fresh' }));
    await user.click(screen.getByRole('button', { name: 'green' }));
    await user.click(screen.getByRole('button', { name: 'green' }));
    const own = screen.getByRole('textbox', { name: 'Own mood word, press Enter' });
    await user.type(own, ' Petrichor {Enter}');
    await user.type(own, 'petrichor,');
    await user.type(own, '{Enter}');
    await user.type(own, 'x');
    await user.keyboard('a');
    expect(screen.getByRole('button', { name: 'petrichor' })).toHaveAttribute('aria-pressed', 'true');

    const file = screen.getByLabelText('Add photo', { selector: 'input' }) as HTMLInputElement;
    const click = vi.spyOn(file, 'click');
    await user.click(screen.getByRole('button', { name: 'Add a photo' }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(file, { target: { files: [] } });
    await user.upload(file, new File(['a'], 'a.png', { type: 'image/png' }));
    expect(await screen.findByRole('button', { name: 'Remove photo' })).toBeInTheDocument();
    await user.upload(file, new File(['b'], 'b.png', { type: 'image/png' }));
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1'));

    await user.click(screen.getByRole('button', { name: 'Capture' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Scent captured.', tone: 'ok' }));
    const fd = acts.saveJournalEntry.mock.calls[0][0];
    expect(fd.get('title')).toBe('Rain');
    expect(fd.get('place')).toBe('Park');
    expect(fd.get('smelled_on')).toBe('2026-12-01');
    expect(fd.get('moods')).toBe('fresh,petrichor');
    expect(fd.get('photo')).toBeInstanceOf(File);
    expect(fd.get('id')).toBeNull();
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('photo failures and removing a fresh photo; save errors', async () => {
    const user = userEvent.setup();
    render(<JournalBoard entries={[]} nl={false} />);
    await user.click(screen.getByRole('button', { name: 'Capture your first scent' }));
    await screen.findByRole('dialog');
    const file = screen.getByLabelText('Add photo', { selector: 'input' }) as HTMLInputElement;
    media.shrinkPhoto.mockRejectedValueOnce(new Error('heic'));
    await user.upload(file, new File(['a'], 'a.heic', { type: 'image/heic' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'This photo could not be read. Choose a JPG, PNG or WebP.', tone: 'bad' }));
    await user.upload(file, new File(['a'], 'a.png', { type: 'image/png' }));
    await user.click(await screen.findByRole('button', { name: 'Remove photo' }));
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    await user.type(titleBox(), 'T');
    acts.saveJournalEntry.mockResolvedValueOnce({ ok: false, error: 'photo' });
    await user.click(screen.getByRole('button', { name: 'Capture' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'The photo could not be saved. Try a smaller photo.', tone: 'bad' }));
    acts.saveJournalEntry.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Capture' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Your note could not be saved. Try again.', tone: 'bad' }));
    expect(acts.saveJournalEntry.mock.calls[0][0].get('remove_photo')).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('a photo that finishes after the form closed', async () => {
    const user = userEvent.setup();
    let release: (b: Blob) => void = () => {};
    media.shrinkPhoto.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    render(<JournalBoard entries={[]} nl={false} />);
    await user.click(screen.getByRole('button', { name: 'Capture your first scent' }));
    await screen.findByRole('dialog');
    await user.upload(screen.getByLabelText('Add photo', { selector: 'input' }), new File(['a'], 'a.png', { type: 'image/png' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => release(new Blob(['x'])));
  });

  test('list: search, mood filter, edit an entry with a photo, delete, idea', async () => {
    const user = userEvent.setup();
    render(<JournalBoard entries={entries} nl={false} />);
    expect(screen.getByText('Ghent')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the idea' })).toHaveAttribute('href', '/app/atelier/f1');
    await user.type(screen.getByPlaceholderText('Search by word, place or mood'), 'ghent rain');
    expect(screen.queryByText('Old cupboard')).toBeNull();
    await user.clear(screen.getByPlaceholderText('Search by word, place or mood'));
    await user.type(screen.getByPlaceholderText('Search by word, place or mood'), 'nothing');
    expect(screen.getByText('Nothing found. Try another word.')).toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText('Search by word, place or mood'));
    const filter = screen.getByRole('group', { name: 'Filter by mood' });
    await user.click(filter.querySelector('button')!);
    expect(screen.queryByText('Old cupboard')).toBeNull();
    await user.click(filter.querySelector('button')!);
    expect(screen.getByText('Old cupboard')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Turn into an idea' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f9'));
    acts.journalToIdea.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Turn into an idea' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not turn this into an idea.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Turn into an idea' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));

    await user.click(screen.getByRole('button', { name: 'Edit Wet pavement' }));
    expect(await screen.findByRole('dialog', { name: 'Edit note' })).toBeInTheDocument();
    expect((titleBox() as HTMLInputElement).value).toBe('Wet pavement');
    expect(document.querySelector('img[src="https://x.test/p.jpg"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Note updated.', tone: 'ok' }));
    const fd = acts.saveJournalEntry.mock.calls[0][0];
    expect(fd.get('id')).toBe('e1');
    expect(fd.get('remove_photo')).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Edit Old cupboard' }));
    await screen.findByRole('dialog');
    expect((screen.getByPlaceholderText(/market in Ghent/) as HTMLInputElement).value).toBe('');
    confirm.confirmAction.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Delete Old cupboard', hidden: true }));
    expect(acts.deleteJournalEntry).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete Old cupboard', hidden: true }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Deleted.', tone: 'ok' }));
    acts.deleteJournalEntry.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Delete Wet pavement', hidden: true }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not delete.', tone: 'bad' }));
    acts.deleteJournalEntry.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Delete Wet pavement', hidden: true }));
    await waitFor(() => expect(acts.deleteJournalEntry).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Could not delete.', tone: 'bad' }));
  });

  test('Dutch texts, webkit dictation, no moods to filter', async () => {
    const user = userEvent.setup();
    (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRec;
    const { unmount } = render(<><NewJournalButton nl /><JournalBoard entries={[entries[1]]} nl /></>);
    expect(screen.queryByRole('group', { name: 'Filter op sfeer' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Naar het idee' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Geur vastleggen' }));
    expect(await screen.findByRole('dialog', { name: 'Wat rook je?' })).toBeInTheDocument();
    expect(FakeRec.last.lang).toBe('nl-BE');
    await user.click(screen.getByRole('button', { name: 'Inspreken' }));
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Foto toevoegen' })).toBeInTheDocument();
    await user.type(titleBox(), 'Regen');
    await user.type(screen.getByLabelText('Wat maakte het bijzonder?'), 'nat');
    acts.saveJournalEntry.mockResolvedValueOnce({ ok: false, error: 'photo' }).mockResolvedValueOnce({ ok: false, error: 'save' });
    await user.click(screen.getByRole('button', { name: 'Vastleggen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'De foto kon niet bewaard worden. Probeer een kleinere foto.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Vastleggen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Je notitie kon niet bewaard worden. Probeer opnieuw.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Vastleggen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Geur vastgelegd.', tone: 'ok' }));
    unmount();
    expect(FakeRec.last.stop).toHaveBeenCalled();
  });

  test('Dutch list, edit, delete, idea, photo error, empty state', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<JournalBoard entries={entries} nl />);
    await user.type(screen.getByPlaceholderText('Zoek op woord, plek of sfeer'), 'zzz');
    expect(screen.getByText('Niets gevonden. Probeer een ander woord.')).toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText('Zoek op woord, plek of sfeer'));
    acts.journalToIdea.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Maak er een idee van' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Er kon geen idee van gemaakt worden.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Wet pavement bewerken' }));
    expect(await screen.findByRole('dialog', { name: 'Notitie bewerken' })).toBeInTheDocument();
    media.shrinkPhoto.mockRejectedValueOnce(new Error('x'));
    await user.upload(screen.getByLabelText('Foto toevoegen', { selector: 'input' }), new File(['a'], 'a.png', { type: 'image/png' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Deze foto kon niet gelezen worden. Kies een JPG, PNG of WebP.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Foto weghalen' }));
    await user.click(screen.getByRole('button', { name: 'Wijzigingen bewaren' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Notitie bijgewerkt.', tone: 'ok' }));
    await user.click(screen.getByRole('button', { name: 'Wet pavement verwijderen' }));
    expect(confirm.confirmAction).toHaveBeenCalledWith(expect.objectContaining({ title: '“Wet pavement” verwijderen?' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Verwijderd.', tone: 'ok' }));
    acts.deleteJournalEntry.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Old cupboard verwijderen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Verwijderen lukte niet.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Old cupboard bewerken' }));
    await user.click(await screen.findByRole('button', { name: 'Annuleren' }));
    unmount();
    render(<JournalBoard entries={[]} nl />);
    expect(screen.getByText('Je dagboek is nog leeg.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eerste geur vastleggen' }));
    expect(await screen.findByText('Wanneer')).toBeInTheDocument();
  });
});
