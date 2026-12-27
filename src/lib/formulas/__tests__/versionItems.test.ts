import { describe, expect, test, vi } from 'vitest';
import { versionItems } from '@/lib/formulas/versionItems';

const db = (...answers: object[]) => {
  const order = vi.fn(async () => answers.shift());
  const select = vi.fn(() => ({ eq: () => ({ order }) }));
  return { client: { from: () => ({ select }) } as never, select };
};

describe('versionItems', () => {
  test('reads the chosen layer along with the lines', async () => {
    const { client, select } = db({ data: [{ material_id: 'a', grams: 1, layer: 'top' }], error: null });
    expect(await versionItems(client, 'v', 'material_id,grams')).toEqual({ data: [{ material_id: 'a', grams: 1, layer: 'top' }] });
    expect(select).toHaveBeenCalledWith('material_id,grams,layer');
  });

  test('before the migration it reads without the column; another error is no reason to try again', async () => {
    const old = db({ data: null, error: { code: '42703' } }, { data: [{ material_id: 'a', grams: 1 }], error: null });
    expect((await versionItems(old.client, 'v', 'material_id,grams')).data).toHaveLength(1);
    expect(old.select).toHaveBeenLastCalledWith('material_id,grams');
    const bad = db({ data: null, error: { code: '500' } });
    expect(await versionItems(bad.client, 'v', 'x')).toEqual({ data: null });
    expect(bad.select).toHaveBeenCalledTimes(1);
  });
});
