// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { dict } from '@/lib/i18n/dict';
import type { PairingSuggestion } from '@/lib/formulas/knowledge';
import MaterialOrgan, { StrengthBars, type OrganItem, type OrganTierFilter } from '@/components/formulas/MaterialOrgan';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;

const it = (id: string, name: string, over: Partial<OrganItem> = {}): OrganItem => ({
  id,
  name,
  dilutionPct: 100,
  isSolvent: false,
  position: 'heart',
  familyKey: '',
  familyLabel: '',
  odorDesc: null,
  strength: null,
  cas: null,
  stock: null,
  inFormula: false,
  formulaGrams: 0,
  isIdeaMatch: false,
  ...over,
});

const items: OrganItem[] = [
  it('b', 'Bergamot', { position: 'top', familyKey: 'citrus', familyLabel: 'Citrus', odorDesc: 'zesty', strength: 3, stock: 12.5, cas: '8007-75-8' }),
  it('l', 'Lemon', { position: 'top', familyKey: 'citrus', familyLabel: 'Citrus', stock: 0, isIdeaMatch: true }),
  it('r', 'Rose', { familyKey: 'bloemig', familyLabel: 'Floral', inFormula: true, formulaGrams: 1.25, dilutionPct: 10, strength: 9, roleHint: 'Heart of it' }),
  it('j', 'Jasmine', { familyKey: 'bloemig', familyLabel: 'Floral', inFormula: true, stock: 3 }),
  it('v', 'Vetiver', { position: 'base', familyKey: 'zzz', familyLabel: 'Zesty woods' }),
  it('a', 'Ambroxan', { position: 'base', familyKey: 'aaa', familyLabel: 'Amber-ish' }),
  it('x', 'Mystery', { position: null, familyKey: 'nolabel' }),
  it('e', 'Ethanol', { isSolvent: true, position: 'top' }),
];
const pairings: PairingSuggestion[] = [
  { id: 'p1', name: 'Neroli', position: 'top', familyLabel: 'Citrus', odorDesc: null, dilutionPct: 10, reason: 'lifts citrus', score: 1 },
  { id: 'p2', name: 'Musk', position: null, familyLabel: '', odorDesc: null, dilutionPct: 100, reason: 'soft base', score: 1 },
  { id: 'p3', name: 'Cedar', position: 'base', familyLabel: '', odorDesc: null, dilutionPct: 100, reason: 'wood', score: 1 },
  { id: 'p4', name: 'Lily', position: 'heart', familyLabel: '', odorDesc: null, dilutionPct: 100, reason: 'flower', score: 1 },
];

function Harness(props: Partial<React.ComponentProps<typeof MaterialOrgan>> & { start?: OrganTierFilter }) {
  const [tier, setTier] = useState<OrganTierFilter>(props.start ?? 'all');
  return (
    <MaterialOrgan
      items={items}
      tierFilter={tier}
      onTierFilterChange={setTier}
      onAdd={vi.fn()}
      onFocusExisting={vi.fn()}
      locale="en"
      L={L}
      decimals={2}
      fmt={(v, d = 2) => v.toFixed(d)}
      {...props}
    />
  );
}
const names = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('.text-sm, .text-xs')!.firstChild!.textContent);
const headers = (c: HTMLElement) => [...c.querySelectorAll('.sticky')].map((h) => h.firstChild!.textContent);

describe('StrengthBars', () => {
  test('fills bars up to the level', () => {
    const { container } = render(<StrengthBars level={2} title="Strength: Medium" />);
    expect(screen.getByLabelText('Strength: Medium')).toBeInTheDocument();
    expect(container.querySelectorAll('.bg-ink\\/70')).toHaveLength(2);
  });
});

