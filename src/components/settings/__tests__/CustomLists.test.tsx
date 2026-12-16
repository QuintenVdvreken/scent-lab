// @vitest-environment jsdom
import { describe, expect, test, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({
  saveBoardQuestions: vi.fn(async (_v: unknown) => ({ ok: true })),
  saveFamilies: vi.fn(async (_v: unknown) => ({ ok: true })),
  renameTag: vi.fn(async (_f: string, _t: string) => ({ ok: true, changed: 2 })),
}));
vi.mock('@/app/actions/prefs', () => acts);

import { BoardQuestionSettings, FamilyTagSettings } from '@/components/settings/CustomLists';
import { MAX_CUSTOM_QUESTIONS } from '@/lib/formulas/ideaBoard';
import { MAX_FAMILIES } from '@/lib/materials/tags';

afterEach(() => vi.useRealTimers());
const tick = async (ms = 700) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('BoardQuestionSettings', () => {
  test('toggle a standard question, add/edit/remove own ones, debounced save', async () => {
    vi.useFakeTimers();
    let frame: FrameRequestCallback = () => {};
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frame = cb; return 0; });
    render(<BoardQuestionSettings nl={false} initial={{ hidden: ['goal'], custom: [{ id: 'c1', label: 'Season', question: 'Which season?' }] }} />);
    fireEvent.click(screen.getByRole('button', { name: /Hidden/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    fireEvent.click(screen.getAllByRole('button', { name: /Shown/ })[1]);
    await tick();
    expect(acts.saveBoardQuestions).toHaveBeenLastCalledWith({ hidden: [expect.any(String)], custom: [{ id: 'c1', label: 'Season', question: 'Which season?' }] });
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    await tick(2000);
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
    act(() => frame(0));
    const questions = screen.getAllByRole('textbox', { name: 'Question' });
    expect(document.activeElement).toBe(questions[1]);
    fireEvent.change(questions[1], { target: { value: ' Why now? ' } });
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Short name' })[1], { target: { value: ' ' } });
    await tick();
    expect(acts.saveBoardQuestions).toHaveBeenLastCalledWith(expect.objectContaining({ custom: [expect.anything(), expect.objectContaining({ question: 'Why now?', label: '' })] }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Season' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.getByRole('button', { name: 'Remove question' })).toBeInTheDocument();
    raf.mockRestore();
  });

  test('save error with retry; Dutch; the maximum', async () => {
    vi.useFakeTimers();
    acts.saveBoardQuestions.mockRejectedValueOnce(new Error('down'));
    const custom = Array.from({ length: MAX_CUSTOM_QUESTIONS }, (_, i) => ({ id: `c${i}`, label: '', question: `Q${i}` }));
    render(<BoardQuestionSettings nl initial={{ hidden: [], custom }} />);
    expect(screen.getByRole('button', { name: 'Vraag toevoegen' })).toBeDisabled();
    expect(screen.getByText(`Maximaal ${MAX_CUSTOM_QUESTIONS} eigen vragen.`)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Zichtbaar/ })[0]);
    await tick();
    expect(screen.getByRole('status')).toHaveTextContent('Niet bewaard');
    acts.saveBoardQuestions.mockResolvedValueOnce({ ok: false });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Opnieuw' })); });
    expect(screen.getByRole('status')).toHaveTextContent('Niet bewaard');
    expect(screen.getByRole('button', { name: /Verborgen/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verwijder Q0' })).toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: 'Korte naam' }).length).toBe(MAX_CUSTOM_QUESTIONS);
    expect(screen.getAllByRole('textbox', { name: 'Vraag' }).length).toBe(MAX_CUSTOM_QUESTIONS);
  });

  test('Dutch remove label falls back to "vraag"; English maximum', () => {
    const { unmount } = render(<BoardQuestionSettings nl initial={{ hidden: [], custom: [{ id: 'x', label: '', question: '' }] }} />);
    expect(screen.getByRole('button', { name: 'Verwijder vraag' })).toBeInTheDocument();
    unmount();
    const custom = Array.from({ length: MAX_CUSTOM_QUESTIONS }, (_, i) => ({ id: `c${i}`, label: `L${i}`, question: `Q${i}` }));
    render(<BoardQuestionSettings nl={false} initial={{ hidden: [], custom }} />);
    expect(screen.getByText(`Up to ${MAX_CUSTOM_QUESTIONS} questions.`)).toBeInTheDocument();
  });
});

describe('FamilyTagSettings', () => {
  const families = [{ key: 'sea', label: 'Sea salt', color: '#123456' }] as never;
  test('families: edit name and colour, clash warnings, add, remove, save', async () => {
    vi.useFakeTimers();
    let frame: FrameRequestCallback = () => {};
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frame = cb; return 0; });
    render(<FamilyTagSettings nl={false} families={families} tags={[]} tagsReady />);
    expect(screen.getByText('No tags yet. Add them when editing a material.')).toBeInTheDocument();
    fireEvent.change(screen.getByText('Colour for Sea salt').nextElementSibling!, { target: { value: '#ff0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add family' }));
    act(() => frame(0));
    const names = screen.getAllByRole('textbox', { name: 'Family name' });
    expect(document.activeElement).toBe(names[1]);
    expect(screen.getByText('Colour for family')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove family' })).toBeInTheDocument();
    fireEvent.change(names[1], { target: { value: 'sea salt' } });
    expect(screen.getAllByText('You already have this one.')).toHaveLength(2);
    expect(names[1]).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(names[1], { target: { value: 'Floral' } });
    expect(screen.getByText(/already a standard family/)).toBeInTheDocument();
    fireEvent.change(names[1], { target: { value: '  ' } });
    await tick();
    expect(acts.saveFamilies).toHaveBeenLastCalledWith([{ label: 'Sea salt', color: '#ff0000' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sea salt' }));
    await tick();
    expect(acts.saveFamilies).toHaveBeenLastCalledWith([]);
    raf.mockRestore();
  });

  test('Dutch families, the maximum, tags not ready', () => {
    const many = Array.from({ length: MAX_FAMILIES }, (_, i) => ({ key: `k${i}`, label: i ? `Fam ${i}` : '', color: '#000000' }));
    render(<FamilyTagSettings nl families={many as never} tags={[{ tag: 'x', count: 1 }]} tagsReady={false} />);
    expect(screen.getByRole('button', { name: 'Familie toevoegen' })).toBeDisabled();
    expect(screen.getByText('Kleur voor familie')).toBeInTheDocument();
    expect(screen.getByText('Kleur voor Fam 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verwijder familie' })).toBeInTheDocument();
    expect(screen.getByText('Tags worden beschikbaar zodra de database is bijgewerkt.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^x/ })).toBeNull();
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Naam van de familie' })[1], { target: { value: 'fam 2' } });
    expect(screen.getAllByText('Deze naam staat er al.')).toHaveLength(2);
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Naam van de familie' })[1], { target: { value: 'Bloemig' } });
    expect(screen.getByText(/bestaat al als standaardfamilie/)).toBeInTheDocument();
  });

  test('English: tags not ready', () => {
    render(<FamilyTagSettings nl={false} families={[] as never} tags={[]} tagsReady={false} />);
    expect(screen.getByText('Tags become available once the database is updated.')).toBeInTheDocument();
  });

  const tags = [{ tag: 'citrus', count: 3 }, { tag: 'fresh', count: 2 }, { tag: 'dry', count: 2 }];
  test('tags: rename by button, merge by Enter, cancel and escape', async () => {
    const user = userEvent.setup();
    render(<FamilyTagSettings nl={false} families={[] as never} tags={tags} tagsReady />);
    expect(screen.getByText('Click a tag to rename or remove it on all your materials.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^citrus/ }));
    const input = screen.getByRole('textbox', { name: 'New name for citrus' });
    expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled();
    await user.clear(input);
    expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled();
    await user.keyboard('{Enter}');
    await user.type(input, 'zest');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag renamed on 2 materials.'));
    expect(acts.renameTag).toHaveBeenCalledWith('citrus', 'zest');
    expect(screen.getByRole('button', { name: /^zest/ })).toBeInTheDocument();

    acts.renameTag.mockResolvedValueOnce({ ok: true, changed: 1 });
    await user.click(screen.getByRole('button', { name: /^fresh/ }));
    await user.clear(screen.getByRole('textbox', { name: 'New name for fresh' }));
    await user.type(screen.getByRole('textbox', { name: 'New name for fresh' }), 'ZEST{Enter}');
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag renamed on 1 material.'));
    expect(screen.queryByRole('button', { name: /^fresh/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^zest/ })).toHaveTextContent('3');

    await user.click(screen.getByRole('button', { name: /^dry/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^dry/ }));
    await user.type(screen.getByRole('textbox'), 'x');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('tags: remove with confirmation, failures', async () => {
    const user = userEvent.setup();
    render(<FamilyTagSettings nl={false} families={[] as never} tags={tags} tagsReady />);
    await user.click(screen.getByRole('button', { name: /^dry/ }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    acts.renameTag.mockResolvedValueOnce({ ok: false, changed: 0 });
    await user.click(screen.getByRole('button', { name: 'Remove from 2' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'That didn’t work. Try again.', tone: 'bad' }));
    acts.renameTag.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Remove from 2' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    acts.renameTag.mockResolvedValueOnce({ ok: true, changed: 1 });
    await user.click(screen.getByRole('button', { name: 'Remove from 2' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag removed from 1 material.'));
    expect(screen.queryByRole('button', { name: /^dry/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^fresh/ }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(screen.getByRole('button', { name: 'Remove from 2' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag removed from 2 materials.'));
  });

  test('Dutch tag texts', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<FamilyTagSettings nl families={[] as never} tags={[]} tagsReady />);
    expect(screen.getByText(/Nog geen tags/)).toBeInTheDocument();
    unmount();
    render(<FamilyTagSettings nl families={[] as never} tags={tags} tagsReady />);
    expect(screen.getByText(/Klik een tag/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^citrus/ }));
    await user.type(screen.getByRole('textbox', { name: 'Nieuwe naam voor citrus' }), 'y');
    acts.renameTag.mockResolvedValueOnce({ ok: true, changed: 1 });
    await user.click(screen.getByRole('button', { name: 'Hernoem' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag hernoemd op 1 grondstof.'));
    await user.click(screen.getByRole('button', { name: /^fresh/ }));
    await user.type(screen.getByRole('textbox'), 'y');
    await user.click(screen.getByRole('button', { name: 'Hernoem' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag hernoemd op 2 grondstoffen.'));
    await user.click(screen.getByRole('button', { name: /^dry/ }));
    expect(screen.getByRole('button', { name: 'Annuleer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Verwijder' }));
    acts.renameTag.mockResolvedValueOnce({ ok: false, changed: 0 });
    await user.click(screen.getByRole('button', { name: 'Verwijder van 2' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Dat lukte niet. Probeer het opnieuw.', tone: 'bad' }));
    acts.renameTag.mockResolvedValueOnce({ ok: true, changed: 1 });
    await user.click(screen.getByRole('button', { name: 'Verwijder van 2' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag verwijderd van 1 grondstof.'));
    await user.click(screen.getByRole('button', { name: /^citrusy/ }));
    await user.click(screen.getByRole('button', { name: 'Verwijder' }));
    await user.click(screen.getByRole('button', { name: 'Verwijder van 3' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith('Tag verwijderd van 2 grondstoffen.'));
  });
});
