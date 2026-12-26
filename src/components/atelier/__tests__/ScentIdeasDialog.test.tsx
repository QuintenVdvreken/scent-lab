// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import { scentChoices } from '@/lib/materials/families';
import ScentIdeasDialog, { type ScentIdeasDialogProps } from '@/components/atelier/ScentIdeasDialog';
import { MAX_IDEAS, buildLibrary, formatStock, newMaterialHref, tierCopy, tierOf, uid, type LibraryEntry, type ScentIdea } from '@/components/atelier/scentIdeasModel';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;

const entry = (name: string, over: Partial<LibraryEntry> = {}): LibraryEntry => ({
  key: `o-${name.toLowerCase()}`,
  name,
  position: 'heart',
  family: '',
  source: 'owned',
  stock: 10,
  odorDesc: null,
  ...over,
});
const item = (id: string, name: string, position: ScentIdea['position'] = 'heart'): ScentIdea => ({ id, name, position });

const library = [
  entry('Bergamot', { position: 'top', family: 'citrus', stock: 5, odorDesc: 'zesty' }),
  entry('Rose', { family: 'bloemig', stock: 0 }),
  entry('Vetiver', { position: 'base', family: 'houtig', stock: null }),
  entry('Iso E', { position: null, stock: 2 }),
  entry('Ambroxan', { key: 'c-ambroxan', source: 'catalogue', position: 'base', stock: null, odorDesc: 'amber' }),
  entry('Fig leaf', { key: 'x-fig', source: 'custom', position: 'heart', stock: null }),
];

function setup(over: Partial<ScentIdeasDialogProps> = {}) {
  const props: ScentIdeasDialogProps = {
    open: true,
    onClose: vi.fn(),
    items: [],
    library,
    ownedNames: new Set(['bergamot', 'rose', 'vetiver', 'iso e']),
    onPlace: vi.fn(),
    onMove: vi.fn(),
    onRemove: vi.fn(),
    onCreate: vi.fn(),
    L,
    locale: 'en',
    families: scentChoices('en'),
    ...over,
  };
  const view = render(<ScentIdeasDialog {...props} />);
  return { ...view, props, rerender: (more: Partial<ScentIdeasDialogProps>) => view.rerender(<ScentIdeasDialog {...props} {...more} />) };
}
const rows = () => (screen.queryByRole('listbox') ? within(screen.getByRole('listbox')).getAllByRole('option') : []);
const options = () => rows().map((o) => within(o).getAllByText(/./)[0].textContent);
const level = (name: string) => within(screen.getByRole('group', { name: 'Layer' })).getByRole('button', { name });
const drag = (target: Element, type: 'dragStart' | 'dragOver' | 'drop' | 'dragLeave', data: Record<string, string> = {}, related?: Element | null) => {
  const store: Record<string, string> = { ...data };
  const event = createEvent[type](target);
  Object.defineProperty(event, 'dataTransfer', {
    value: { setData: (k: string, v: string) => (store[k] = v), getData: (k: string) => store[k] ?? '', effectAllowed: '', dropEffect: '' },
  });
  if (related !== undefined) Object.defineProperty(event, 'relatedTarget', { value: related });
  fireEvent(target, event);
  return store;
};

