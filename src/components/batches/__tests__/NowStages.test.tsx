// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveLabel: vi.fn(async (..._a: unknown[]) => ({ ok: true })), moveBatch: vi.fn(), rejectBatch: vi.fn(), reopenBatch: vi.fn() }));
vi.mock('@/app/actions/batches', () => acts);
vi.mock('@/app/actions/evaluations', () => ({ addDrydown: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: vi.fn(), node: null }) }));
const kids = vi.hoisted(() => ({ studio: null as Any }));
vi.mock('@/components/batches/BottleLabelStudio', () => ({
  default: (props: Any) => {
    kids.studio = props;
    return <div data-testid="studio" />;
  },
}));

import { NowWeigh } from '@/components/batches/now/NowWeigh';
import { NowConcentrate } from '@/components/batches/now/NowConcentrate';
import { NowBottle } from '@/components/batches/now/NowBottle';
import { NowMaturing } from '@/components/batches/now/NowMaturing';
import { NowEvaluate } from '@/components/batches/now/NowEvaluate';
import { NowFinished } from '@/components/batches/now/NowFinished';
import BatchLabelPanel from '@/components/batches/BatchLabelPanel';
import BatchRecord from '@/components/batches/BatchRecord';
import { ProgressBar } from '@/components/batches/now/NowLayout';
import { makeFormat } from '@/lib/utils/format';
import { dict } from '@/lib/i18n/dict';

const L = dict.en;
const f = makeFormat('en');
const info = (over: Any = {}) => ({ done: 0, total: 4, grams: 0, target: 10, lastAt: null, tare: 'line' as const, weighedMaterials: [], ...over });
const checks = [
  { text: 'Bergamot: only 3 g in stock', materialId: 'm1' },
  { text: 'IFRA limit for the batch', materialId: null },
];

beforeEach(() => {
  nav.reset();
  acts.saveLabel.mockClear();
  kids.studio = null;
});

