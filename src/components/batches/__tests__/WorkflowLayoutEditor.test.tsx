// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import WorkflowLayoutEditor, { cloneStageModules } from '@/components/batches/WorkflowLayoutEditor';
import { BATCH_MODULES, DEFAULT_BOARD, WORKFLOW_PRESETS, type BoardStage, type Stage, type StageModules } from '@/lib/batches/calc';

const L: Record<string, string> = {
  bsPlanned: 'Planned',
  bsWeighed: 'Weighed',
  bsBottled: 'Bottled',
  bsMacerating: 'Macerating',
  bsReview: 'Review',
  bsFinished: 'Finished',
  modWeighTable: 'Weigh table',
  modComposition: 'Composition',
  modScentProfile: 'Scent profile',
  modBatchReview: 'Batch review',
  modBatchNotes: 'Notes',
  modLotNumbers: 'Lot numbers',
  modPackagingQr: 'Label and QR',
  modEvaluations: 'Evaluations',
  wfPresetStandard: 'Standard',
  wfPresetFast: 'Fast',
  wfPresetPro: 'Pro',
  wfPresets: 'Presets',
  wfStepsTitle: 'Steps',
  sBoardShow: 'Show',
  sBoardUp: 'Up',
  sBoardDown: 'Down',
  wfModulesTitle: 'Modules',
  wfModulesHelp: 'help',
  wfPreviewTitle: 'Preview',
  wfPreviewEmpty: 'Nothing here',
  revTitle: 'Review',
  revVerdictAdjust: 'Adjust',
  revTooStrong: 'Too strong',
  revBalanced: 'Balanced',
  bWeighTitle: 'Weighing',
  compTitle: 'Composition',
  pubPyramid: 'Pyramid',
  fTop: 'Top',
  fHeart: 'Heart',
  fBase: 'Base',
  bNotes: 'Batch notes',
  wfPreviewAction: 'Next step',
  labelTitle: 'Label',
  evalTitle: 'Smelling',
};
const empty = (): StageModules => ({ planned: [], weighed: [], bottled: [], macerating: [], review: [], finished: [] });

function Harness({ start = DEFAULT_BOARD, mods = empty(), first = 'planned' as Stage, spy = vi.fn() }: { start?: BoardStage[]; mods?: StageModules; first?: Stage; spy?: (kind: string, v: unknown) => void }) {
  const [stages, setStages] = useState(start.map((s) => ({ ...s })));
  const [modules, setModules] = useState(mods);
  const [selected, setSelected] = useState<Stage>(first);
  return (
    <WorkflowLayoutEditor
      stages={stages}
      modules={modules}
      selectedStage={selected}
      onStagesChange={(v) => {
        spy('stages', v);
        setStages(v);
      }}
      onModulesChange={(v) => {
        spy('modules', v);
        setModules(v);
      }}
      onSelectStage={(v) => {
        spy('select', v);
        setSelected(v);
      }}
      L={L}
    />
  );
}
const stageNames = () => screen.getAllByRole('checkbox', { name: /^Show: / }).map((c) => c.getAttribute('aria-label')!.slice(6));
const preview = () => screen.getByText('Preview').closest('.rounded-card') as HTMLElement;

describe('cloneStageModules', () => {
  test('copies every list', () => {
    const src = { ...empty(), planned: ['weighTable'] } as StageModules;
    const copy = cloneStageModules(src);
    expect(copy).toEqual(src);
    expect(copy.planned).not.toBe(src.planned);
  });
});

