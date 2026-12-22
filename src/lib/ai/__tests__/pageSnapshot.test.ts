// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { MAX_VIEW, fitLines, takeSnapshot } from '@/lib/ai/pageSnapshot';

beforeEach(() => {
  document.body.innerHTML = '';
});
const page = (html: string, path = '/app/batches/x') => {
  document.body.innerHTML = html;
  return takeSnapshot(document, path);
};

test('headings, text and fields with what is typed now', () => {
  const text = page(`<main aria-hidden="true"><h1>Batch  12</h1><p>Weigh <b>4 g</b></p>
    <label for="n">Notes</label><textarea id="n"></textarea>
    <input aria-label="Grams" value="1.2"><input placeholder="Search" value=""><input value="bare">
    <select aria-label="Solvent"><option>Ethanol</option></select><select aria-label="None"></select>
    <input type="checkbox" aria-label="Done" checked><input type="checkbox" aria-label="Skipped">
    <button aria-pressed="true">10%</button><button role="tab" aria-selected="true">Lab</button><button>20%</button><h2></h2><!-- x --></main>`)!;
  document.querySelector('textarea')!.value = 'unsaved words';
  expect(text).toContain('# Batch 12\nWeigh 4 g');
  expect(takeSnapshot(document, '/app')).toContain('Notes: unsaved words');
  expect(text).toContain('Grams: 1.2');
  expect(text).toContain('Search:');
  expect(text).toContain('Solvent: Ethanol');
  expect(text).toContain('None:');
  expect(text).toContain('[x] Done');
  expect(text).not.toContain('Skipped');
  expect(text).toContain('[x] 10%');
  expect(text).toContain('[x] Lab');
});

test('never sends secrets, hidden parts, skipped parts or Lumen itself', () => {
  const text = page(`<main><p>Visible, mail a.b+c@example.co.uk</p><input type="password" aria-label="Password" value="hunter2"><input type="hidden" value="tok-hidden">
    <input type="file" aria-label="Pdf"><input type="email" aria-label="Mail" value="me@x.test"><input type="submit" value="Go">
    <div data-ai-skip><p>tester words</p></div><p hidden>gone1</p><p aria-hidden="true">gone2</p><p style="display:none">gone3</p><p style="visibility:hidden">gone4</p>
    <script>gone5</script><svg><title>gone6</title></svg><section data-lumen>gone7</section></main><p>outside main</p>`)!;
  expect(text).toBe('Visible, mail [email]');
});

test('an open panel comes first, also while Lumen covers it; a closing one is left out', () => {
  const text = page(`<main><p>Page</p></main><div role="dialog"><h2>Split</h2><div hidden data-ai-behind><input aria-label="Grams" value="1.25"></div></div>
    <div role="dialog" data-closed>Notice</div><div role="dialog" data-lumen>chat</div>`);
  expect(text).toBe('# Split\nGrams: 1.25\n---\nPage');
});

test('settings send only what opted in', () => {
  expect(page('<main><p>private</p></main>', '/app/settings')).toBeNull();
  expect(page('<main><p>private</p><p data-ai-include>Look: glass</p></main>', '/app/settings/x')).toBe('Look: glass');
});

test('long pages are cut on whole lines', () => {
  const rows = Array.from({ length: 900 }, (_, i) => `row number ${i}`);
  const text = page(`<main>${rows.map((r) => `<p>${r}</p>`).join('')}</main>`)!;
  expect(text.length).toBeLessThanOrEqual(MAX_VIEW);
  expect(text).toMatch(/row number \d+\n\(\d+ more rows not shown\)$/);
  expect(fitLines('abcdef', 3)).toBe('(1 more rows not shown)');
});
