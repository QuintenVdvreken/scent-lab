// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';

const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type FS = { info?: string; error?: string };
const acts = vi.hoisted(() => ({
  saveSettings: vi.fn(async (_s: unknown, _fd: FormData): Promise<FS> => ({ info: 'saved' })),
  updatePassword: vi.fn(async (_s: unknown, _fd: FormData): Promise<FS> => ({ info: 'Password changed' })),
  importLegacy: vi.fn(async (_s: unknown, _fd: FormData): Promise<FS> => ({ info: 'Imported' })),
  deleteAccount: vi.fn(async (_s: unknown, _fd: FormData): Promise<FS> => ({ error: 'Nope' })),
}));
vi.mock('@/app/actions/prefs', () => acts);
vi.mock('@/components/ai/AiModelPicker', () => ({ default: ({ value }: { value: string }) => <span>model {value}</span> }));

import { SettingsNav, SettingsForm, AccountSettings, Section, Row, settingsSections, type ProfileData } from '@/components/common/SettingsForms';

const en = dict.en as Record<string, string>;
const nlL = dict.nl as Record<string, string>;
const base: ProfileData = {
  display_name: 'Ann', locale: 'en', theme: 'system', weigh_mode: 'g2', currency: 'EUR', ifra_category: '4', solvent: 'Ethanol',
  drops_per_ml: 20, ml_per_spray: 0.1, low_stock_g: 5, batch_format: 'B-{NN}', ai_enabled: true, ai_voice: false, layout: null,
};
const modules = { nose: true, collection: true, mixlab: false } as never;

function form(p: Partial<ProfileData> = {}, extra: { level?: string; emailReady?: boolean; modules?: unknown } = {}) {
  const profile = { ...base, ...p };
  return render(
    <SettingsForm
      L={profile.locale === 'nl' ? nlL : en}
      p={profile}
      level={extra.level ?? 'beginner'}
      calendarUrl="https://x.test/cal.ics"
      emailReady={extra.emailReady ?? true}
      modules={(extra.modules ?? modules) as never}
    />,
  );
}
const submit = () => fireEvent.submit(document.querySelector('form')!);
/* De glassterkte-<output> heeft ook rol status; we bedoelen de opslagmelding. */
const status = () => screen.queryAllByRole('status').find((el) => el.tagName !== 'OUTPUT') ?? null;

beforeEach(() => { document.documentElement.removeAttribute('data-theme'); });
afterEach(() => vi.useRealTimers());

describe('settings layout pieces', () => {
  test('sections, Section with tone and Row variants', () => {
    expect(settingsSections(true)[0].label).toBe('Profiel');
    expect(settingsSections(false).map((s) => s.id)).toContain('account');
    render(
      <>
        <Section id="a" title="A" tone="danger"><Row label="L1" labelId="l1">x</Row></Section>
        <Section id="b" title="B" description="desc"><Row label="L2" htmlFor="i" help="h" end><input id="i" /></Row><Row label="L3" wide>y</Row></Section>
      </>,
    );
    expect(screen.getByText('desc')).toBeInTheDocument();
    expect(screen.getByLabelText('L2')).toBeInTheDocument();
    expect(document.querySelector('#a .card')!.className).toContain('border-danger/30');
  });

  test('SettingsNav follows the visible section and scrolls the chip into view', () => {
    let cb: IntersectionObserverCallback = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class { constructor(c: IntersectionObserverCallback) { cb = c; } observe() {} disconnect() { disconnect(); } });
    const sw = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return this.tagName === 'UL' ? 999 : 0; } });
    const scrollTo = vi.fn();
    HTMLElement.prototype.scrollTo = scrollTo as never;
    const { unmount } = render(<><SettingsNav nl={false} /><div id="profiel" /><div id="lumen" /><div id="wegen" /></>);
    const el = (id: string) => document.getElementById(id)!;
    act(() => cb([
      { isIntersecting: false, target: el('profiel'), boundingClientRect: { top: 0 } },
      { isIntersecting: true, target: el('lumen'), boundingClientRect: { top: 200 } },
      { isIntersecting: true, target: el('wegen'), boundingClientRect: { top: 100 } },
    ] as never, {} as never));
    expect(screen.getByRole('link', { name: 'Weighing' })).toHaveAttribute('aria-current', 'true');
    expect(scrollTo).toHaveBeenCalled();
    act(() => cb([], {} as never));
    fireEvent.click(screen.getByRole('link', { name: 'Account' }));
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('aria-current', 'true');
    unmount();
    expect(disconnect).toHaveBeenCalled();
    if (sw) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', sw); else delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;
    vi.unstubAllGlobals();
  });

  test('SettingsNav in Dutch with a list that fits', () => {
    render(<SettingsNav nl />);
    expect(screen.getByRole('navigation', { name: 'Secties' })).toBeInTheDocument();
  });
});