describe('NowWeigh (planned)', () => {
  test('before the first line: the checks, tare, scale, tolerance and the pack plan', () => {
    render(<NowWeigh headline="Ready" actions={null} info={info()} checks={checks} purpose="sale" decimals={3} tolerance={1} pack={{ bottles: 2, ml: 30 }} L={L} f={f} />);
    expect(screen.getByRole('heading', { name: L.hBeforeWeigh })).toBeInTheDocument();
    expect(screen.queryByText(L.hChecksAtCreate)).not.toBeInTheDocument();
    expect(screen.getByText('Bergamot: only 3 g in stock')).toBeInTheDocument();
    expect(screen.getByText(L.bMadeFor.replace('{p}', 'sale'))).toBeInTheDocument();
    expect(screen.getByText(L.hTareLine)).toBeInTheDocument();
    expect(screen.getByText('0.001 g')).toBeInTheDocument();
    expect(screen.getByText(L.hTolValue.replace('{pct}', '1'))).toBeInTheDocument();
    expect(screen.getByText('2 × 30 ml')).toBeInTheDocument();
    expect(screen.getByText('0 / 4')).toBeInTheDocument();
    expect(screen.getByText(L.hWeighSentence)).toBeInTheDocument();
  });

  test('after the first line: "Checks when created" and the checks of weighed lines are hidden (F14)', () => {
    const { rerender } = render(
      <NowWeigh headline="Resume" actions={null} info={info({ done: 1, grams: 3.1, tare: 'cumulative', weighedMaterials: ['m1'], lastAt: '2026-12-17T14:32:00Z' })} checks={checks} purpose={null} decimals={2} tolerance={2} pack={null} L={L} f={f} />,
    );
    expect(screen.getByText(L.hChecksAtCreate)).toBeInTheDocument();
    expect(screen.queryByText('Bergamot: only 3 g in stock')).not.toBeInTheDocument();
    expect(screen.getByText('IFRA limit for the batch')).toBeInTheDocument();
    expect(screen.getByText(L.hTareCum)).toBeInTheDocument();
    expect(screen.getByText('0.01 g')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    /* Every remaining check belongs to a weighed line: all fine. Without any checks there is no "when created" title. */
    rerender(<NowWeigh headline="Resume" actions={null} info={info({ done: 1, weighedMaterials: ['m1'] })} checks={checks.slice(0, 1)} purpose={null} decimals={3} tolerance={1} pack={null} L={L} f={f} />);
    expect(screen.getByText(L.hChecksOk)).toBeInTheDocument();
    rerender(<NowWeigh headline="Resume" actions={null} info={info({ done: 1 })} checks={[]} purpose={null} decimals={3} tolerance={1} pack={null} L={L} f={f} />);
    expect(screen.queryByText(L.hChecksAtCreate)).not.toBeInTheDocument();
  });

  test('the progress bar clamps and only scales', () => {
    const { container } = render(<ProgressBar value={1.4} label="p" />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect((container.querySelector('[role="progressbar"] > div') as HTMLElement).style.transform).toBe('scaleX(1)');
  });
});

describe('NowConcentrate (weighed)', () => {
  test('total vs target, deviation pills and the out-of-tolerance list', () => {
    const out = [
      { id: 'a', name: 'Hedione', dg: 0.3, dpct: 9.4 },
      { id: 'b', name: 'Iso E', dg: -0.2, dpct: -3.3 },
    ];
    const { rerender } = render(<NowConcentrate headline="Done" actions={null} info={{ grams: 50.21, target: 50, deltaPct: 0.42, out, unmeasured: 2, skipped: 1 }} decimals={2} L={L} f={f} />);
    expect(screen.getByText('50.21 g')).toBeInTheDocument();
    expect(screen.getByText(/of 50.00 g · \+0.4%/)).toBeInTheDocument();
    for (const text of ['1 over', '1 under', '2 not measured', '1 skipped']) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByText('Hedione')).toBeInTheDocument();
    expect(screen.getByLabelText(L.hOver)).toBeInTheDocument();
    expect(screen.getByLabelText(L.hUnder)).toBeInTheDocument();
    rerender(<NowConcentrate headline="Done" actions={null} info={{ grams: 50, target: 50, deltaPct: 0, out: [], unmeasured: 0, skipped: 0 }} decimals={3} L={L} f={f} />);
    expect(screen.getByText(L.hAllWithin)).toBeInTheDocument();
    expect(screen.queryByText(/not measured/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('now-conc-split')).not.toBeInTheDocument();
  });

  test('with a carrier: concentrate + carrier = total and the strength you really made (B8)', () => {
    const base = { target: 50, deltaPct: 0, out: [], unmeasured: 0, skipped: 0 };
    const { rerender } = render(<NowConcentrate headline="Done" actions={null} info={{ ...base, grams: 50, carrier: { grams: 40, name: 'Ethanol' } }} decimals={3} L={L} f={f} />);
    expect(screen.getByTestId('now-conc-split')).toHaveTextContent('Concentrate 10.000 g + Ethanol 40.000 g = 50.000 g · 20%');
    rerender(<NowConcentrate headline="Done" actions={null} info={{ ...base, grams: 0, carrier: { grams: 0, name: null } }} decimals={3} L={L} f={f} />);
    expect(screen.getByTestId('now-conc-split')).toHaveTextContent('Concentrate 0.000 g + carrier 0.000 g = 0.000 g · 0%');
  });
});

describe('NowBottle (bottled)', () => {
  const batch = { id: 'nb1', locked: false, bottles: 1, bottle_ml: 30, label: { ingredients: ['PARFUM'] } };

  test('more bottles than the batch fills: a warning with what fits, in the batch locale (B13)', () => {
    render(
      <>
        <NowBottle headline="Bottled" actions={null} batchId="nb7" offersMaturing={false} days="28" onDays={() => {}} locked={false} missing={[]} locale="nl" estimatedMl={20.5} L={L} />
        <BatchLabelPanel batch={{ ...batch, id: 'nb7' }} suggestion={{ ingredients: ['PARFUM'], allergens: [], missing: [] }} L={L} />
      </>,
    );
    expect(screen.getAllByTestId('pack-warning')[0]).toHaveTextContent('30 ml');
    expect(screen.getAllByTestId('pack-warning')[0]).toHaveTextContent('20,5 ml');
  });

  test('the pack fields write through the pack store: saveLabel gets the new values and the studio the live size', async () => {
    const user = userEvent.setup();
    render(
      <>
        <NowBottle headline="Bottled" actions={null} batchId="nb1" offersMaturing={false} days="28" onDays={() => {}} locked={false} missing={[]} locale="en" L={L} />
        <BatchLabelPanel batch={batch} suggestion={{ ingredients: ['ALCOHOL', 'PARFUM'], allergens: [], missing: [] }} labelModal={{ title: 'Label', studio: { bottleMl: 30 } as Any }} L={L} />
      </>,
    );
    expect(screen.getByText(L.hIngrReady)).toBeInTheDocument();
    const count = screen.getByRole('textbox', { name: L.bBottles });
    const ml = screen.getByRole('textbox', { name: L.bBottleMl });
    expect(count).toHaveValue('1');
    await user.clear(count);
    await user.type(count, '2');
    await user.clear(ml);
    await user.type(ml, '15');
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledWith('nb1', { bottles: 2, bottle_ml: 15, ingredients: ['ALCOHOL', 'PARFUM'], allergens: [] }), { timeout: 2000 });
    await waitFor(() => expect(screen.getAllByText('Saved').length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: L.hOpenStudio }));
    expect(await screen.findByTestId('studio')).toBeInTheDocument();
    expect(kids.studio.bottleMl).toBe(15);
  });

  test('maturing days, locked fields, no pack without the label panel; missing INCI opens the Label & card tab', async () => {
    const user = userEvent.setup();
    const onDays = vi.fn();
    render(
      <BatchRecord
        label="Record"
        notSaved="Not saved"
        initial="lines"
        tabs={[
          { key: 'lines', label: 'Lines', content: <NowBottle headline="Bottled" actions={null} batchId="nb2" offersMaturing days="28" onDays={onDays} locked missing={['Rose', 'Fig']} locale="nl" L={L} /> },
          { key: 'card', label: 'Card', content: <button id="label-studio">studio</button> },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: '28d' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: L.matDays })).toBeDisabled();
    expect(screen.queryByRole('textbox', { name: L.bBottles })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.hIngrMissing.replace('{n}', '2') }));
    expect(screen.getByRole('tab', { name: 'Card' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(screen.getByRole('button', { name: 'studio' })).toHaveFocus());
  });

  test('without an ingredient list there is no INCI row; days typed go up', async () => {
    const user = userEvent.setup();
    const onDays = vi.fn();
    render(<NowBottle headline="Bottled" actions={null} batchId="nb3" offersMaturing days="" onDays={onDays} locked={false} missing={null} locale="en" L={L} />);
    expect(screen.queryByText(L.ingredients)).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: L.matDays }), '9');
    expect(onDays).toHaveBeenCalledWith('9');
    await user.click(screen.getByRole('button', { name: '60d' }));
    expect(onDays).toHaveBeenCalledWith('60');
  });
});

