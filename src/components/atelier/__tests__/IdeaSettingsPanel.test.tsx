// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import { DEFAULT_BOARD, DEFAULT_STAGE_MODULES, type IdeaConfig } from '@/lib/batches/calc';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Res = { ok: boolean; reason?: string };
const acts = vi.hoisted(() => ({ saveIdeaSettings: vi.fn(async (_id: string, _p: unknown): Promise<Res> => ({ ok: true })) }));
vi.mock('@/app/actions/formulas', () => acts);
vi.mock('@/components/batches/WorkflowLayoutEditor', async (orig) => {
  const real = await orig<typeof import('@/components/batches/WorkflowLayoutEditor')>();
  return {
    ...real,
    default: (p: { onStagesChange: (s: unknown) => void; onModulesChange: (m: unknown) => void; onSelectStage: (s: string) => void; selectedStage: string }) => (
      <div data-testid="editor">
        <span>{p.selectedStage}</span>
        <button type="button" onClick={() => p.onStagesChange([{ key: 'planned', label: '  Plan it  ' }, { key: 'weighed', hidden: true }, { key: 'review', label: '   ' }])}>stages</button>
        <button type="button" onClick={() => p.onModulesChange({ ...DEFAULT_STAGE_MODULES, planned: [] })}>modules</button>
        <button type="button" onClick={() => p.onSelectStage('review')}>select</button>
      </div>
    ),
  };
});

import IdeaSettingsPanel from '@/components/atelier/IdeaSettingsPanel';

const L = dict.en as Record<string, string>;
beforeEach(() => nav.reset());
const formula = { id: 'f', code: 'RAIN', name: 'Rain', status: 'draft' };
const config = (over: Partial<IdeaConfig> = {}): IdeaConfig => ({ inheritWorkflow: false, stages: null, modules: null, prefs: {} as IdeaConfig['prefs'], ...over });