describe('scentIdeasModel', () => {
  test('helpers', () => {
    expect(tierOf('top')).toBe('top');
    expect(tierOf('x')).toBeNull();
    expect(tierOf(undefined)).toBeNull();
    expect(formatStock(null, 'en')).toBeNull();
    expect(formatStock(Number.NaN, 'en')).toBeNull();
    expect(formatStock(1.25, 'nl')).toBe('1,3 g');
    expect(formatStock(2, 'en')).toBe('2 g');
    expect(tierCopy('top', L, false)).toEqual({ label: 'Top', short: 'Opening', hint: 'Opening · first minutes' });
    expect(tierCopy('heart', N, true)).toEqual({ label: 'Hart', short: 'Kern', hint: 'Kern · de eerste uren' });
    expect(tierCopy('heart', L, false).hint).toBe('Core · the first hours');
    expect(tierCopy('base', N, true).hint).toBe('Dry-down · blijft het langst');
    expect(tierCopy('base', L, false)).toEqual({ label: 'Base', short: 'Dry-down', hint: 'Dry-down · lasts longest' });
    expect(tierCopy('top', N, true).hint).toBe('Opening · eerste minuten');
    expect(newMaterialHref({ name: 'Fig', position: 'top' }, '/back')).toBe('/app/materials/edit/new?name=Fig&pos=top&lookup=1&returnTo=%2Fback');
    expect(newMaterialHref({ name: 'Fig', position: 'top', family: 'groen' }, '/b')).toContain('family=groen');
    expect(newMaterialHref({ name: 'Fig', position: 'top', cas: '1-2-3' }, '/b')).toContain('lookup=1&cas=1-2-3');
    expect(newMaterialHref({ name: 'Fig', position: 'top', lookup: false }, '/b')).not.toContain('lookup');
  });

  test('uid falls back without crypto.randomUUID', () => {
    expect(uid()).toHaveLength(36);
    vi.stubGlobal('crypto', undefined);
    expect(uid()).toMatch(/^s\d+/);
    vi.unstubAllGlobals();
  });

  test('buildLibrary: owned first, no solvents or duplicates, custom and placed names kept', () => {
    const lib = buildLibrary(
      [
        { name: ' Bergamot ', position: 'top', family: 'citrus', stock: 3, odorDesc: 'zest' },
        { name: 'Ethanol', position: null, family: null, isSolvent: true },
        { name: 'Mystery', position: 'odd', family: null },
        { name: '  ', position: null, family: null },
      ],
      [entry('My accord', { key: 'x-1', source: 'custom' }), entry('bergamot', { source: 'custom' })],
      [item('1', 'Placed one', 'base'), { id: '2', name: 'Placed fam', position: 'top', family: 'groen' }],
    );
    expect(lib[0]).toEqual({ key: 'o-bergamot', name: 'Bergamot', position: 'top', family: 'citrus', source: 'owned', stock: 3, odorDesc: 'zest', photo: 'bergamot' });
    expect(lib[1]).toMatchObject({ name: 'Mystery', position: null, family: '', stock: null, odorDesc: null });
    expect(lib.some((e) => e.name === 'Ethanol')).toBe(false);
    expect(lib.filter((e) => e.key.endsWith('bergamot'))).toHaveLength(1);
    expect(lib.some((e) => e.source === 'catalogue')).toBe(true);
    expect(lib.find((e) => e.name === 'My accord')?.key).toBe('c-my accord');
    expect(lib.find((e) => e.name === 'Placed one')).toMatchObject({ source: 'custom', position: 'base', family: '' });
    expect(lib.find((e) => e.name === 'Placed fam')?.family).toBe('groen');
    expect(buildLibrary([], []).length).toBeGreaterThan(10);
  });
});

