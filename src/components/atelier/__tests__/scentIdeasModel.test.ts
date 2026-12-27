import { describe, expect, test } from 'vitest';
import { knownSmells, newMaterialHref } from '@/components/atelier/scentIdeasModel';

describe('scentIdeasModel', () => {
  test('your own words come before the catalogue; solvents and empty descriptions stay out', () => {
    const list = knownSmells([
      { name: ' Bergamot oil ', position: 'top', family: null, odorDesc: ' my own ' },
      { name: 'Quiet', position: null, family: null, odorDesc: ' ' },
      { name: 'DPG', position: null, family: null, isSolvent: true, odorDesc: 'none' },
    ]);
    expect(list[0]).toEqual({ id: 'bergamot oil', name: 'Bergamot oil', odor: 'my own' });
    expect(list.filter((entry) => ['bergamot oil', 'quiet', 'dpg'].includes(entry.id))).toHaveLength(1);
    expect(list.length).toBeGreaterThan(20);
  });

  test('the link to add a scent looks it up, unless there is nothing to look up', () => {
    const params = (href: string) => Object.fromEntries(new URL(href, 'http://x').searchParams);
    expect(params(newMaterialHref({ name: 'Iso', position: 'base', family: 'woody', cas: '1-2-3' }, '/back'))).toEqual({ name: 'Iso', pos: 'base', lookup: '1', cas: '1-2-3', family: 'woody', returnTo: '/back' });
    expect(params(newMaterialHref({ name: 'Cherry', position: 'heart', lookup: false }, '/back'))).toEqual({ name: 'Cherry', pos: 'heart', returnTo: '/back' });
  });
});
