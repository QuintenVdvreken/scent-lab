// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const auth = vi.hoisted(() => ({
  login: vi.fn(async (_s: unknown, _d: FormData): Promise<Any> => ({})),
  signup: vi.fn(async (_s: unknown, _d: FormData): Promise<Any> => ({})),
  forgot: vi.fn(async (_s: unknown, _d: FormData): Promise<Any> => ({})),
  resetPassword: vi.fn(async (_s: unknown, _d: FormData): Promise<Any> => ({})),
  resendConfirmation: vi.fn(async (_e: string): Promise<Any> => ({ info: 'Sent again' })),
  startOAuth: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ url: 'https://accounts.example/o' })),
  completeOAuth: vi.fn(async (_c: string): Promise<Any> => ({})),
}));
vi.mock('@/app/actions/auth', () => auth);

import AuthForm from '@/components/auth/AuthForm';

/* Every label reads as its own key, so the tests stay short. */
const L = new Proxy({} as Record<string, string>, { get: (_t, k) => String(k) });

const loc = window.location;
const assign = vi.fn();
let hrefSet: string | null = null;
beforeEach(() => {
  assign.mockReset();
  hrefSet = null;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      origin: loc.origin,
      assign,
      get href() {
        return loc.href;
      },
      set href(v: string) {
        hrefSet = v;
      },
    },
  });
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: loc });
  Object.defineProperty(window, 'top', { configurable: true, value: window });
});

const field = (name: string) => screen.getByLabelText(name, { selector: 'input' }) as HTMLInputElement;
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
const message = (data: unknown, origin = loc.origin) => act(async () => void window.dispatchEvent(new MessageEvent('message', { data, origin })));