describe('NowMaturing, NowEvaluate, NowFinished', () => {
  const points = [
    { key: 'd1' as const, day: 1, date: '2026-12-09', state: 'done' as const, remind: false },
    { key: 'd7' as const, day: 7, date: '2026-12-15', state: 'due' as const, remind: true },
    { key: 'end' as const, day: 28, date: '2027-01-05', state: 'upcoming' as const, remind: false },
  ];

  test('the schedule with the due row highlighted; waiting names the next smell; ready today', () => {
    const { rerender } = render(<NowMaturing headline="Time to smell" actions={null} dayOf={{ n: 7, total: 28, until: '2027-01-05' }} points={points} next={null} waiting={false} L={L} f={f} />);
    const due = screen.getByText(L.fRowD7.replace('{date}', '15 Dec 2026')).closest('li')!;
    expect(due).toHaveClass('bg-tint');
    expect(within(due).getByText(L.fStDue)).toBeInTheDocument();
    /* E2: the state on the tinted row is ink, not grey (grey on the dark tint is under 4.5:1); other rows stay grey. */
    expect(within(due).getByText(L.fStDue)).toHaveClass('text-ink');
    expect(screen.getByText(L.fRowD1.replace('{date}', '9 Dec 2026')).closest('li')!.lastElementChild).toHaveClass('text-muted');
    expect(screen.getByText(L.fRowD1.replace('{date}', '9 Dec 2026')).closest('li')!.lastElementChild).not.toHaveClass('text-ink');
    expect(screen.getByText(L.hReadyOn.replace('{date}', '5 Jan 2027').replace('{n}', '21'))).toBeInTheDocument();
    expect(screen.getByText(L.hMatureSentence)).toBeInTheDocument();
    rerender(<NowMaturing headline="Day" actions={null} dayOf={{ n: 28, total: 28, until: '2027-01-05' }} points={[]} next={points[2]} waiting L={L} f={f} />);
    expect(screen.getByText(`${L.hMatureSentence} ${L.hSmellLater}`)).toBeInTheDocument();
    expect(screen.getByText(L.hNextSmell.replace('{n}', '28').replace('{date}', '5 Jan 2027'))).toBeInTheDocument();
    expect(screen.getByText(`5 Jan 2027 · ${L.matReadyToday}`)).toBeInTheDocument();
    expect(screen.queryByText(L.fSchedTitle)).not.toBeInTheDocument();
    rerender(<NowMaturing headline="Day" actions={null} dayOf={null} points={[]} next={null} waiting L={L} f={f} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  test('on a phone the context folds into one row: the summary names the next smell; open checks start open', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<NowMaturing headline="Day" actions={null} dayOf={null} points={points} next={points[2]} waiting L={L} f={f} />);
    const toggle = screen.getByRole('button', { name: L.hSchedNext.replace('{n}', '28') });
    const box = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveClass('max-md:hidden');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(box).not.toHaveClass('max-md:hidden');
    expect(box).toHaveClass('max-md:animate-pop-in');
    unmount();
    const second = render(<NowMaturing headline="Day" actions={null} dayOf={null} points={points} next={null} waiting={false} L={L} f={f} />);
    expect(screen.getByRole('button', { name: L.fSchedTitle })).toHaveAttribute('aria-expanded', 'false');
    second.unmount();
    const weigh = render(<NowWeigh headline="Ready" actions={null} info={info()} checks={checks} purpose={null} decimals={3} tolerance={1} pack={null} L={L} f={f} />);
    expect(screen.getByRole('button', { name: L.hBeforeWeigh })).toHaveAttribute('aria-expanded', 'true');
    weigh.unmount();
    render(<NowWeigh headline="Ready" actions={null} info={info()} checks={[]} purpose={null} decimals={3} tolerance={1} pack={null} L={L} f={f} />);
    expect(screen.getByRole('button', { name: L.hBeforeWeigh })).toHaveAttribute('aria-expanded', 'false');
  });

  test('evaluate: the sentence only before the first evaluation; finished: the date when known', () => {
    const { rerender } = render(<NowEvaluate headline="Evaluate" actions={null} evalCount={0} verdict={null} verdictMissing={false} testerNotes={3} L={L} />);
    expect(screen.getByText(L.hEvalSentence)).toBeInTheDocument();
    /* Vergrendeld (geen onVerdict): geen keuze; reacties van testers pas na je eerste beoordeling (F17). */
    expect(screen.queryByRole('group', { name: L.hVerdict })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tester notes/ })).not.toBeInTheDocument();
    rerender(<NowEvaluate headline="Smelled" actions={null} evalCount={2} verdict={null} verdictMissing={false} testerNotes={0} L={L} />);
    expect(screen.queryByText(L.hEvalSentence)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tester note/ })).not.toBeInTheDocument();
    rerender(<NowFinished headline="Finished" actions={null} finishedAt={null} verdict={null} L={L} f={f} />);
    expect(screen.queryByText(/Finished on/)).not.toBeInTheDocument();
    act(() => rerender(<NowFinished headline="Finished" actions={null} finishedAt="2027-02-12" verdict="adjust" L={L} f={f} />));
    expect(screen.getByText(L.hFinishedOn.replace('{date}', '12 Feb 2027'))).toBeInTheDocument();
    expect(screen.getByText(L.fAdjust)).toBeInTheDocument();
  });

  test('the verdict control, the missing-verdict message and the tester-notes chip', async () => {
    const user = userEvent.setup();
    const onVerdict = vi.fn();
    const tabs: unknown[] = [];
    const listen = (e: Event) => tabs.push((e as CustomEvent).detail);
    window.addEventListener('scentlab:batch-tab', listen);
    const { rerender } = render(<NowEvaluate headline="Smelled" actions={null} evalCount={1} verdict={null} onVerdict={onVerdict} verdictMissing testerNotes={1} L={L} />);
    expect(screen.getByRole('alert')).toHaveTextContent(L.hVerdictFirst);
    const group = screen.getByRole('group', { name: L.hVerdict });
    for (const b of within(group).getAllByRole('button')) expect(b).toHaveAttribute('aria-pressed', 'false');
    await user.click(within(group).getByRole('button', { name: L.fReject }));
    expect(onVerdict).toHaveBeenCalledWith('reject');
    await user.click(screen.getByRole('button', { name: L.hTesterNotes1 }));
    expect(tabs).toEqual([{ tab: 'card' }]);
    rerender(<NowEvaluate headline="Smelled" actions={null} evalCount={1} verdict="keep" onVerdict={onVerdict} verdictMissing={false} testerNotes={4} L={L} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: L.hVerdict })).getByRole('button', { name: L.fKeep })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: L.hTesterNotes.replace('{n}', '4') })).toBeInTheDocument();
    window.removeEventListener('scentlab:batch-tab', listen);
  });
});