describe('IdeaSettingsPanel', () => {
  test('validates name, code and numbers; saves everything; code taken; other failure', async () => {
    const user = userEvent.setup();
    render(<IdeaSettingsPanel formula={formula} initialConfig={config()} accountStages={DEFAULT_BOARD} accountModules={DEFAULT_STAGE_MODULES} L={L} />);
    expect(screen.getByLabelText(L.ideaTolerancePct)).toHaveValue('1');
    await user.clear(screen.getByLabelText(L.ideaNameLabel));
    await user.clear(screen.getByLabelText(L.ideaCodeLabel));
    await user.type(screen.getByLabelText(L.ideaCodeLabel), 'x');
    expect(screen.getByLabelText(L.ideaCodeLabel)).toHaveValue('X');
    await user.type(screen.getByLabelText(L.ideaDefaultTargetG), '0.1');
    await user.clear(screen.getByLabelText(L.ideaTolerancePct));
    await user.type(screen.getByLabelText(L.ideaTolerancePct), 'abc');
    await user.click(screen.getByRole('button', { name: L.save }));
    expect(screen.getByText(L.errFName)).toBeInTheDocument();
    expect(screen.getByText(L.errFCode)).toBeInTheDocument();
    expect(screen.getAllByText(L.errMatNum)).toHaveLength(2);
    expect(acts.saveIdeaSettings).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(L.ideaNameLabel), ' New name ');
    await user.clear(screen.getByLabelText(L.ideaCodeLabel));
    await user.type(screen.getByLabelText(L.ideaCodeLabel), 'nw01');
    await user.click(screen.getByRole('button', { name: '30g' }));
    await user.click(screen.getByRole('button', { name: '30g' }));
    await user.click(screen.getByRole('button', { name: '50g' }));
    await user.click(screen.getByRole('button', { name: '20%' }));
    await user.click(screen.getByRole('button', { name: '20%' }));
    await user.click(screen.getByRole('button', { name: '25%' }));
    await user.click(screen.getByRole('button', { name: '28d' }));
    await user.click(screen.getByRole('button', { name: '28d' }));
    await user.type(screen.getByLabelText(L.ideaDefaultMatDays), '20.6');
    await user.click(screen.getByRole('button', { name: '30 ml' }));
    await user.click(screen.getByRole('button', { name: '30 ml' }));
    await user.click(screen.getByRole('button', { name: '50 ml' }));
    await user.click(screen.getByRole('button', { name: '±2%' }));
    expect(screen.getByRole('button', { name: '±2%' })).toHaveAttribute('aria-pressed', 'true');
    await user.selectOptions(screen.getByLabelText(L.ideaStatusLabel), 'testing');
    await user.click(screen.getByText('stages'));
    await user.click(screen.getByText('modules'));
    await user.click(screen.getByText('select'));
    expect(screen.getByTestId('editor')).toHaveTextContent('review');

    acts.saveIdeaSettings.mockResolvedValueOnce({ ok: false, reason: 'code_taken' }).mockResolvedValueOnce({ ok: false, reason: 'db' });
    await user.click(screen.getByRole('button', { name: L.save }));
    expect(await screen.findByText(L.ideaCodeTaken)).toBeInTheDocument();
    const payload = acts.saveIdeaSettings.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).toMatchObject({
      name: 'New name',
      code: 'NW01',
      status: 'testing',
      inheritWorkflow: false,
      stages: [{ key: 'planned', label: 'Plan it' }, { key: 'weighed', hidden: true }, { key: 'review' }],
      prefs: { defaultTargetG: 50, targetConcentratePct: 25, defaultMaturationDays: 21, defaultBottleMl: 50, tolerancePct: 2 },
    });
    expect((payload.modules as Record<string, unknown[]>).planned).toEqual([]);
    await user.click(screen.getByRole('button', { name: L.save }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.errSave, action: undefined, tone: 'ok' }));
    await user.click(screen.getByRole('button', { name: L.save }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.ideaSettingsSaved, action: undefined, tone: 'ok' }));
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('inherits the account workflow; stored prefs; empty optional numbers save as null', async () => {
    const user = userEvent.setup();
    const account = [{ key: 'planned' as const, label: 'Idea' }, { key: 'weighed' as const, hidden: true }, { key: 'review' as const, label: '  ' }];
    render(
      <IdeaSettingsPanel
        formula={formula}
        initialConfig={config({ inheritWorkflow: true, stages: account, modules: DEFAULT_STAGE_MODULES, prefs: { defaultTargetG: 30, targetConcentratePct: 15, defaultMaturationDays: 28, defaultBottleMl: 30, tolerancePct: 0.5 } as IdeaConfig['prefs'] })}
        accountStages={account}
        accountModules={DEFAULT_STAGE_MODULES}
        L={L}
      />,
    );
    expect(screen.getByText(L.boardInherited)).toBeInTheDocument();
    expect(screen.getByText('Idea')).toBeInTheDocument();
    expect(screen.getByText(L.bsReview)).toBeInTheDocument();
    expect(screen.queryByText(L.bsWeighed)).toBeNull();
    expect(screen.getByRole('button', { name: '30g' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(L.ideaTolerancePct)).toHaveValue('0.5');
    for (const label of [L.ideaDefaultTargetG, L.ideaTargetConc, L.ideaDefaultMatDays, L.ideaDefaultBottleMl, L.ideaTolerancePct]) await user.clear(screen.getByLabelText(label));
    await user.click(screen.getByRole('button', { name: L.save }));
    await waitFor(() => expect(acts.saveIdeaSettings).toHaveBeenCalled());
    expect((acts.saveIdeaSettings.mock.calls[0][1] as { prefs: unknown }).prefs).toEqual({ defaultTargetG: null, targetConcentratePct: null, defaultMaturationDays: null, defaultBottleMl: null, tolerancePct: null });
    await user.click(screen.getByRole('checkbox'));
    expect(screen.getByTestId('editor')).toBeInTheDocument();
  });
});
