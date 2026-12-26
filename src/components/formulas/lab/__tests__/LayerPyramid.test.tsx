// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LayerPyramid, { type LayerNote } from '@/components/formulas/lab/LayerPyramid';

const note = (key: string, name: string, share: number | null): LayerNote => ({ key, name, share, amount: share === null ? null : '1 g', photo: null });
const props = {
  notes: { top: [note('a', 'Bergamot oil', 9.6), note('b', 'Calone', 0.4)], heart: [{ ...note('c', 'Hedione (methyl dihydrojasmonate)', 50), photo: 'jasmine' as const }], base: [note('d', 'Vanillin', null)] },
  shares: { top: 10, heart: 50, base: 40 },
  labels: { top: 'Top', heart: 'Heart', base: 'Base' },
  onFocusRow: vi.fn(),
  onAdd: vi.fn(),
  nl: false,
};

test('the pyramid says per layer how much is in it, what is usual and what that means', () => {
  const { container } = render(<LayerPyramid {...props} view="pyramid" />);
  for (const text of ['10%', '50%', '40%', 'Below guide 15–30%', 'Above guide 30–45%', 'Within guide 30–55%', 'Bergamot oil, Calone']) expect(screen.getByText(text)).toBeInTheDocument();
  /* 10 van de 15 procent: de plak is voor twee derde vol. */
  expect(container.querySelector('[style*="scaleY(0.66"]')).not.toBeNull();
  /* Alleen het hart zit boven de richtlijn en puilt uit. */
  expect([...container.querySelectorAll('[data-over]')].map((el) => el.getAttribute('data-over'))).toEqual(['heart']);
});

test('nothing weighed: dashes and no verdict', () => {
  render(<LayerPyramid {...props} notes={{ top: [], heart: [], base: [] }} shares={null} view="pyramid" />);
  expect(screen.getAllByText('–')).toHaveLength(3);
  expect(screen.getAllByText('Empty so far')).toHaveLength(3);
  expect(screen.getByText('guide 15–30%')).toBeInTheDocument();
  expect(screen.queryByText(/Below guide/)).toBeNull();
});

test('photos: every material with its share; a tap goes to its row, plus adds to that layer', async () => {
  const user = userEvent.setup();
  render(<LayerPyramid {...props} view="photos" nl />);
  expect(screen.getByRole('button', { name: /Calone/ })).toHaveTextContent('<1%');
  expect(screen.getByRole('button', { name: /Vanillin/ })).toHaveTextContent('nog niet gewogen');
  const hedione = screen.getByTitle('Hedione (methyl dihydrojasmonate)');
  expect(hedione).toHaveAccessibleName('Hedione (methyl dihydrojasmonate), ruikt naar jasmijn, 50%, 1 g');
  await user.click(hedione);
  expect(props.onFocusRow).toHaveBeenCalledWith('c');
  await user.click(screen.getByRole('button', { name: 'Geur toevoegen aan Base' }));
  expect(props.onAdd).toHaveBeenCalledWith('base');
});

test('a locked version: look at the photos, nothing to add', () => {
  render(<LayerPyramid {...props} notes={{ ...props.notes, top: [] }} onAdd={undefined} view="photos" />);
  expect(screen.queryByRole('button', { name: /Add a scent/ })).toBeNull();
  expect(screen.getAllByText('Empty so far')).toHaveLength(1);
});
