// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LabBar, type LabBarProps } from '@/components/formulas/lab/LabBar';
import { LabCompare } from '@/components/formulas/lab/LabCompare';
import { SaveAccord } from '@/components/formulas/lab/SaveAccord';
import { F, L, l } from './fixtures';

const ui = (over: Partial<LabBarProps> = {}) => {
  const props: LabBarProps = {
    total: 5, pure: 4, count: 3, without: 1, muted: 2, locked: false, busy: true, version: 2, versions: [1, 2, 3], canUndo: true, canRedo: true, canSaveAccord: true,
    onTotal: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn(), onPutBack: vi.fn(), onVersion: vi.fn(), onNewVersion: vi.fn(), onCompare: vi.fn(), onSaveAccord: vi.fn(), onAsk: vi.fn(), onStartOver: vi.fn(), onAdd: vi.fn(), l, F, ...over,
  };
  return { ...render(<LabBar {...props} />), props };
};

describe('LabBar', () => {
  test('scale to a round total or your own', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    const total = screen.getByRole('button', { name: `5 g. ${l.lTotal}` });
    await user.click(total);
    await user.click(await screen.findByRole('button', { name: '10 g' }));
    expect(props.onTotal).toHaveBeenLastCalledWith(10);
    await user.click(total);
    const own = await screen.findByRole('textbox', { name: l.lOtherTotal });
    await user.type(own, '0');
    own.closest('form')!.requestSubmit();
    expect(props.onTotal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: l.lChange })).toBeDisabled();
    await user.clear(own);
    await user.type(own, '7,5{Enter}');
    expect(props.onTotal).toHaveBeenLastCalledWith(7.5);
    expect(props.onTotal).toHaveBeenCalledTimes(2);
  });

  test('counts, put back, undo, versions and the rest', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    expect(screen.getByText(/^3 scents/)).toHaveTextContent('3 scents, 1 without an amount');
    await user.click(screen.getByRole('button', { name: 'Put 2 back in' }));
    await user.click(screen.getByRole('button', { name: l.lUndo }));
    await user.click(screen.getByRole('button', { name: l.lRedo }));
    await user.click(screen.getByRole('button', { name: l.lAskLumen }));
    await user.click(screen.getByRole('button', { name: l.lAdd }));
    for (const done of [props.onPutBack, props.onUndo, props.onRedo, props.onAsk, props.onAdd]) expect(done).toHaveBeenCalledTimes(1);
    const pick = async (menu: string, name: string) => {
      await user.click(screen.getByRole('button', { name: menu }));
      await user.click(screen.getByRole('menuitem', { name }));
    };
    await user.click(screen.getByRole('button', { name: 'Version 2' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Version 3', 'Version 2 (this one)', 'Version 1', l.lNewVersion, 'Compare with version 1']);
    await user.click(screen.getByRole('menuitem', { name: 'Version 3' }));
    expect(props.onVersion).toHaveBeenCalledWith(3);
    await pick('Version 2', l.lNewVersion);
    expect(props.onNewVersion).toHaveBeenCalled();
    await pick('Version 2', 'Compare with version 1');
    expect(props.onCompare).toHaveBeenCalledWith(1);
    await pick(l.lMore, l.lAccSave);
    expect(props.onSaveAccord).toHaveBeenCalled();
    await pick(l.lMore, l.lStartOver);
    expect(props.onStartOver).toHaveBeenCalled();
  });

  test('on a narrow sheet one button holds redo, the rest and the versions', async () => {
    const user = userEvent.setup();
    const { props } = ui({ canRedo: true });
    await user.click(screen.getByRole('button', { name: l.lMoreAll }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([l.lRedo, l.lAccSave, l.lStartOver, 'Version 3', 'Version 2 (this one)', 'Version 1', l.lNewVersion, 'Compare with version 1']);
    await user.click(screen.getByRole('menuitem', { name: l.lRedo }));
    expect(props.onRedo).toHaveBeenCalledTimes(1);
  });

  test('locked, the first version, one scent, without Lumen', async () => {
    const user = userEvent.setup();
    ui({ locked: true, busy: false, version: 1, versions: [1, 2], count: 1, without: 0, muted: 0, onAsk: undefined });
    expect(screen.getByText('1 scent')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: l.lMoreAll }));
    expect(screen.queryByRole('menuitem', { name: l.lRedo })).toBeNull();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: l.lMore }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Version 1' }));
    expect(screen.getByRole('menuitem', { name: 'Compare with version 2' })).toBeInTheDocument();
  });

  test('an only version has nothing to compare with', async () => {
    ui({ versions: [2], total: 0 });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Version 2' }));
    expect(screen.queryByRole('menuitem', { name: /Compare/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /g\. / })).toBeNull();
  });
});

describe('LabCompare', () => {
  type Props = React.ComponentProps<typeof LabCompare>;
  const compare = (over: Partial<Props> = {}) => {
    const props: Props = {
      open: true, onClose: vi.fn(), version: 3, rows: [{ material_id: 'a', grams: 2 }, { material_id: 'b', grams: 1 }],
      history: [{ version: 1, items: [{ material_id: 'a', grams: 2 }, { material_id: 'b', grams: 1 }] }, { version: 2, items: [{ material_id: 'a', grams: 2 }, { material_id: 'c', grams: 2 }] }, { version: 3, items: [] }],
      against: 2, onAgainst: vi.fn(), nameOf: (id) => id.toUpperCase(), decimals: 3, l, L, F, ...over,
    };
    return { ...render(<LabCompare {...props} />), props };
  };

  test('shows what came, went and shifted, against any other version', async () => {
    const { props } = compare();
    expect(screen.getByRole('dialog', { name: 'Version 3 compared with version 2' })).toBeInTheDocument();
    expect(screen.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['C2 g50%0 g0%−2 g', 'B0 g0%1 g33.3%+1 g', 'A2 g50%2 g66.7%±0 g', 'Total4 g3 g−1 g']);
    await userEvent.setup().selectOptions(screen.getByRole('combobox'), '1');
    expect(props.onAgainst).toHaveBeenCalledWith(1);
  });

  test('two equal versions, and a version without lines', () => {
    const view = compare({ against: 1, history: [{ version: 1, items: [{ material_id: 'a', grams: 2 }, { material_id: 'b', grams: 1 }] }] });
    expect(screen.getByText(l.lSame)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    view.unmount();
    compare({ against: null, history: [] });
    expect(screen.getByRole('dialog', { name: /compared with version\s*$/ })).toBeInTheDocument();
  });
});

describe('SaveAccord', () => {
  test('needs a name, stays open when saving fails, and closes when it worked', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const onClose = vi.fn();
    render(<SaveAccord open onClose={onClose} onSave={onSave} busy={false} l={l} />);
    const name = screen.getByRole('textbox', { name: l.lAccName });
    await user.type(name, '  ');
    name.closest('form')!.requestSubmit();
    expect(onSave).not.toHaveBeenCalled();
    await user.type(name, 'Amber');
    await user.click(screen.getByRole('button', { name: l.lSave }));
    expect(onSave).toHaveBeenCalledWith('Amber');
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: l.lSave }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(name).toHaveValue('');
  });
});