describe('MaterialOrgan', () => {
  test('groups by layer with headers, idea matches first, metadata and pairings', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    const onFocusExisting = vi.fn();
    const onCollapse = vi.fn();
    const { container } = render(<Harness pairings={pairings} onAdd={onAdd} onFocusExisting={onFocusExisting} onCollapse={onCollapse} />);
    expect(screen.getByRole('heading', { name: 'Scent organ' })).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(headers(container)).toEqual(['Top notes', 'Heart notes', 'Base notes', 'No position', 'Solvent']);
    const catalog = names().slice(4);
    expect(catalog).toEqual(['Lemon', 'Bergamot', 'Jasmine', 'Rose', 'Ambroxan', 'Vetiver', 'Mystery', 'Ethanol']);
    expect(screen.getByText('From idea')).toBeInTheDocument();
    expect(screen.getByText('12.5g')).toBeInTheDocument();
    expect(screen.getByText('0.00g')).toBeInTheDocument();
    expect(screen.getByText('zesty')).toBeInTheDocument();
    expect(screen.getByLabelText('Strength: High')).toBeInTheDocument();
    expect(screen.getByText('1.25g')).toBeInTheDocument();
    const rose = screen.getByTitle('Heart of it');
    expect(within(rose).getByText('10%')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Pairs well with blend/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('lifts citrus').previousSibling).toHaveTextContent('Top');
    expect(screen.getByText('soft base').previousSibling).toBeNull();
    expect(screen.getByText('wood').previousSibling).toHaveTextContent('Base');
    expect(screen.getByText('flower').previousSibling).toHaveTextContent('Heart');
    await user.click(screen.getByRole('button', { name: /Neroli/ }));
    expect(onAdd).toHaveBeenCalledWith('p1');
    await user.click(screen.getByRole('button', { name: /Pairs well with blend/ }));
    expect(screen.queryByText('lifts citrus')).toBeNull();

    await user.click(rose);
    expect(onFocusExisting).toHaveBeenCalledWith('r');
    await user.click(screen.getByRole('button', { name: /^Vetiver/ }));
    expect(onAdd).toHaveBeenCalledWith('v');
    await user.click(screen.getByRole('button', { name: 'Hide scent organ' }));
    expect(onCollapse).toHaveBeenCalled();
  });

  test('layer tabs filter and show the layer inline; Other covers solvents and unplaced', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    const tabs = within(screen.getByRole('group', { name: L.colPos }));
    expect(tabs.getAllByRole('button')).toHaveLength(5);
    await user.click(tabs.getByRole('button', { name: 'Top' }));
    expect(names()).toEqual(['Lemon', 'Bergamot']);
    expect(headers(container)).toEqual([]);
    expect(screen.getByText('2/8')).toBeInTheDocument();
    await user.click(tabs.getByRole('button', { name: 'Heart' }));
    expect(names()).toEqual(['Jasmine', 'Rose']);
    await user.click(tabs.getByRole('button', { name: 'Base' }));
    expect(names()).toEqual(['Ambroxan', 'Vetiver']);
    expect(screen.getAllByText('Base', { selector: 'span.font-medium' })).toHaveLength(2);
    await user.click(tabs.getByRole('button', { name: 'Other' }));
    expect(names()).toEqual(['Mystery', 'Ethanol']);
    expect(screen.getByText('No position')).toBeInTheDocument();
    expect(screen.getByText('Solvent')).toHaveClass('text-muted');
    expect(tabs.getByRole('button', { name: 'Other' })).toHaveAttribute('aria-pressed', 'true');
    expect(tabs.getByRole('button', { name: 'Other' })).toHaveAttribute('title', 'Other (2)');
  });

  test('search ranks name starts, then contains, then other fields; clear search', async () => {
    const user = userEvent.setup();
    render(<Harness pairings={pairings} />);
    const search = screen.getByRole('searchbox', { name: 'Search materials by name or scent' });
    await user.type(search, 'a');
    expect(names()).toEqual(['Ambroxan', 'Bergamot', 'Ethanol', 'Jasmine', 'Rose']);
    await user.clear(search);
    await user.type(search, 'zest');
    expect(names()).toEqual(['Bergamot', 'Vetiver']);
    expect(screen.queryByText('lifts citrus')).toBeNull();
    await user.clear(search);
    await user.type(search, 'ros');
    expect(names()).toEqual(['Rose']);
    expect(screen.getByText('Heart', { selector: 'span.font-medium' })).toHaveClass('text-tier-heart');
    await user.type(search, 'x');
    expect(screen.getByText('No materials match your filter.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    await user.type(search, '8007');
    expect(names()).toEqual(['Bergamot']);
    await user.clear(search);
    await user.type(search, 'mon');
    expect(names()).toEqual(['Lemon']);
  });

  test('idea matches sort before the rest within a layer', () => {
    const mixed = ['A', 'B', 'C', 'D', 'E'].map((n, i) => it(n, n, { position: 'top', isIdeaMatch: i % 2 === 1 }));
    render(<Harness items={mixed} />);
    expect(names()).toEqual(['B', 'D', 'A', 'C', 'E']);
  });

  test('family and stock filters; clear filters resets everything', async () => {
    const user = userEvent.setup();
    render(<Harness start="top" />);
    const family = screen.getByRole('combobox', { name: L.mFamily });
    expect(within(family).getAllByRole('option').map((o) => o.textContent)).toEqual(['All families', 'Citrus', 'Floral', 'Amber-ish', 'Zesty woods']);
    await user.click(screen.getByRole('button', { name: 'In stock' }));
    expect(names()).toEqual(['Bergamot']);
    await user.selectOptions(family, 'bloemig');
    expect(screen.getByText('No materials match your filter.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(family).toHaveValue('');
    expect(screen.getByRole('button', { name: 'In stock' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(screen.getByRole('group', { name: L.colPos })).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    await user.selectOptions(family, 'bloemig');
    expect(names()).toEqual(['Jasmine', 'Rose']);
    await user.click(screen.getByRole('button', { name: 'In stock' }));
    expect(names()).toEqual(['Jasmine']);
  });

  test('empty library, no stock or families, four tabs; unknown strength labels; Dutch', async () => {
    const view = render(<Harness items={[]} />);
    expect(screen.getByText('No materials in your library yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(within(screen.getByRole('group', { name: L.colPos })).getAllByRole('button')).toHaveLength(4);
    view.unmount();

    const only = [it('s', 'Sandal', { position: 'base', strength: 2, stock: 5 })];
    const second = render(<Harness items={only} L={{ ...L, strength2: undefined as unknown as string }} />);
    expect(screen.getByLabelText('Strength: 2/4')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'In stock' })).toBeInTheDocument();
    second.unmount();

    const user = userEvent.setup();
    const { container } = render(<Harness locale="nl" L={N} pairings={pairings} />);
    expect(screen.getByRole('heading', { name: 'Geurenorgel' })).toBeInTheDocument();
    expect(headers(container)).toEqual(['Topnoten', 'Hartnoten', 'Basisnoten', 'Zonder positie', 'Oplosmiddel']);
    expect(screen.getByText('Uit idee')).toBeInTheDocument();
    expect(screen.getByText('Past bij je formule')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Zoek grondstoffen op naam of geur' })).toHaveAttribute('placeholder', 'Zoek naam, geur of familie…');
    expect(screen.getByRole('button', { name: 'Op voorraad' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Alle families' })).toBeInTheDocument();
    const tabs = within(screen.getByRole('group', { name: N.colPos }));
    expect(tabs.getByRole('button', { name: 'Alle' })).toBeInTheDocument();
    await user.click(tabs.getByRole('button', { name: 'Rest' }));
    expect(screen.getByText('Geen positie')).toBeInTheDocument();
    expect(screen.getByText('Oplosmiddel')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'qq');
    expect(screen.getByText('Geen grondstoffen gevonden met deze filter.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zoekterm wissen' }));
    await user.type(screen.getByRole('searchbox'), 'qq');
    await user.click(screen.getByRole('button', { name: 'Filters wissen' }));
    expect(screen.queryByRole('button', { name: 'Geurenorgel verbergen' })).toBeNull();
  });

  test('Dutch: empty library and collapse button', () => {
    render(<Harness locale="nl" L={N} items={[]} onCollapse={() => {}} />);
    expect(screen.getByText('Nog geen grondstoffen in je bibliotheek.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Geurenorgel verbergen' })).toHaveAttribute('title', 'Geurenorgel verbergen');
  });
});

test('by photo: groups like in Materials, one tap adds; what has no photo stays in a list below', async () => {
  const user = userEvent.setup();
  const onAdd = vi.fn();
  const onFocusExisting = vi.fn();
  const pics = [
    it('c', 'Citral', { position: 'top', photo: 'lemon' }),
    it('l', 'Lemon oil', { position: 'top', photo: 'lemon', dilutionPct: 10 }),
    it('r', 'Citronellol', { photo: 'rose', inFormula: true }),
    it('x', 'Mystery'),
  ];
  render(<Harness items={pics} startView="photos" onAdd={onAdd} onFocusExisting={onFocusExisting} />);
  const citrus = within(screen.getByRole('region', { name: 'Citrus' }));
  await user.click(citrus.getByRole('button', { name: /lemon ?Lemon oil 10%/ }));
  expect(onAdd).toHaveBeenCalledWith('l');
  await user.click(screen.getByRole('button', { name: /rose ?Citronellol/ }));
  expect(onFocusExisting).toHaveBeenCalledWith('r');
  expect(screen.getByText('No photo')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Mystery/ }));
  expect(onAdd).toHaveBeenLastCalledWith('x');
  await user.type(screen.getByRole('searchbox'), 'citral');
  expect(screen.queryByText('No photo')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'List' }));
  expect(screen.queryByRole('region', { name: 'Citrus' })).toBeNull();
});

test('photo groups in Dutch', () => {
  render(<Harness items={[it('r', 'Roos', { photo: 'rose' })]} startView="photos" locale="nl" L={N} />);
  expect(screen.getByRole('region', { name: 'Bloemen' })).toBeInTheDocument();
});
