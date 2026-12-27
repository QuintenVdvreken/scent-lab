// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { dict } from '@/lib/i18n/dict';
import { firstRun, type FirstRunFacts } from '@/lib/firstRun';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
vi.mock('@/app/actions/formulas', () => ({ loadStarterMaterials: vi.fn() }));

import FirstRunCard from '../FirstRunCard';

const none: FirstRunFacts = { materials: 0, ideas: 0, batches: 0, evaluations: 0, finished: 0 };
const show = (facts: Partial<FirstRunFacts>, o: { level?: unknown; nl?: boolean; ideaId?: string | null; batchId?: string | null } = {}) => {
  const nl = o.nl ?? false;
  const view = render(
    <FirstRunCard run={firstRun({ ...none, ...facts })!} L={(nl ? dict.nl : dict.en) as Record<string, string>} nl={nl} level={o.level} newIdeaLabel="New idea" ideaId={o.ideaId ?? null} batchId={o.batchId ?? null} />,
  );
  const now = view.container.querySelector<HTMLElement>('[aria-current="step"]')!;
  return { ...view, now: within(now) };
};

test('a beginner starts with the starter library, a professional with their own list', () => {
  const first = show({});
  expect(first.now.getByRole('button', { name: /^Add \d+ materials$/ }).nextElementSibling).toHaveAttribute('href', '/app/materials#own-list');
  expect(screen.getByText('0 of 5 done')).toBeInTheDocument();
  first.unmount();
  const pro = show({}, { level: 'pro' });
  expect(pro.now.getByRole('link', { name: 'Import your own list' }).nextElementSibling).toHaveTextContent(/^Add \d+ materials$/);
  pro.unmount();
  const advanced = show({}, { level: 'advanced', nl: true });
  expect(advanced.now.getByText(/Haal je eigen lijst binnen/)).toBeInTheDocument();
});

test('each step has one button to the right place', () => {
  const steps: [Partial<FirstRunFacts>, string, string][] = [
    [{ materials: 1 }, 'New idea', '/app/atelier/new'],
    [{ materials: 1, ideas: 1 }, 'Open The Lab', '/app/atelier/f1?tab=lab'],
    [{ materials: 1, ideas: 1, batches: 1 }, 'Open your batch', '/app/batches/b1'],
    [{ materials: 1, ideas: 1, batches: 1, evaluations: 1 }, 'Open your idea', '/app/atelier/f1'],
  ];
  for (const [facts, name, href] of steps) {
    const view = show(facts, { ideaId: 'f1', batchId: 'b1' });
    expect(view.now.getByRole('link', { name })).toHaveAttribute('href', href);
    expect(view.container.querySelectorAll('ol a, ol button')).toHaveLength(1);
    expect(screen.getAllByText('(Done)')).toHaveLength(Object.keys(facts).length);
    view.unmount();
  }
  /* Without a known idea or batch the steps still lead somewhere. */
  const lab = show({ materials: 1, ideas: 1 });
  expect(lab.now.getByRole('link')).toHaveAttribute('href', '/app/atelier?tab=lab');
  lab.unmount();
  expect(show({ materials: 1, ideas: 1, batches: 1 }).now.getByRole('link')).toHaveAttribute('href', '/app/batches');
});