describe('SettingsForm', () => {
  test('autosaves after a change, shows saving, saved, then idle', async () => {
    vi.useFakeTimers();
    form();
    fireEvent.change(screen.getByLabelText(en.sName), { target: { value: 'Bea' } });
    expect(status()).toHaveTextContent('Saving…');
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(acts.saveSettings).toHaveBeenCalledTimes(1);
    expect(acts.saveSettings.mock.calls[0][1].get('display_name')).toBe('Bea');
    expect(status()).toHaveTextContent('Saved');
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(status()).toBeNull();
  });

  test('blur flushes a pending save; blur without changes does nothing', async () => {
    form();
    fireEvent.blur(screen.getByLabelText(en.sName));
    expect(acts.saveSettings).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(en.sName), { target: { value: 'C' } });
    fireEvent.blur(screen.getByLabelText(en.sName));
    await waitFor(() => expect(acts.saveSettings).toHaveBeenCalledTimes(1));
  });

  test('server error shows with retry; retry saves', async () => {
    acts.saveSettings.mockResolvedValueOnce({ error: 'Server says no' });
    form();
    submit();
    expect(await screen.findByText('Server says no')).toBeInTheDocument();
    /* A second action in one test never settles under React's act() environment (fine in a real browser),
       so this only checks that retry sends again. */
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(acts.saveSettings).toHaveBeenCalledTimes(2));
  });

  test('an answer with neither info nor error leaves the status', async () => {
    acts.saveSettings.mockResolvedValueOnce({});
    form();
    submit();
    await waitFor(() => expect(acts.saveSettings).toHaveBeenCalled());
    await act(async () => {});
    expect(status()).toHaveTextContent('Saving…');
  });

  test('client checks: batch format, empty, too small, too big, step is fine', async () => {
    form();
    const fmt = screen.getByLabelText(en.sBatchFmt);
    fireEvent.change(fmt, { target: { value: 'B-' } });
    expect(fmt).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('—')).toBeInTheDocument();
    submit();
    expect(status()).toHaveTextContent(en.errBatch);
    fireEvent.change(fmt, { target: { value: 'B-{NNN}' } });
    fireEvent.change(screen.getByLabelText(en.sSolvent), { target: { value: '' } });
    submit();
    expect(status()).toHaveTextContent(`“${en.sSolvent}” can’t be empty.`);
    fireEvent.change(screen.getByLabelText(en.sSolvent), { target: { value: 'DPG' } });
    fireEvent.change(screen.getByLabelText(en.sDrops), { target: { value: '2' } });
    submit();
    expect(status()).toHaveTextContent('must be at least 5');
    fireEvent.change(screen.getByLabelText(en.sDrops), { target: { value: '99' } });
    submit();
    expect(status()).toHaveTextContent('can be at most 60');
    fireEvent.change(screen.getByLabelText(en.sDrops), { target: { value: '20.3' } });
    fireEvent.change(screen.getByLabelText('Percentage of concentration 1'), { target: { value: '0.1' } });
    submit();
    expect(status()).toHaveTextContent('“Percentage of concentration 1” must be at least 0.5.');
    fireEvent.change(screen.getByLabelText('Percentage of concentration 1'), { target: { value: '10' } });
    submit();
    await waitFor(() => expect(acts.saveSettings).toHaveBeenCalled());
  });

  test('a value the browser rejects for another reason', () => {
    form();
    const input = screen.getByLabelText(en.sSolvent) as HTMLInputElement;
    Object.defineProperty(input, 'validity', { configurable: true, value: { valid: false, typeMismatch: true } });
    submit();
    expect(status()).toHaveTextContent('isn’t a valid value');
  });

  test('Dutch messages', () => {
    form({ locale: 'nl' }, { level: '', emailReady: false });
    expect(screen.getByRole('option', { name: nlL.sLevelNone })).toBeInTheDocument();
    expect(screen.queryByText('Dagelijkse e-mail')).toBeNull();
    expect(screen.getByLabelText('0,001 g')).toBeInTheDocument();
    const drops = screen.getByLabelText(nlL.sDrops);
    fireEvent.change(drops, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(nlL.sSolvent), { target: { value: '' } });
    submit();
    expect(status()).toHaveTextContent(`„${nlL.sSolvent}” mag niet leeg zijn.`);
    fireEvent.change(screen.getByLabelText(nlL.sSolvent), { target: { value: 'x' } });
    fireEvent.change(drops, { target: { value: '1' } });
    submit();
    expect(status()).toHaveTextContent('moet minstens 5 zijn');
    fireEvent.change(drops, { target: { value: '100' } });
    submit();
    expect(status()).toHaveTextContent('mag hoogstens 60 zijn');
    Object.defineProperty(drops, 'validity', { configurable: true, value: { valid: false, badInput: true } });
    submit();
    expect(status()).toHaveTextContent('is geen geldige waarde');
    fireEvent.click(screen.getByRole('button', { name: 'Opnieuw' }));
    expect(screen.getByText('1 dag vooraf')).toBeInTheDocument();
    expect(screen.getByText('Pas als hij klaar is')).toBeInTheDocument();
  });

  test('a field without a label is named by aria-label or name', () => {
    form();
    const input = screen.getByLabelText(en.sName) as HTMLInputElement;
    input.id = '';
    Object.defineProperty(input, 'validity', { configurable: true, value: { valid: false, valueMissing: true } });
    submit();
    expect(status()).toHaveTextContent('“display_name” can’t be empty.');
  });

  test('the glass slider previews the strength and shows the percentage', () => {
    form({ locale: 'en' });
    const slider = screen.getByLabelText('Glass strength') as HTMLInputElement;
    expect(slider.value).toBe('65');
    fireEvent.change(slider, { target: { value: '30' } });
    expect(document.documentElement.style.getPropertyValue('--glass-k')).toBe('0.3');
    expect(slider).toHaveAttribute('aria-valuetext', '30%');
    expect(document.querySelector('output')).toHaveTextContent('30%');
    document.documentElement.style.removeProperty('--glass-k');
  });

  test('previews appearance choices right away', () => {
    form({ locale: 'en', theme: 'dark' });
    fireEvent.click(screen.getByLabelText('Liquid glass'));
    expect(document.documentElement.dataset.look).toBe('liquid');
    fireEvent.click(screen.getByLabelText('Classic'));
    fireEvent.click(screen.getByLabelText(en.themeLight));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByLabelText('Automatic'));
    fireEvent.click(screen.getByLabelText(en.themeDark));
    fireEvent.click(screen.getByLabelText('Rose'));
    expect(document.documentElement.dataset.accent).toBe('rose');
    fireEvent.click(screen.getByLabelText('Compact'));
    expect(document.documentElement.dataset.density).toBe('compact');
    fireEvent.click(screen.getByLabelText('0.001 g'));
  });

  test('concentrations: edit, remove, add up to the max, reset', async () => {
    const user = userEvent.setup();
    form();
    const name1 = screen.getByLabelText('Name of concentration 1');
    await user.clear(name1);
    await user.type(name1, 'Cologne');
    fireEvent.change(screen.getByLabelText('Percentage of concentration 1'), { target: { value: '5' } });
    await user.click(screen.getByRole('button', { name: 'Remove Cologne' }));
    for (let i = 0; i < 6; i++) await user.click(screen.getByRole('button', { name: 'Add concentration' }));
    expect(screen.getByRole('button', { name: 'Add concentration' })).toBeDisabled();
    expect(screen.getByText('At most 6.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove concentration 6' })).toBeInTheDocument();
    for (let i = 0; i < 6; i++) await user.click(screen.getAllByRole('button', { name: /^Remove / })[0]);
    expect(screen.getByText(/Without your own concentrations/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restore EDT, EDP and Extrait' }));
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(3);
  });

  test('Dutch concentrations', async () => {
    const user = userEvent.setup();
    form({ locale: 'nl' });
    for (let i = 0; i < 3; i++) await user.click(screen.getAllByRole('button', { name: /^Verwijder EDT|^Verwijder EDP|^Verwijder Extrait/ })[0]);
    expect(screen.getByText(/Zonder eigen concentraties/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Concentratie toevoegen' }));
    expect(screen.getByRole('button', { name: 'Verwijder concentratie 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('Naam van concentratie 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Percentage van concentratie 1')).toBeInTheDocument();
    for (let i = 0; i < 5; i++) await user.click(screen.getByRole('button', { name: 'Concentratie toevoegen' }));
    expect(screen.getByText('Hoogstens 6.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'EDT, EDP en Extrait terugzetten' }));
  });

  test('batch board: rename, hide, move, reset', async () => {
    const user = userEvent.setup();
    form();
    const up = (s: string) => screen.getByRole('button', { name: `${en.sBoardUp}: ${s}` });
    const down = (s: string) => screen.getByRole('button', { name: `${en.sBoardDown}: ${s}` });
    expect(up(en.bsPlanned)).toBeDisabled();
    expect(down(en.bsFinished)).toBeDisabled();
    await user.type(screen.getByLabelText(en.bsPlanned), 'Idea');
    const firstShow = screen.getAllByRole('checkbox', { name: en.sBoardShow })[0];
    await user.click(firstShow);
    expect(firstShow).not.toBeChecked();
    await user.click(down(en.bsPlanned));
    expect(screen.getAllByRole('textbox').some((t) => (t as HTMLInputElement).value === 'Idea')).toBe(true);
    await user.click(up(en.bsPlanned));
    await user.click(screen.getByRole('button', { name: en.sBoardReset }));
    expect((screen.getByLabelText(en.bsPlanned) as HTMLInputElement).value).toBe('');
  });

  test('collection module shows mixlab; calendar copy', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    form({}, { modules: { nose: false, collection: false, mixlab: false } });
    expect(screen.queryByLabelText(en.sMixlab)).toBeNull();
    fireEvent.click(screen.getByLabelText('Collection'));
    expect(screen.getByLabelText(en.sMixlab)).toBeInTheDocument();
    const cal = screen.getByLabelText(en.sCalendar) as HTMLInputElement;
    fireEvent.focus(cal);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })); });
    expect(writeText).toHaveBeenCalledWith('https://x.test/cal.ics');
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1700); });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    writeText.mockRejectedValueOnce(new Error('denied'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })); });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
  });

  test('Dutch copy button, saved and saving labels, defaults from layout', async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
    form({ locale: 'nl', low_stock_g: null as never, layout: { prefs: { defaultTargetG: 50, defaultBottleMl: null } } });
    expect((screen.getByLabelText(nlL.sLowStock) as HTMLInputElement).value).toBe('5');
    expect((screen.getByLabelText('Standaard batchgrootte') as HTMLInputElement).value).toBe('50');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Kopieer' })); });
    expect(screen.getByRole('button', { name: 'Gekopieerd' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(nlL.sName), { target: { value: 'X' } });
    expect(status()).toHaveTextContent('Bewaren…');
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(status()).toHaveTextContent('Bewaard');
  });

  test('a select that is invalid has no min or max', () => {
    form({ display_name: null });
    expect((screen.getByLabelText(en.sName) as HTMLInputElement).value).toBe('');
    const select = screen.getByLabelText(en.sIfra);
    Object.defineProperty(select, 'validity', { configurable: true, value: { valid: false, valueMissing: true } });
    submit();
    expect(status()).toHaveTextContent(`“${en.sIfra}” can’t be empty.`);
  });

  test('without a mail server there is no email switch, but an earlier choice is kept', () => {
    const off = form({}, { emailReady: false });
    expect(screen.queryByText('Daily email')).toBeNull();
    expect(document.querySelector('[name="notify_email"]')).toBeNull();
    off.unmount();
    form({ layout: { prefs: { notify: { email: true } } } }, { emailReady: false });
    expect(document.querySelector('[name="notify_email"]')).toHaveValue('on');
  });

  test('currency is a list that keeps a code you typed before', () => {
    form({ currency: 'BRL' });
    const select = screen.getByLabelText('Currency');
    expect(select).toHaveValue('BRL');
    expect(within(select).getByRole('option', { name: 'EUR' })).toBeInTheDocument();
  });
});

