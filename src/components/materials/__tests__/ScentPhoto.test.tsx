// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ScentPhotoCard, ScentThumb } from '@/components/materials/ScentPhoto';
import { photoCredit } from '@/lib/materials/photos';

test('a thumbnail is decoration: the name stands next to it', () => {
  const { container } = render(<ScentThumb photo="rose" />);
  const img = container.querySelector('img')!;
  expect(img).toHaveAttribute('src', '/assets/scents/rose-s.webp');
  expect(img).toHaveAttribute('alt', '');
});

test('without a photo the thumbnail keeps its place', () => {
  const { container } = render(<ScentThumb photo={null} />);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('span')).toHaveClass('size-9');
});

test('the card says what it smells like and credits the maker', () => {
  const credit = photoCredit('jasmine');
  const { rerender } = render(<ScentPhotoCard photo="jasmine" nl={false} />);
  expect(screen.getByRole('img', { name: 'jasmine' })).toHaveAttribute('src', '/assets/scents/jasmine.webp');
  expect(screen.getByText('Reminds you of')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: credit.author })).toHaveAttribute('href', credit.source);
  expect(screen.getByRole('link', { name: credit.license })).toHaveAttribute('href', credit.licenseUrl);
  rerender(<ScentPhotoCard photo="jasmine" nl />);
  expect(screen.getByText('Doet denken aan')).toBeInTheDocument();
});