describe('AuthForm: log in', () => {
  test('checks the fields before sending and focuses the first error', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="login" L={L} />);
    expect(screen.getByRole('heading', { name: 'authLoginTitle' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'forgotLink' })).toHaveAttribute('href', '/forgot');
    expect(screen.getByRole('link', { name: 'signupBtn' })).toHaveAttribute('href', '/signup');
    await user.click(screen.getByRole('button', { name: 'loginBtn' }));
    expect(screen.getByText('errEmail')).toBeInTheDocument();
    expect(screen.getByText('errPasswordRequired')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(field('email')));
    expect(auth.login).not.toHaveBeenCalled();

    /* Errors clear while you fix them. */
    await user.type(field('email'), 'a@b');
    expect(screen.getByText('errEmail')).toBeInTheDocument();
    await user.type(field('email'), '.be');
    expect(screen.queryByText('errEmail')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'loginBtn' }));
    await waitFor(() => expect(document.activeElement).toBe(field('password')));
    await user.type(field('password'), 'x');
    expect(screen.queryByText('errPasswordRequired')).toBeNull();
    await user.type(field('password'), 'y');
  });

  test('checks the e-mail address when you leave it, not while it is empty', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="login" L={L} />);
    await user.click(field('email'));
    await user.tab();
    expect(screen.queryByText('errEmail')).toBeNull();
    await user.type(field('email'), 'nope');
    await user.tab();
    expect(screen.getByText('errEmail')).toBeInTheDocument();
    await user.type(field('email'), 'x');
    expect(screen.getByText('errEmail')).toBeInTheDocument();
  });

  test('shows and hides the password', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="login" L={L} />);
    expect(field('password')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'authShowPw' }));
    expect(field('password')).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'authHidePw' })).toHaveTextContent('authHide');
  });

  test('sends the form with the page to return to and shows the server error', async () => {
    const user = userEvent.setup();
    const d = deferred<Any>();
    auth.login.mockImplementation(() => d.promise);
    render(<AuthForm mode="login" L={L} next="/app/batches" />);
    await user.type(field('email'), 'a@b.be');
    await user.type(field('password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'loginBtn' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled());
    const data = auth.login.mock.calls[0][1] as FormData;
    expect(data.get('next')).toBe('/app/batches');
    expect(data.get('email')).toBe('a@b.be');
    await act(async () => d.resolve({ error: 'Wrong password' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong password');
    /* What you typed stays. */
    expect(field('email')).toHaveValue('a@b.be');
  });

  test('an unconfirmed account can ask for the mail again', async () => {
    const user = userEvent.setup();
    auth.login.mockResolvedValue({ error: 'Not confirmed', unconfirmed: true });
    const d = deferred<Any>();
    auth.resendConfirmation.mockImplementation(() => d.promise);
    render(<AuthForm mode="login" L={L} />);
    await user.type(field('email'), 'a@b.be');
    await user.type(field('password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'loginBtn' }));
    await user.click(await screen.findByRole('button', { name: 'authResend' }));
    expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled();
    expect(auth.resendConfirmation).toHaveBeenCalledWith('a@b.be');
    await act(async () => d.resolve({ info: 'Sent again' }));
    expect(screen.getByRole('status')).toHaveTextContent('Sent again');
    expect(screen.queryByRole('button', { name: 'authResend' })).toBeNull();
  });

  test('a failed resend shows its error instead', async () => {
    const user = userEvent.setup();
    auth.login.mockResolvedValue({ error: 'Not confirmed', unconfirmed: true });
    auth.resendConfirmation.mockResolvedValue({ error: 'Too many' });
    render(<AuthForm mode="login" L={L} />);
    await user.type(field('email'), 'a@b.be');
    await user.type(field('password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'loginBtn' }));
    await user.click(await screen.findByRole('button', { name: 'authResend' }));
    expect(await screen.findByText('Too many')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'authResend' })).toBeNull();
  });

  test('shows a notice from the previous page', () => {
    render(<AuthForm mode="login" L={L} notice="Link expired" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Link expired');
  });
});

describe('AuthForm: Google', () => {
  test('goes to Google in the same window', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="login" L={L} next="/app/x" />);
    await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
    await waitFor(() => expect(hrefSet).toBe('https://accounts.example/o'));
    expect(auth.startOAuth).toHaveBeenCalledWith('google', false, '/app/x');
  });

  test('shows why Google could not start', async () => {
    const user = userEvent.setup();
    auth.startOAuth.mockResolvedValueOnce({ error: 'Provider off' }).mockResolvedValueOnce({});
    render(<AuthForm mode="login" L={L} />);
    await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
    expect(await screen.findByText('Provider off')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
    expect(await screen.findByText('oauthFail')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'oauthGoogle' })).not.toBeDisabled();
  });

  describe('inside a frame', () => {
    const popup = { closed: false, close: vi.fn(), location: { replace: vi.fn() } };
    beforeEach(() => {
      Object.defineProperty(window, 'top', { configurable: true, value: {} });
      popup.closed = false;
      popup.close.mockReset();
      popup.location.replace.mockReset();
    });

    test('a blocked popup is reported', async () => {
      const user = userEvent.setup();
      vi.spyOn(window, 'open').mockReturnValue(null);
      render(<AuthForm mode="login" L={L} />);
      await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
      expect(screen.getByText('oauthPopupBlocked')).toBeInTheDocument();
      expect(auth.startOAuth).not.toHaveBeenCalled();
    });

    test('opens Google in a popup and waits until it closes', async () => {
      const user = userEvent.setup();
      vi.spyOn(window, 'open').mockReturnValue(popup as Any);
      render(<AuthForm mode="login" L={L} />);
      await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
      await waitFor(() => expect(popup.location.replace).toHaveBeenCalledWith('https://accounts.example/o'));
      expect(auth.startOAuth).toHaveBeenCalledWith('google', true, undefined);
      expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled();
      await act(() => new Promise((r) => setTimeout(r, 650)));
      expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled();
      popup.closed = true;
      await act(() => new Promise((r) => setTimeout(r, 650)));
      expect(screen.getByRole('button', { name: 'oauthGoogle' })).not.toBeDisabled();
    });

    test('closes the popup when Google could not start', async () => {
      const user = userEvent.setup();
      vi.spyOn(window, 'open').mockReturnValue(popup as Any);
      auth.startOAuth.mockResolvedValueOnce({ error: 'Nope' });
      render(<AuthForm mode="login" L={L} />);
      await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
      expect(await screen.findByText('Nope')).toBeInTheDocument();
      expect(popup.close).toHaveBeenCalled();
      popup.closed = true;
      auth.startOAuth.mockResolvedValueOnce({ error: 'Again' });
      await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
      expect(await screen.findByText('Again')).toBeInTheDocument();
      expect(popup.close).toHaveBeenCalledTimes(1);
    });

    test('the popup reports back with a code or an error', async () => {
      const user = userEvent.setup();
      vi.spyOn(window, 'open').mockReturnValue(popup as Any);
      const { unmount } = render(<AuthForm mode="login" L={L} />);
      await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
      await waitFor(() => expect(popup.location.replace).toHaveBeenCalled());

      /* Messages from elsewhere or without meaning are ignored. */
      await message({ type: 'SCENTLAB_OAUTH_ERROR' }, 'https://evil.example');
      await message(null);
      await message('text');
      await message({ type: 'SCENTLAB_OAUTH_CODE', code: 5 });
      await message({ type: 'OTHER' });
      expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled();

      await message({ type: 'SCENTLAB_OAUTH_ERROR' });
      expect(screen.getByText('errOauth')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'oauthGoogle' })).not.toBeDisabled();

      auth.completeOAuth.mockResolvedValueOnce({ error: 'Code used' });
      await message({ type: 'SCENTLAB_OAUTH_CODE', code: 'c1' });
      expect(screen.getByText('Code used')).toBeInTheDocument();

      for (const [next, to] of [
        ['/app/formulas', '/app/formulas'],
        ['//evil', '/app'],
        ['/a\\b', '/app'],
        ['https://x', '/app'],
        [undefined, '/app'],
      ] as const) {
        await message({ type: 'SCENTLAB_OAUTH_CODE', code: 'c2', next });
        expect(assign).toHaveBeenLastCalledWith(to);
      }
      expect(auth.completeOAuth).toHaveBeenCalledWith('c2');
      unmount();
    });
  });
});

describe('AuthForm: forgot password', () => {
  test('asks for a valid address, then confirms the mail was sent', async () => {
    const user = userEvent.setup();
    const d = deferred<Any>();
    auth.forgot.mockImplementation(() => d.promise);
    render(<AuthForm mode="forgot" L={L} />);
    expect(screen.getByRole('heading', { name: 'forgotTitle' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'forgotBtn' }));
    expect(screen.getByText('errEmail')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(field('email')));
    await user.type(field('email'), 'a@b');
    expect(screen.getByText('errEmail')).toBeInTheDocument();
    await user.type(field('email'), '.be');
    expect(screen.queryByText('errEmail')).toBeNull();
    await user.type(field('email'), 'x');
    await user.click(screen.getByRole('button', { name: 'forgotBtn' }));
    await act(async () => d.resolve({ info: 'Check your inbox' }));
    expect(screen.getByRole('heading', { name: 'authSentTitle' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Check your inbox');
    expect(screen.getByRole('link', { name: 'authBackToLogin' })).toHaveAttribute('href', '/login');
  });

  test('shows a server error', async () => {
    const user = userEvent.setup();
    auth.forgot.mockResolvedValue({ error: 'Rate limited' });
    render(<AuthForm mode="forgot" L={L} />);
    await user.type(field('email'), 'a@b.be');
    await user.click(screen.getByRole('button', { name: 'forgotBtn' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Rate limited');
  });
});

describe('AuthForm: new password', () => {
  test('an expired link asks for a new one', () => {
    render(<AuthForm mode="reset" L={L} expired />);
    expect(screen.getByRole('alert')).toHaveTextContent('authResetExpired');
    expect(screen.getByRole('link', { name: 'authResetAgain' })).toHaveAttribute('href', '/forgot');
  });

  test('checks the length and sends', async () => {
    const user = userEvent.setup();
    auth.resetPassword.mockResolvedValue({ error: 'Weak' });
    render(<AuthForm mode="reset" L={L} />);
    await user.click(screen.getByRole('button', { name: 'authResetBtn' }));
    expect(screen.getByText('errPassword')).toHaveClass('text-danger');
    await waitFor(() => expect(document.activeElement).toBe(field('authNewPassword')));
    await user.type(field('authNewPassword'), 'short');
    expect(screen.getByText('errPassword')).toHaveClass('text-danger');
    await user.type(field('authNewPassword'), 'enough');
    expect(screen.getByText('errPassword')).not.toHaveClass('text-danger');
    await user.click(screen.getByRole('button', { name: 'authResetBtn' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Weak');
  });

  test('a link that expired while typing', async () => {
    const user = userEvent.setup();
    auth.resetPassword.mockResolvedValue({ expired: true });
    render(<AuthForm mode="reset" L={L} />);
    await user.type(field('authNewPassword'), 'longenough');
    await user.click(screen.getByRole('button', { name: 'authResetBtn' }));
    expect(await screen.findByText('authResetExpired')).toBeInTheDocument();
  });
});

describe('AuthForm: sign up', () => {
  const fillAccount = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(field('authName'), 'Quinn');
    await user.type(field('email'), 'a@b.be');
    await user.type(field('password'), 'longenough');
  };

  test('signing up shows what you agree to, in Dutch too', () => {
    render(<AuthForm mode="signup" L={L} nl />);
    expect(screen.getByRole('link', { name: 'voorwaarden' })).toHaveAttribute('href', '/terms');
  });

  test('step one checks the account, step two asks about you', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="signup" L={L} />);
    expect(screen.getByRole('heading', { name: 'authSignupTitle' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'authStepsLabel' }).querySelector('[aria-current="step"]')).toHaveTextContent('authStepAccess');
    expect(screen.getByText('authNoCard authData')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'authNext' }));
    expect(screen.getByText('errEmail')).toBeInTheDocument();
    expect(screen.getByText('errPassword')).toHaveClass('text-danger');

    await user.type(field('email'), 'bad');
    await user.tab();
    await user.type(field('password'), 'short');
    await user.tab();
    expect(screen.getByText('errPassword')).toHaveClass('text-danger');
    await user.clear(field('email'));
    await user.type(field('email'), 'a@b.be');
    expect(screen.queryByText('errEmail')).toBeNull();
    await user.type(field('password'), 'er');
    expect(screen.getByText('errPassword')).toHaveClass('text-danger');
    await user.type(field('password'), 'more');
    expect(screen.getByText('errPassword')).not.toHaveClass('text-danger');
    await user.click(field('authName'));
    await user.tab();
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'authNext' }));

    expect(screen.getByRole('heading', { name: 'authAboutTitle' })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'authAboutTitle' }).parentElement));
    expect(screen.getByRole('list', { name: 'authStepsLabel' }).textContent).toContain('✓');
    expect(screen.queryByRole('button', { name: 'oauthGoogle' })).toBeNull();
    expect(screen.getByRole('link', { name: 'privacy statement' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByText('authSkipHint')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'authBackStep' }));
    expect(screen.getByRole('heading', { name: 'authSignupTitle' })).toBeInTheDocument();
    expect(field('email')).toHaveValue('a@b.be');
  });

  test('a password that is too short stops at step one', async () => {
    const user = userEvent.setup();
    render(<AuthForm mode="signup" L={L} />);
    await user.type(field('email'), 'a@b.be');
    await user.type(field('password'), 'short');
    await user.click(screen.getByRole('button', { name: 'authNext' }));
    await waitFor(() => expect(document.activeElement).toBe(field('password')));
  });

  test('creates the account with level and goal, then can resend the mail', async () => {
    const user = userEvent.setup();
    const d = deferred<Any>();
    auth.signup.mockImplementation(() => d.promise);
    render(<AuthForm mode="signup" L={L} />);
    await fillAccount(user);
    await user.click(screen.getByRole('button', { name: 'authNext' }));
    await user.click(screen.getByLabelText(/levelHobby|hobby/i, { selector: 'input' }));
    await user.click(screen.getAllByRole('radio', { hidden: true }).find((r) => (r as HTMLInputElement).name === 'intent')!);
    await user.click(screen.getByRole('button', { name: 'signupBtn' }));
    expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled();
    const data = auth.signup.mock.calls[0][1] as FormData;
    expect(data.get('name')).toBe('Quinn');
    expect(data.get('experience')).toBe('hobby');
    expect(data.get('intent')).toBeTruthy();
    expect(data.get('skip')).toBeNull();
    await act(async () => d.resolve({ info: 'Confirm your mail' }));
    expect(screen.getByRole('heading', { name: 'authCheckTitle' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Confirm your mail');
    expect(screen.getByRole('link', { name: 'loginBtn' })).toHaveAttribute('href', '/login');

    const r = deferred<Any>();
    auth.resendConfirmation.mockImplementation(() => r.promise);
    await user.click(screen.getByRole('button', { name: 'authResend' }));
    expect(screen.getByRole('button', { name: 'loading' })).toBeDisabled();
    expect(auth.resendConfirmation).toHaveBeenCalledWith('a@b.be');
    await act(async () => r.resolve({ info: 'Sent again' }));
    expect(screen.queryByRole('button', { name: 'authResend' })).toBeNull();
    expect(screen.getByText('Sent again')).toBeInTheDocument();
  });

  test('skipping sends without level and goal; an error goes back to step one', async () => {
    const user = userEvent.setup();
    auth.signup.mockResolvedValue({ error: 'Address taken' });
    render(<AuthForm mode="signup" L={L} />);
    await fillAccount(user);
    await user.click(screen.getByRole('button', { name: 'authNext' }));
    await user.click(screen.getByRole('button', { name: 'authSkip' }));
    expect((auth.signup.mock.calls[0][1] as FormData).get('skip')).toBe('1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Address taken');
    expect(screen.getByRole('heading', { name: 'authSignupTitle' })).toBeInTheDocument();
  });

  test('a Google error shows on step one', async () => {
    const user = userEvent.setup();
    auth.startOAuth.mockResolvedValue({ error: 'Google down' });
    render(<AuthForm mode="signup" L={L} />);
    await user.click(screen.getByRole('button', { name: 'oauthGoogle' }));
    expect(await screen.findByText('Google down')).toBeInTheDocument();
    await fillAccount(user);
    fireEvent.submit(field('email').form!);
    expect(screen.queryByText('Google down')).toBeNull();
  });
});