describe('AccountSettings', () => {
  const view = (nl = false) => render(<AccountSettings L={nl ? nlL : en} nl={nl} email="a@x.test" />);
  test('password saved shows a toast', async () => {
    const user = userEvent.setup();
    view();
    expect(screen.getByText('a@x.test')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Download JSON/ })).toHaveAttribute('href', '/api/export');
    await user.type(screen.getByLabelText(en.sPassword), 'longpassword');
    await user.click(screen.getByRole('button', { name: en.save }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Password changed', tone: 'ok' }));
  });
  test('password error shows in the row', async () => {
    const user = userEvent.setup();
    acts.updatePassword.mockResolvedValueOnce({ error: 'Too weak' });
    view();
    await user.type(screen.getByLabelText(en.sPassword), 'longpassword');
    await user.click(screen.getByRole('button', { name: en.save }));
    expect(await screen.findByText('Too weak')).toBeInTheDocument();
  });
  test('import ok and import error', async () => {
    const user = userEvent.setup();
    const { unmount } = view();
    await user.click(screen.getByText('Paste data'));
    fireEvent.change(screen.getByLabelText(en.sImport), { target: { value: '{}' } });
    await user.click(screen.getByRole('button', { name: en.importBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Imported', tone: 'ok' }));
    unmount();
    acts.importLegacy.mockResolvedValueOnce({ error: 'Bad JSON' });
    view();
    await user.click(screen.getByText('Paste data'));
    await user.click(screen.getByRole('button', { name: en.importBtn }));
    expect(await screen.findByText('Bad JSON')).toBeInTheDocument();
  });
  test('delete needs the word, then shows the server error', async () => {
    const user = userEvent.setup();
    view();
    const del = screen.getByRole('button', { name: en.deleteBtn });
    expect(del).toBeDisabled();
    await user.type(screen.getByLabelText(en.sDelete), en.deleteWord);
    await user.click(del);
    expect(await screen.findByText('Nope')).toBeInTheDocument();
  });
  test('Dutch labels', () => {
    view(true);
    expect(screen.getByText('Gegevens plakken')).toBeInTheDocument();
    expect(screen.getByText(/Al je formules/)).toBeInTheDocument();
  });
});
