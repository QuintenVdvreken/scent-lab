// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import type { EvaporationMilestone, EvaporationPoint } from '@/lib/formulas/knowledge';
import type { SavedAccord } from '@/lib/formulas/accords';

const acts = vi.hoisted(() => ({ createFormula: vi.fn(async (_s: unknown, _fd: FormData): Promise<{ error?: string; errors?: { name?: string } }> => ({})) }));
vi.mock('@/app/actions/formulas', () => acts);

import BatchDialogButton from '@/components/formulas/BatchDialogButton';
import NewIdeaDialog, { NewIdeaLink, openNewIdea } from '@/components/formulas/NewIdeaDialog';
import NewFormulaForm from '@/components/formulas/NewFormulaForm';
import AccordsDialog from '@/components/formulas/AccordsDialog';
import EvaporationTimeline from '@/components/formulas/EvaporationTimeline';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;

describe('BatchDialogButton', () => {
  test('asks the page to open the batch dialog', async () => {
    const listener = vi.fn();
    window.addEventListener('scentlab:open-batch', listener);
    render(<BatchDialogButton label="Make a batch" />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Make a batch' }));
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('scentlab:open-batch', listener);
  });
});

describe('NewIdeaDialog', () => {
  test('opens from anywhere, a fresh form each time; cancel closes; Dutch title', async () => {
    const user = userEvent.setup();
    const view = render(<NewIdeaDialog L={L} locale="en" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => openNewIdea());
    expect(screen.getByRole('dialog', { name: 'New idea' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Name of your idea/ }), 'Sea');
    await user.click(screen.getByRole('button', { name: L.cancel }));
    /* Base UI sluit met een korte animatie: wachten tot het venster weg is. */
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    act(() => openNewIdea());
    expect(screen.getByRole('textbox', { name: /Name of your idea/ })).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    view.unmount();
    render(<NewIdeaDialog L={N} locale="nl" />);
    act(() => openNewIdea());
    expect(screen.getByRole('dialog', { name: 'Nieuw idee' })).toBeInTheDocument();
  });

  test('the link opens the dialog on a plain click and stays a link otherwise', async () => {
    const user = userEvent.setup();
    const listener = vi.fn();
    window.addEventListener('scent:new-idea', listener);
    const onOpen = vi.fn();
    const view = render(<NewIdeaLink className="x" onOpen={onOpen}>New</NewIdeaLink>);
    const link = screen.getByRole('link', { name: 'New' });
    expect(link).toHaveAttribute('href', '/app/atelier/new');
    expect(link).toHaveClass('x');
    await user.click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
    const guard = (e: Event) => e.preventDefault();
    document.addEventListener('click', guard);
    for (const key of ['Meta', 'Control', 'Shift']) {
      await user.keyboard(`{${key}>}`);
      await user.click(link);
      await user.keyboard(`{/${key}}`);
    }
    await user.pointer({ keys: '[MouseMiddle]', target: link });
    expect(listener).toHaveBeenCalledTimes(1);
    view.unmount();
    render(<NewIdeaLink>Plain</NewIdeaLink>);
    await user.click(screen.getByRole('link', { name: 'Plain' }));
    expect(listener).toHaveBeenCalledTimes(2);
    document.removeEventListener('click', guard);
    window.removeEventListener('scent:new-idea', listener);
  });
});

describe('NewFormulaForm', () => {
  test('requires a name, focuses the summary, clears the error while typing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    render(<NewFormulaForm L={L} />);
    expect(screen.getByRole('heading', { name: L.newIdeaTitle })).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: L.cCreateIdea }).click());
    expect(screen.getAllByText(L.errFName).length).toBeGreaterThan(0);
    expect(screen.getByRole('textbox', { name: /Name of your idea/ })).toHaveAttribute('aria-invalid', 'true');
    act(() => vi.runAllTimers());
    vi.useRealTimers();
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: /Name of your idea/ }), 'S');
    expect(screen.getByRole('textbox', { name: /Name of your idea/ })).toHaveAttribute('aria-invalid', 'false');
    await user.type(screen.getByRole('textbox', { name: /Name of your idea/ }), 'e');
    expect(acts.createFormula).not.toHaveBeenCalled();
  });

  test('a summary focus after unmount does nothing', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const view = render(<NewFormulaForm L={L} bare />);
    act(() => screen.getByRole('button', { name: L.cCreateIdea }).click());
    view.unmount();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  test('submits the name and line; shows a general server error', async () => {
    acts.createFormula.mockResolvedValueOnce({ error: 'Server said no' });
    const user = userEvent.setup();
    render(<NewFormulaForm L={L} bare />);
    expect(screen.queryByRole('heading', { name: L.newIdeaTitle })).toBeNull();
    expect(screen.queryByRole('button', { name: L.cancel })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: /Name of your idea/ }), 'Sea');
    await user.type(screen.getByRole('textbox', { name: /In one line/ }), 'salt and skin');
    await user.click(screen.getByRole('button', { name: L.cCreateIdea }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server said no');
    const fd = acts.createFormula.mock.calls[0][1];
    expect(fd.get('name')).toBe('Sea');
    expect(fd.get('inspiration')).toBe('salt and skin');
  });

  test('field errors from the server go to the field; pending state; Dutch copy and cancel', async () => {
    let done!: (v: { error?: string; errors?: { name?: string } }) => void;
    acts.createFormula.mockImplementationOnce(() => new Promise((r) => (done = r)));
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(<NewFormulaForm L={N} locale="nl" bare onCancel={onCancel} />);
    expect(screen.getByRole('textbox', { name: /Naam van je idee/ })).toHaveAttribute('placeholder', 'bv. Zomeravond aan zee');
    expect(screen.getByRole('textbox', { name: /In één zin/ })).toHaveAttribute('placeholder', 'Wat wil je maken?');
    expect(screen.getByText(/Een werktitel is genoeg/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: N.cancel }));
    expect(onCancel).toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: /Naam van je idee/ }), 'Zee');
    await user.click(screen.getByRole('button', { name: N.cCreateIdea }));
    expect(screen.getByRole('button', { name: N.loading })).toHaveAttribute('aria-busy', 'true');
    await act(async () => done({ error: 'Fout', errors: { name: 'Bestaat al' } }));
    expect(screen.getAllByText('Bestaat al').length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert', { name: 'Fout' })).toBeNull();
    expect(screen.getByText('Fout')).toBeInTheDocument();
  });
});

