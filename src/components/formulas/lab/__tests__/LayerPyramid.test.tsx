// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LayerPyramid, { type LayerNote } from '@/components/formulas/lab/LayerPyramid';

const note = (key: string, name: string, share: number | null): LayerNote => ({ key, name, share, photo: null });
const props = {
  notes: { top: [note('a', 'Bergamot oil', 9.6), note('b', 'Calone', 0.4)], heart: [note('c', 'Hedione (methyl dihydrojasmonate)', 50)], base: [note('d', 'Vanillin', null)] },
  shares: { top: 10, heart: 50, base: 40 },
  labels: { top: 'Top', heart: 'Heart', base: 'Base' },
  onFocusRow: vi.fn(),
  onAdd: vi.fn(),
  nl: false,
};

test('the pyramid says per layer how much is in it, what is usual and what that means', () => {
  const { container } = render(<LayerPyramid {...props} view="pyramid" />);
  for (const text of ['10%', '50%', '40%', 'guide 15–30%', 'guide 30–45%', 'guide 30–55%', 'Low', 'High', 'Good', 'Bergamot oil, Calone']) expect(screen.getByText(text)).toBeInTheDocument();
  /* 10 van de 15 procent: de plak is voor twee derde vol. */
  expect(container.querySelector('[style*="scaleY(0.66"]')).not.toBeNull();
});

test('nothing weighed: dashes and no verdict', () => {
  render(<LayerPyramid {...props} notes={{ top: [], heart: [], base: [] }} shares={null} view="pyramid" />);
  expect(screen.getAllByText('–')).toHaveLength(3);
  expect(screen.getAllByText('Empty so far')).toHaveLength(3);
  expect(screen.queryByText('Low')).toBeNull();
});

test('photos: every material with its share; a tap goes to its row, plus adds to that layer', async () => {
  const user = userEvent.setup();
  render(<LayerPyramid {...props} view="photos" nl />);
  expect(screen.getByRole('button', { name: /Calone/ })).toHaveTextContent('<1%');
  expect(screen.getByRole('button', { name: /Vanillin/ })).toHaveTextContent('–');
  const hedione = screen.getByTitle('Hedione (methyl dihydrojasmonate)');
  expect(hedione).toHaveTextContent('Hedione50%');
  await user.click(hedione);
  expect(props.onFocusRow).toHaveBeenCalledWith('c');
  await user.click(screen.getByRole('button', { name: 'Geur toevoegen aan Base' }));
  expect(props.onAdd).toHaveBeenCalledWith('base');
});