describe('WorkflowLayoutEditor', () => {
  test('reorder, hide and rename steps; the last visible step cannot be hidden', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    expect(stageNames()).toEqual(['Planned', 'Weighed', 'Bottled', 'Macerating', 'Review', 'Finished']);
    expect(screen.getByRole('button', { name: 'Up: Planned' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Down: Finished' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Down: Planned' }));
    expect(stageNames().slice(0, 2)).toEqual(['Weighed', 'Planned']);
    await user.click(screen.getByRole('button', { name: 'Up: Planned' }));
    expect(stageNames()[0]).toBe('Planned');
    expect(spy).not.toHaveBeenCalledWith('select', expect.anything());
    // rename selects the step and shows the name everywhere
    const input = screen.getAllByRole('textbox')[2];
    await user.type(input, 'Fill');
    expect(spy).toHaveBeenCalledWith('select', 'bottled');
    expect(screen.getAllByText('Fill').length).toBeGreaterThanOrEqual(3);
    // hide all but one
    for (const name of ['Planned', 'Weighed', 'Macerating', 'Review', 'Finished']) await user.click(screen.getByRole('checkbox', { name: `Show: ${name}` }));
    expect(screen.getByRole('checkbox', { name: 'Show: Bottled' })).toBeDisabled();
    expect(within(preview()).getAllByRole('button')).toHaveLength(1);
    await user.click(screen.getByRole('checkbox', { name: 'Show: Review' }));
    expect(screen.getByRole('checkbox', { name: 'Show: Bottled' })).toBeEnabled();
    // clicking a step row selects it
    await user.click(screen.getByRole('checkbox', { name: 'Show: Planned' }).closest('.cursor-pointer')!);
    expect(spy).toHaveBeenLastCalledWith('select', 'planned');
  });

  test('modules per step drive the preview; presets replace everything', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Harness spy={spy} first="bottled" />);
    expect(within(preview()).getByText('Nothing here')).toBeInTheDocument();
    expect(within(preview()).getAllByText('Bottled').length).toBeGreaterThan(0);
    // lots alone show a chip
    await user.click(screen.getByRole('checkbox', { name: 'Lot numbers' }));
    expect(within(preview()).getByText('Lot numbers')).toBeInTheDocument();
    for (const name of ['Weigh table', 'Composition', 'Scent profile', 'Batch review', 'Notes', 'Label and QR', 'Evaluations']) await user.click(screen.getByRole('checkbox', { name }));
    const p = preview();
    expect(within(p).queryByText('Nothing here')).not.toBeInTheDocument();
    expect(within(p).getByText('Weighing')).toBeInTheDocument();
    expect(within(p).getAllByText('LOT')).toHaveLength(6);
    expect(within(p).queryByText('Lot numbers')).not.toBeInTheDocument();
    expect(within(p).getByText('Pyramid')).toBeInTheDocument();
    expect(within(p).getByText('Too strong')).toBeInTheDocument();
    expect(within(p).getByText('Batch notes')).toBeInTheDocument();
    expect(within(p).getByText('Label')).toBeInTheDocument();
    expect(within(p).getByText('Smelling')).toBeInTheDocument();
    // weigh without composition, composition without weigh
    await user.click(screen.getByRole('checkbox', { name: 'Composition' }));
    expect(within(preview()).getAllByText('LOT')).toHaveLength(3);
    await user.click(screen.getByRole('checkbox', { name: 'Weigh table' }));
    await user.click(screen.getByRole('checkbox', { name: 'Composition' }));
    expect(within(preview()).getAllByText('LOT')).toHaveLength(3);
    // done steps before the selected one; the mini stepper selects
    expect(within(preview()).getAllByRole('button')[0].querySelector('svg')).not.toBeNull();
    await user.click(within(preview()).getByRole('button', { name: /Finished/ }));
    expect(spy).toHaveBeenLastCalledWith('select', 'finished');
    expect(screen.getByRole('checkbox', { name: 'Weigh table' })).not.toBeChecked();
    // presets
    for (const preset of WORKFLOW_PRESETS) {
      await user.click(screen.getByRole('button', { name: L[`wfPreset${preset.id[0].toUpperCase()}${preset.id.slice(1)}`] }));
      expect(spy).toHaveBeenCalledWith('modules', preset.modules);
    }
  });

  test('a missing module list and a selected step that is not visible', async () => {
    const mods = { planned: ['composition'] } as unknown as StageModules;
    render(<Harness start={[{ key: 'planned', label: '  ' }, { key: 'weighed', hidden: true }]} mods={mods} first="weighed" />);
    expect(within(preview()).getByText('Nothing here')).toBeInTheDocument();
    expect(within(preview()).getByRole('button', { name: /Planned/ })).toHaveTextContent('1Planned');
    expect(screen.getAllByRole('checkbox', { checked: false }).length).toBe(1 + BATCH_MODULES.length);
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Notes' }));
    expect(within(preview()).getByText('Batch notes')).toBeInTheDocument();
  });
});