describe('AccordsDialog', () => {
  const accords: SavedAccord[] = [
    { id: 'a1', name: 'Amber base', items: [1, 2, 3, 4, 5, 6].map((n) => ({ material_id: `m${n}`, grams: n })), created_at: '' },
    { id: 'a2', name: 'Citrus', items: [{ material_id: 'm1', grams: 1 }], created_at: '' },
  ];
  const setup = (over: Partial<React.ComponentProps<typeof AccordsDialog>> = {}) => {
    const props: React.ComponentProps<typeof AccordsDialog> = {
      open: true,
      onClose: vi.fn(),
      accords,
      canSaveCurrent: true,
      currentAromaticCount: 3,
      nameOf: (id) => id.toUpperCase(),
      onSaveCurrent: vi.fn(async () => true),
      onInsertAccord: vi.fn(),
      onDeleteAccord: vi.fn(async () => {}),
      busy: false,
      nl: false,
      ...over,
    };
    return { ...render(<AccordsDialog {...props} />), props };
  };

  test('saves the current blend by button or Enter; keeps the name when saving fails', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    expect(screen.getByText('Saves the ratios of 3 active materials (excluding solvent).')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('e.g. Warm amber base');
    await user.type(input, '{Enter}');
    expect(props.onSaveCurrent).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(input, '  Warm  ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onSaveCurrent).toHaveBeenCalledWith('Warm');
    expect(input).toHaveValue('');
    vi.mocked(props.onSaveCurrent).mockResolvedValueOnce(false);
    await user.type(input, 'Dry{Enter}');
    expect(props.onSaveCurrent).toHaveBeenLastCalledWith('Dry');
    expect(input).toHaveValue('Dry');
    await user.type(input, 'x');
    expect(input).toHaveValue('Dryx');
  });

  test('lists accords with a preview, inserts with a weight, deletes', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    const amber = screen.getByText('Amber base').closest('li')!;
    expect(within(amber).getByText('M1 · M2 · M3 · M4 +2')).toBeInTheDocument();
    expect(screen.getByText('M1')).toBeInTheDocument();
    const weight = within(amber).getByRole('textbox');
    expect(weight).toHaveValue('2');
    await user.clear(weight);
    expect(within(amber).getByRole('button', { name: 'Insert' })).toBeDisabled();
    await user.type(weight, '0');
    expect(within(amber).getByRole('button', { name: 'Insert' })).toBeDisabled();
    await user.clear(weight);
    await user.type(weight, '7,5');
    await user.click(within(amber).getByRole('button', { name: 'Insert' }));
    expect(props.onInsertAccord).toHaveBeenCalledWith(accords[0], 7.5);
    expect(props.onClose).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete Citrus' }));
    expect(props.onDeleteAccord).toHaveBeenCalledWith('a2');
  });

  test('nothing to save, busy, empty list; Dutch copy', () => {
    const view = setup({ canSaveCurrent: false, accords: [], busy: true });
    expect(screen.getByText('Add at least one weighted aromatic material first.')).toBeInTheDocument();
    expect(screen.getByText(/No saved accords yet/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g. Warm amber base')).toBeDisabled();
    view.unmount();
    const one = setup({ nl: true, currentAromaticCount: 1 });
    expect(screen.getByRole('dialog', { name: 'Opgeslagen akkoorden' })).toBeInTheDocument();
    expect(screen.getByText('Bewaart de verhoudingen van 1 actieve grondstof (zonder oplosmiddel).')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verwijder Citrus' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Toevoegen' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Bewaren' })).toBeInTheDocument();
    expect(screen.getAllByText('Laad')).toHaveLength(2);
    one.unmount();
    setup({ nl: true, currentAromaticCount: 2, canSaveCurrent: true });
    expect(screen.getByText(/2 actieve grondstoffen/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('bv. Warme amberbasis')).toBeInTheDocument();
    setup({ nl: true, canSaveCurrent: false, accords: [] });
    expect(screen.getByText(/Voeg eerst minstens één aromatische grondstof/)).toBeInTheDocument();
    expect(screen.getByText(/Nog geen opgeslagen akkoorden/)).toBeInTheDocument();
    setup({ currentAromaticCount: 1 });
    expect(screen.getByText(/1 active material \(/)).toBeInTheDocument();
  });
});

describe('EvaporationTimeline', () => {
  const pt = (i: number, top: number, heart: number, base: number): EvaporationPoint => ({ hours: i, label: `${i}h`, top, heart, base, total: top + heart + base });
  const milestones: EvaporationMilestone[] = [
    { phase: 'opening', hours: 0.25, leaders: [{ key: 'r1', name: 'Bergamot', position: 'top', share: 0.5 }, { key: 'r2', name: 'Mystery', position: null, share: 0.2 }] },
    { phase: 'heart', hours: 2, leaders: [] },
    { phase: 'drydown', hours: 8, leaders: [{ key: 'r3', name: 'Vetiver', position: 'base', share: 1 }] },
  ];

  test('empty state', () => {
    const view = render(<EvaporationTimeline points={[]} milestones={[]} onFocusRow={() => {}} nl={false} L={L} />);
    expect(screen.getByText('Add weighted materials to preview wear progression.')).toBeInTheDocument();
    view.unmount();
    render(<EvaporationTimeline points={[]} milestones={[]} onFocusRow={() => {}} nl L={N} />);
    expect(screen.getByText(/Voeg grondstoffen met gewicht toe/)).toBeInTheDocument();
  });

  test('curves, axis labels, legend and milestone leaders', async () => {
    const onFocusRow = vi.fn();
    const points = Array.from({ length: 9 }, (_, i) => pt(i, 100 - i * 12, 40, i * 10));
    const { container } = render(<EvaporationTimeline points={points} milestones={milestones} onFocusRow={onFocusRow} nl={false} L={L} />);
    expect(screen.getByRole('img', { name: 'Estimated 12-hour evaporation curve' })).toBeInTheDocument();
    expect(container.querySelectorAll('path')).toHaveLength(3);
    const labels = [...container.querySelectorAll('text')];
    expect(labels.map((t) => t.textContent)).toEqual(['0h', '3h', '5h', '7h', '8h']);
    expect(labels.map((t) => t.getAttribute('text-anchor'))).toEqual(['start', 'middle', 'middle', 'middle', 'end']);
    expect(screen.getByText(`— ${L.noteTop}`)).toBeInTheDocument();
    expect(screen.getByText('Opening · 15m')).toBeInTheDocument();
    expect(screen.getByText('Heart · 2h')).toBeInTheDocument();
    expect(screen.getByText('Drydown · 8h')).toBeInTheDocument();
    expect(screen.getByText('–')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bergamot' })).toHaveClass('text-tier-top');
    expect(screen.getByRole('button', { name: 'Mystery' })).toHaveClass('text-ink');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Vetiver' }));
    expect(onFocusRow).toHaveBeenCalledWith('r3');
  });

  test('a single point and flat tiers draw fewer curves; Dutch labels', () => {
    const { container } = render(<EvaporationTimeline points={[pt(0, 150, 0, 0)]} milestones={milestones} onFocusRow={() => {}} nl L={N} />);
    expect(container.querySelectorAll('path')).toHaveLength(1);
    expect(container.querySelector('path')!.getAttribute('d')).toMatch(/^M \S+ \S+$/);
    expect(screen.getByRole('img', { name: 'Geschat verdampingsverloop over 12 uur' })).toBeInTheDocument();
    expect(screen.getByText('Hart · 2u')).toBeInTheDocument();
    expect(screen.getByText('Basis · 8u')).toBeInTheDocument();
    expect(screen.queryByText(`— ${N.noteHeart}`)).toBeNull();
    expect(container.querySelectorAll('text')).toHaveLength(1);
  });
});