describe('round 2 (review fixes)', () => {
  test('C1: the strength next to the plan, in warn tone with an sr text when it is off by more than 0.2 pp; not-topped-up lines', () => {
    const base = { target: 55.556, deltaPct: 0, unmeasured: 0, skipped: 0 };
    const out = [{ id: 'h', name: 'Hedione', dg: -0.32, dpct: -10, topup: true }];
    const { rerender } = render(<NowConcentrate headline="Done" actions={null} info={{ ...base, grams: 55.236, out, notToppedUp: 1, carrier: { grams: 45.556, name: 'Ethanol', plannedPct: 18 } }} decimals={3} L={L} f={f} />);
    const strength = screen.getByTestId('now-strength');
    expect(screen.getByTestId('now-conc-split')).toHaveTextContent('Concentrate 9.680 g + Ethanol 45.556 g = 55.236 g · 17.5% · planned 18%');
    expect(strength).toHaveClass('text-warn-ink');
    expect(strength).toHaveTextContent(`(${L.r2OffPlan})`);
    expect(screen.getByText(L.r2TopupsSkipped1)).toBeInTheDocument();
    expect(screen.getByText('−0.320 g · −10% · not topped up')).toBeInTheDocument();
    /* On plan (within 0.2 pp): neutral, no warning. */
    rerender(<NowConcentrate headline="Done" actions={null} info={{ ...base, grams: 55.556, out: [], notToppedUp: 0, carrier: { grams: 45.556, name: 'Ethanol', plannedPct: 18 } }} decimals={3} L={L} f={f} />);
    expect(screen.getByTestId('now-strength')).not.toHaveClass('text-warn-ink');
    expect(screen.getByTestId('now-strength')).toHaveTextContent('18% · planned 18%');
    expect(screen.queryByText(/Top-ups skipped/)).not.toBeInTheDocument();
    rerender(<NowConcentrate headline="Done" actions={null} info={{ ...base, grams: 55.556, out: [], notToppedUp: 2, carrier: { grams: 45.556, name: 'Ethanol', plannedPct: 18 } }} decimals={3} L={L} f={f} />);
    expect(screen.getByText(L.r2TopupsSkipped.replace('{n}', '2'))).toBeInTheDocument();
  });

  test('C5: touch sizes in the bottled context and the review verdict', () => {
    const { container, unmount } = render(<NowBottle headline="Bottled" actions={null} batchId="nb-c5" offersMaturing days="28" onDays={() => {}} locked={false} missing={[]} locale="en" onCalendar={() => {}} L={L} />);
    for (const chip of ['14d', '28d', '42d', '60d']) expect(screen.getByRole('button', { name: chip })).toHaveClass('pointer-coarse:h-11');
    expect(container.querySelector('#md')).toHaveClass('pointer-coarse:h-12');
    expect(screen.getByRole('button', { name: L.hAddCalendar })).toHaveClass('pointer-coarse:h-11');
    unmount();
    render(<NowEvaluate headline="Review" actions={null} evalCount={1} verdict={null} onVerdict={() => {}} verdictMissing={false} testerNotes={0} L={L} />);
    expect(screen.getByRole('button', { name: L.fKeep })).toHaveClass('pointer-coarse:h-11');
  });
});