describe('ScentIdeasDialog', () => {
  test('lists owned scents ranked by stock; meta, stock and empty labels; switches source', async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.getByRole('dialog', { name: 'Choose your scents' })).toBeInTheDocument();
    expect(options()).toEqual(['Bergamot', 'Iso E', 'Rose', 'Vetiver']);
    const berg = rows()[0];
    expect(within(berg).getByText('5 g')).toHaveClass('text-success-ink');
    expect(within(berg).getByText('Citrus · zesty')).toBeInTheDocument();
    expect(within(rows()[2]).getByText('out')).toHaveClass('text-danger');
    expect(screen.getByText('4 results')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /All scents/ }));
    expect(options()).toEqual(['Bergamot', 'Iso E', 'Rose', 'Vetiver', 'Ambroxan', 'Fig leaf']);
    expect(screen.getByText('not owned')).toBeInTheDocument();
    expect(screen.getByText('own scent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /My collection/ })).toHaveTextContent('4');
  });

  test('filters: family, layer, in stock, text search on name, odour and family label', async () => {
    const user = userEvent.setup();
    setup();
    const family = screen.getByRole('combobox', { name: 'Filter by family' });
    expect(within(family).getAllByRole('option').map((o) => o.textContent)).toEqual(['All families', 'Citrus', 'Floral', 'Woody']);
    await user.selectOptions(family, 'citrus');
    expect(options()).toEqual(['Bergamot']);
    await user.selectOptions(family, 'all');
    await user.click(level('Base'));
    expect(options()).toEqual(['Vetiver']);
    await user.click(level('All layers'));
    await user.click(screen.getByRole('button', { name: 'In stock' }));
    expect(screen.getByRole('button', { name: 'In stock' })).toHaveAttribute('aria-pressed', 'true');
    expect(options()).toEqual(['Bergamot', 'Iso E']);
    await user.click(screen.getByRole('button', { name: 'In stock' }));
    const search = screen.getByRole('searchbox', { name: 'Search a scent or material…' });
    await user.type(search, 'zest');
    expect(options()).toEqual(['Bergamot']);
    await user.clear(search);
    await user.type(search, 'woody');
    expect(options()).toEqual(['Vetiver']);
    await user.clear(search);
    await user.type(search, 'xx');
    expect(screen.getByText('No scent found.')).toBeInTheDocument();
    expect(screen.getByText('“xx”')).toBeInTheDocument();
  });

  test('no match in the collection offers all scents; no offer when the library is only owned', async () => {
    const user = userEvent.setup();
    const view = setup();
    await user.type(screen.getByRole('searchbox'), 'ambrox');
    await user.click(screen.getByRole('button', { name: 'Search all scents' }));
    expect(options()).toEqual(['Ambroxan']);
    view.unmount();
    setup({ library: library.slice(0, 2) });
    await user.type(screen.getByRole('searchbox'), 'qq');
    expect(screen.queryByRole('button', { name: 'Search all scents' })).toBeNull();
  });

  test('placing: row click uses the suggested layer, tier buttons place, move and remove', async () => {
    const user = userEvent.setup();
    const { props, rerender } = setup();
    await user.click(rows()[0]);
    expect(props.onPlace).toHaveBeenCalledWith({ name: 'Bergamot', family: 'citrus' }, 'top');
    await user.click(rows()[1]);
    expect(props.onPlace).toHaveBeenLastCalledWith({ name: 'Iso E', family: null }, 'heart');
    await user.click(level('Base'));
    await user.click(rows()[0]);
    expect(props.onPlace).toHaveBeenLastCalledWith({ name: 'Vetiver', family: 'houtig' }, 'base');
    await user.click(level('All layers'));

    const rose = within(screen.getByRole('group', { name: 'Layer for Rose' }));
    expect(rose.getByRole('button', { name: 'Heart' })).toHaveClass('bg-solid');
    await user.click(rose.getByRole('button', { name: 'Top' }));
    expect(props.onPlace).toHaveBeenLastCalledWith({ name: 'Rose', family: 'bloemig' }, 'top');

    rerender({ items: [item('r', 'Rose', 'top')] });
    const placed = within(screen.getByRole('group', { name: 'Layer for Rose' }));
    expect(placed.getByRole('button', { name: 'Top' })).toHaveAttribute('aria-pressed', 'true');
    expect(placed.getByRole('button', { name: 'Top' })).toHaveAttribute('title', 'Remove from Top');
    expect(screen.getByLabelText('In your pyramid')).toBeInTheDocument();
    await user.click(placed.getByRole('button', { name: 'Base' }));
    expect(props.onMove).toHaveBeenCalledWith('r', 'base');
    await user.click(placed.getByRole('button', { name: 'Top' }));
    expect(props.onRemove).toHaveBeenCalledWith('r');
    vi.mocked(props.onPlace).mockClear();
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Rose/ }));
    expect(props.onPlace).not.toHaveBeenCalled();
  });

  test('a full pyramid disables new placements but still lets placed scents move', async () => {
    const user = userEvent.setup();
    const items = Array.from({ length: MAX_IDEAS }, (_, i) => item(`i${i}`, i === 0 ? 'Rose' : `Other ${i}`));
    const { props } = setup({ items });
    expect(within(screen.getByRole('group', { name: 'Layer for Bergamot' })).getByRole('button', { name: 'Top' })).toBeDisabled();
    expect(within(screen.getByRole('group', { name: 'Layer for Rose' })).getByRole('button', { name: 'Top' })).toBeEnabled();
    await user.click(rows()[0]);
    expect(props.onPlace).not.toHaveBeenCalled();
    expect(screen.getByText(`${MAX_IDEAS}/${MAX_IDEAS}`)).toHaveClass('text-danger');
    await user.type(screen.getByRole('searchbox'), 'Brand new');
    expect(screen.getByRole('button', { name: '+ Top' })).toBeDisabled();
  });

  test('keyboard: arrows move the active option, Enter places, creates, or does nothing', async () => {
    const user = userEvent.setup();
    const { props } = setup({ items: [item('b', 'Bergamot', 'top')] });
    const search = screen.getByRole('searchbox');
    await user.click(search);
    expect(search).toHaveAttribute('aria-activedescendant', expect.stringMatching(/opt-0$/));
    await user.keyboard('{Enter}');
    expect(props.onPlace).not.toHaveBeenCalled();
    await user.keyboard('{ArrowUp}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(rows()[3]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowUp}');
    expect(rows()[2]).toHaveAttribute('aria-selected', 'true');
    await user.hover(rows()[1]);
    expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
    /* The top hit is already placed: Enter leaves it alone. */
    await user.keyboard('a');
    await user.keyboard('{Enter}');
    expect(props.onPlace).not.toHaveBeenCalled();
    expect(props.onMove).toHaveBeenCalledTimes(0);
    expect(search).toHaveValue('a');

    await user.clear(search);
    await user.type(search, 'Rose{Enter}');
    expect(props.onPlace).toHaveBeenLastCalledWith({ name: 'Rose', family: 'bloemig' }, 'heart');
    expect(search).toHaveValue('');

    await user.type(search, 'Oud accord');
    expect(screen.getByText('“Oud accord”')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(props.onCreate).toHaveBeenCalledWith('Oud accord', 'heart');
    await user.click(level('Top'));
    await user.type(search, 'Smoke{Enter}');
    expect(props.onCreate).toHaveBeenLastCalledWith('Smoke', 'top');
    await user.type(search, 'q{Enter}');
    expect(props.onCreate).toHaveBeenCalledTimes(2);
  });

  test('own scent buttons create in a layer and refocus the search; existing names are not offered', async () => {
    const user = userEvent.setup();
    const { props } = setup({ items: [item('p', 'Placed thing')] });
    const search = screen.getByRole('searchbox');
    await user.type(search, 'Bergamot');
    expect(screen.queryByText('“Bergamot”')).toBeNull();
    await user.clear(search);
    await user.type(search, 'placed thing');
    expect(screen.queryByText(/Own scent/)).toBeNull();
    await user.clear(search);
    await user.type(search, 'Salt');
    await user.click(screen.getByRole('button', { name: '+ Base' }));
    expect(props.onCreate).toHaveBeenCalledWith('Salt', 'base');
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
  });

  test('pyramid pane: chips, owned vs not owned, remove, empty tiers, tabs and done', async () => {
    const user = userEvent.setup();
    const { props } = setup({ items: [item('b', 'Bergamot', 'top'), item('x', 'Strange', 'top')] });
    const top = screen.getByRole('region', { name: 'Top' });
    expect(within(top).getByText('Opening · first minutes')).toBeInTheDocument();
    expect(within(top).getByTitle('Strange · not owned')).toBeInTheDocument();
    expect(within(top).getByTitle('Bergamot')).toBeInTheDocument();
    await user.click(within(top).getByRole('button', { name: 'Remove: Strange' }));
    expect(props.onRemove).toHaveBeenCalledWith('x');
    expect(within(screen.getByRole('region', { name: 'Heart' })).getByText('Drop a scent into Heart')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Pyramid · 2' }));
    expect(screen.getByRole('tab', { name: 'Pyramid · 2' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Library' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  test('drag and drop: library rows and chips onto tiers; bad payloads are ignored', () => {
    const { props } = setup({ items: [item('b', 'Bergamot', 'top')] });
    const heart = screen.getByRole('region', { name: 'Heart' });
    const row = rows()[1];
    const data = drag(row, 'dragStart');
    expect(data['text/plain']).toBe('Iso E');
    drag(heart, 'dragOver');
    expect(heart).toHaveClass('border-accent');
    drag(heart, 'dragOver');
    drag(heart, 'dragLeave', {}, heart.firstElementChild);
    expect(heart).toHaveClass('border-accent');
    drag(heart, 'dragLeave', {}, null);
    expect(heart).not.toHaveClass('border-accent');
    drag(heart, 'drop', data);
    expect(props.onPlace).toHaveBeenCalledWith({ name: 'Iso E', family: null }, 'heart');

    const chip = screen.getByTitle('Bergamot');
    drag(heart, 'drop', drag(chip, 'dragStart'));
    expect(props.onMove).toHaveBeenCalledWith('b', 'heart');

    drag(heart, 'drop', {});
    drag(heart, 'drop', { 'application/x-scent-idea': '{bad' });
    drag(heart, 'drop', { 'application/x-scent-idea': JSON.stringify({ kind: 'library', key: 'gone' }) });
    expect(props.onPlace).toHaveBeenCalledTimes(1);
    expect(props.onMove).toHaveBeenCalledTimes(1);
  });

  test('reopening takes over the new query; Dutch labels', async () => {
    const user = userEvent.setup();
    const { rerender, props } = setup({ open: false, locale: 'nl', L: N, families: scentChoices('nl'), items: [item('b', 'Bergamot', 'top'), item('z', 'Zout', 'base')] });
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender({ open: true, initialQuery: 'ber', locale: 'nl', L: N, families: scentChoices('nl'), items: props.items });
    expect(screen.getByRole('dialog', { name: 'Geuren kiezen' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('ber');
    expect(screen.getByText('1 resultaten')).toBeInTheDocument();
    expect(screen.getByLabelText('In je piramide')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Laag voor Bergamot' })).getByRole('button', { name: 'Top' })).toHaveAttribute('title', 'Uit Top halen');
    expect(within(screen.getByRole('group', { name: 'Laag voor Bergamot' })).getByRole('button', { name: 'Hart' })).toHaveAttribute('title', 'Zet in Hart');
    expect(screen.getByText('Sleep een geur naar Hart')).toBeInTheDocument();
    expect(screen.getByTitle('Zout · niet in collectie')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Bibliotheek' })).toBeInTheDocument();
    expect(screen.getByText(/Enter zet de geur/)).toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox'));
    await user.click(screen.getByRole('button', { name: /Alle geuren/ }));
    expect(screen.getByText('niet in collectie')).toBeInTheDocument();
    expect(screen.getByText('eigen geur')).toBeInTheDocument();
    expect(screen.getByText('op')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Mijn collectie/ }));
    await user.click(screen.getByRole('button', { name: 'Op voorraad' }));
    await user.type(screen.getByRole('searchbox'), 'qqq');
    expect(screen.getByRole('button', { name: 'Zoek in alle geuren' })).toBeInTheDocument();
    expect(screen.getByText(/Eigen geur/)).toBeInTheDocument();
  });
});
