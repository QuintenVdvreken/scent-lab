'use client';

import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { login, signup, forgot, startOAuth, completeOAuth, type FormState } from '@/app/actions/auth';
import { LEVELS, INTENTS, LEVEL_LABEL, LEVEL_DESC, INTENT_LABEL } from '@/lib/experience';
import { Button, ButtonLink, ErrorSummary, Field, Input, Notice, cx, describedBy } from '@/components/ui';

type L = Record<string, string>;
type Errs = { email?: string; password?: string };
type Mode = 'login' | 'signup' | 'forgot';
type Social = 'google' | 'apple';

const SOCIAL: Social[] = ['google', 'apple'];
const EMAIL = /^\S+@\S+\.\S+$/;
const emailError = (value: string, L: L) => (EMAIL.test(value.trim()) ? undefined : L.errEmail);
const passwordError = (value: string, L: L) => (value.length >= 8 ? undefined : L.errPassword);
const filled = (errors: Errs) => Object.fromEntries(Object.entries(errors).filter(([, value]) => Boolean(value)));

function GoogleIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" className="size-[18px] shrink-0">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className="size-[18px] shrink-0">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702z" />
    </svg>
  );
}

function SocialButtons({ L }: { L: L }) {
  const [busy, setBusy] = useState<Social | null>(null);
  const [error, setError] = useState('');
  const [, startTransition] = useTransition();
  const pollRef = useRef<number | null>(null);

  const clearPoll = () => {
    if (pollRef.current != null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; code?: string; next?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'SCENTLAB_OAUTH_ERROR') {
        clearPoll();
        setError(L.errOauth);
        setBusy(null);
        return;
      }
      if (data.type === 'SCENTLAB_OAUTH_CODE' && typeof data.code === 'string') {
        clearPoll();
        const res = await completeOAuth(data.code);
        if (res.error) {
          setError(res.error);
          setBusy(null);
          return;
        }
        const next =
          typeof data.next === 'string' && data.next.startsWith('/') && !data.next.startsWith('//') && !data.next.includes('\\')
            ? data.next
            : '/app';
        window.location.assign(next);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearPoll();
      window.removeEventListener('message', onMessage);
    };
  }, [L.errOauth]);

  const go = (provider: Social) => {
    const inIframe = typeof window !== 'undefined' && window.self !== window.top;
    let popup: Window | null = null;
    if (inIframe) {
      popup = window.open('about:blank', 'scentlab_oauth', 'width=520,height=680,resizable=yes,scrollbars=yes');
      if (!popup) {
        setError(L.oauthPopupBlocked ?? L.errOauth);
        return;
      }
    }

    setBusy(provider);
    setError('');
    startTransition(async () => {
      const result = await startOAuth(provider, inIframe);
      if (!result.url) {
        if (popup && !popup.closed) popup.close();
        setError(result.error ?? L.oauthFail);
        setBusy(null);
        return;
      }

      if (inIframe && popup) {
        popup.location.replace(result.url);
        clearPoll();
        pollRef.current = window.setInterval(() => {
          if (popup && popup.closed) {
            clearPoll();
            setBusy(null);
          }
        }, 600);
        return;
      }

      window.location.href = result.url;
    });
  };

  return (
    <>
      <div className="grid gap-2.5">
        {SOCIAL.map((provider) => (
          <button
            key={provider}
            type="button"
            className="flex h-[46px] w-full items-center justify-center gap-2.5 rounded-card border border-line bg-solid text-[15px] font-medium transition-[background,box-shadow,transform] hover:bg-fill hover:shadow-soft active:scale-[.99] disabled:pointer-events-none disabled:opacity-70"
            onClick={() => go(provider)}
            aria-busy={busy === provider}
            disabled={Boolean(busy)}
          >
            {provider === 'google' ? <GoogleIcon /> : <AppleIcon />}
            {busy === provider ? L.loading : provider === 'google' ? L.oauthGoogle : L.oauthApple}
          </button>
        ))}
      </div>
      <div className="my-4 flex items-center gap-3 text-[12px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        <span>{L.orLabel}</span>
      </div>
      {error && (
        <Notice tone="bad" role="alert">
          {error}
        </Notice>
      )}
    </>
  );
}

/* Stappen voor het aanmaken van een account. De velden blijven in het formulier staan,
   zodat één keer versturen alles meeneemt wat de bezoeker onderweg invulde. */
function SignupSteps({ step, L }: { step: number; L: L }) {
  const labels = [L.authStepName, L.authStepAccess, L.authStepAbout];
  return (
    <ol className="mb-5 flex list-none flex-wrap gap-1.5 p-0" aria-label={L.authStepsLabel}>
      {labels.map((label, index) => (
        <li
          key={label}
          className={cx(
            'flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-[12px]',
            index === step ? 'bg-tint font-semibold text-accent-ink' : index < step ? 'text-ink' : 'bg-fill text-muted',
          )}
          aria-current={index === step ? 'step' : undefined}
        >
          <b
            className={cx(
              'grid size-[18px] shrink-0 place-items-center rounded-full text-[11px] font-semibold',
              index === step ? 'bg-accent text-white' : index < step ? 'bg-success/18 text-success' : 'bg-solid text-muted',
            )}
            aria-hidden="true"
          >
            {index < step ? '✓' : index + 1}
          </b>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

export default function AuthForm({ mode, L, notice }: { mode: Mode; L: L; notice?: string }) {
  if (mode === 'signup') return <SignupForm L={L} />;
  return <CredentialForm mode={mode} L={L} notice={notice} />;
}

function SignupForm({ L }: { L: L }) {
  /* De actie wordt met de hand aangeroepen: met <form action> zou de klik die de laatste
     stap opent meteen het formulier versturen dat op dat moment verschijnt. */
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errs, setErrs] = useState<Errs>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    } // geen toetsenbord bij het openen
    if (step === 0) nameRef.current?.focus();
    else if (step === 1) emailRef.current?.focus();
  }, [step]);

  const send = (data: FormData) =>
    startTransition(async () => {
      const result = await signup({}, data);
      setState(result);
      if (result.error) setStep(1);
    });

  const checkAccess = (): Errs => ({ email: emailError(email, L), password: passwordError(password, L) });

  const next = () => {
    if (step === 0) {
      setStep(1);
      return;
    }
    const errors = checkAccess();
    setErrs(errors);
    if (errors.email || errors.password) {
      (errors.email ? emailRef : pwRef).current?.focus();
      return;
    }
    setStep(2);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors = checkAccess();
    if (errors.email || errors.password) {
      setErrs(errors);
      setStep(1);
      setTimeout(() => (errors.email ? emailRef : pwRef).current?.focus(), 0);
      return;
    }
    if (step < 2) {
      next();
      return;
    }
    send(new FormData(event.currentTarget));
  };

  /* Overslaan op de laatste stap: dezelfde gegevens, zonder niveau en doel. */
  const skip = () => {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    data.set('skip', '1');
    send(data);
  };

  if (state.info) {
    return (
      <>
        <h2>{L.authCheckTitle}</h2>
        <p className="mt-1.5 mb-5 text-[15px] text-muted">{state.info}</p>
        <div className="mb-4 grid gap-1.5 rounded-[14px] border border-success/30 bg-success/10 p-4">
          <strong>{L.authCheckTitle}</strong>
          <p className="m-0 text-[13px] text-muted">{L.authData}</p>
        </div>
        <ButtonLink href="/login" variant="primary" className="h-[46px] w-full rounded-card text-base font-semibold">
          {L.loginBtn}
        </ButtonLink>
      </>
    );
  }

  const titles: [string, string][] = [
    [L.authSignupTitle, L.authSignupSub],
    [L.authAccessTitle, L.authAccessSub],
    [L.authAboutTitle, L.authAboutSub],
  ];

  return (
    <>
      <h2 className="text-[1.5rem] tracking-[-.022em]">{titles[step][0]}</h2>
      <p className="mt-1.5 mb-5 text-[15px] text-muted">{titles[step][1]}</p>
      <SignupSteps step={step} L={L} />

      {step === 0 && <SocialButtons L={L} />}
      {state.error && (
        <Notice tone="bad" role="alert">
          {state.error}
        </Notice>
      )}

      <form ref={formRef} onSubmit={submit} noValidate>
        <Field label={L.authName} htmlFor="name" help={L.authNameHelp} hidden={step !== 0} className="[&_input]:h-11 [&_input]:rounded-[11px] [&_input]:text-base">
          <Input
            ref={nameRef}
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            maxLength={80}
            placeholder={L.authNamePh}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        <Field label={L.email} htmlFor="email" error={errs.email} hidden={step !== 1} className="[&_input]:h-11 [&_input]:rounded-[11px] [&_input]:text-base">
          <Input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            aria-invalid={Boolean(errs.email)}
            aria-describedby={describedBy('email', undefined, errs.email)}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (errs.email && !emailError(event.target.value, L)) setErrs((current) => ({ ...current, email: undefined }));
            }}
            onBlur={() => setErrs((current) => ({ ...current, email: emailError(email, L) }))}
          />
        </Field>

        <Field label={L.password} htmlFor="password" help={L.errPassword} error={errs.password} hidden={step !== 1} className="[&_input]:h-11 [&_input]:rounded-[11px] [&_input]:text-base">
          <div className="relative">
            <Input
              ref={pwRef}
              id="password"
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              aria-invalid={Boolean(errs.password)}
              aria-describedby={describedBy('password', L.errPassword, errs.password)}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errs.password && !passwordError(event.target.value, L)) setErrs((current) => ({ ...current, password: undefined }));
              }}
              onBlur={() => setErrs((current) => ({ ...current, password: passwordError(password, L) }))}
              className="pr-[84px]"
            />
            <button
              type="button"
              className="absolute top-1.5 right-1.5 h-8 rounded-control px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-fill hover:text-ink"
              onClick={() => setShow((value) => !value)}
              aria-pressed={show}
              aria-label={show ? L.authHidePw : L.authShowPw}
            >
              {show ? L.authHide : L.authShow}
            </button>
          </div>
        </Field>

        <div hidden={step !== 2}>
          <fieldset className="mt-5 border-0 p-0">
            <legend className="mb-2.5 text-[13px] font-semibold">{L.authLevel}</legend>
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
              {LEVELS.map((level) => (
                <label className="relative block h-full cursor-pointer" key={level}>
                  <input type="radio" name="experience" value={level} className="peer sr-only" />
                  <span className="block h-full rounded-card border border-line bg-fill px-3 py-2.5 transition-[border-color,background,box-shadow] hover:border-accent/40 peer-checked:border-accent peer-checked:bg-tint peer-checked:ring-2 peer-checked:ring-accent/20 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent/45">
                    <b className="block text-[13px] font-semibold">{L[LEVEL_LABEL[level]]}</b>
                    <small className="mt-0.5 block text-[11px] leading-snug text-muted">{L[LEVEL_DESC[level]]}</small>
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-muted">{L.authLevelHelp}</p>
          </fieldset>

          <fieldset className="mt-5 border-0 p-0">
            <legend className="mb-2.5 text-[13px] font-semibold">{L.authIntent}</legend>
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
              {INTENTS.map((intent) => (
                <label className="relative block cursor-pointer" key={intent}>
                  <input type="radio" name="intent" value={intent} className="peer sr-only" />
                  <span className="flex min-h-11 items-center rounded-card border border-line bg-fill px-3 py-2 text-[13px] transition-[border-color,background,box-shadow] hover:border-accent/40 peer-checked:border-accent peer-checked:bg-tint peer-checked:ring-2 peer-checked:ring-accent/20 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent/45">
                    <b className="font-semibold">{L[INTENT_LABEL[intent]]}</b>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {step < 2 ? (
          <button
            type="button"
            className="mt-2 h-[46px] w-full rounded-card bg-accent text-base font-semibold text-on-accent transition-[filter,transform] hover:brightness-110 active:scale-[.99]"
            onClick={(event) => {
              event.preventDefault();
              next();
            }}
          >
            {L.authNext}
          </button>
        ) : (
          <button
            className="mt-2 h-[46px] w-full rounded-card bg-accent text-base font-semibold text-on-accent transition-[filter,transform] hover:brightness-110 active:scale-[.99] disabled:pointer-events-none disabled:opacity-40"
            aria-busy={pending}
          >
            {pending ? L.loading : L.signupBtn}
          </button>
        )}

        <div className="mt-2 flex items-center justify-between gap-3">
          {step > 0 ? (
            <Button
              variant="quiet"
              className="h-8 px-2 text-muted"
              onClick={(event) => {
                event.preventDefault();
                setStep(step - 1);
              }}
            >
              {L.authBackStep}
            </Button>
          ) : (
            <span />
          )}
          {step === 0 && (
            <Button
              variant="quiet"
              className="h-8 px-2 text-muted"
              onClick={(event) => {
                event.preventDefault();
                setStep(1);
              }}
            >
              {L.authSkip}
            </Button>
          )}
          {step === 2 && (
            <Button variant="quiet" className="h-8 px-2 text-muted" onClick={skip} disabled={pending}>
              {L.authSkip}
            </Button>
          )}
        </div>
      </form>

      {step === 2 && <p className="mt-4 text-[12px] leading-relaxed text-muted">{L.authSkipHint}</p>}
      {step < 2 && (
        <p className="mt-4 text-[12px] leading-relaxed text-muted">
          {L.authNoCard} {L.authData}
        </p>
      )}
      <p className="mt-5 flex flex-wrap justify-center gap-1.5 text-[13px] text-muted">
        {L.haveAccount} <Link href="/login">{L.loginBtn}</Link>
      </p>
    </>
  );
}

function CredentialForm({ mode, L, notice }: { mode: 'login' | 'forgot'; L: L; notice?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'login' ? login : forgot, {});
  const [errs, setErrs] = useState<Errs>({});
  const [show, setShow] = useState(false);
  const summary = useRef<HTMLDivElement>(null);

  const copy = {
    login: { title: L.authLoginTitle, sub: L.authLoginSub, button: L.loginBtn },
    forgot: { title: L.forgotTitle, sub: L.authForgotSub, button: L.forgotBtn },
  }[mode];

  const check = (field: 'email' | 'password', value: string) =>
    field === 'email' ? emailError(value, L) : passwordError(value, L);

  const validateOnChange = (field: 'email' | 'password') => (event: React.ChangeEvent<HTMLInputElement>) => {
    if (errs[field] && !check(field, event.target.value)) setErrs((current) => ({ ...current, [field]: undefined }));
  };
  const validateOnBlur = (field: 'email' | 'password') => (event: React.FocusEvent<HTMLInputElement>) =>
    setErrs((current) => ({ ...current, [field]: check(field, event.target.value) }));

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const next: Errs = {
      email: check('email', String(data.get('email') ?? '')),
      password: mode === 'forgot' ? undefined : check('password', String(data.get('password') ?? '')),
    };
    setErrs(next);
    if (next.email || next.password) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    }
  };

  const errors = filled(errs);

  return (
    <>
      <h2 className="text-[1.5rem] tracking-[-.022em]">{copy.title}</h2>
      <p className="mt-1.5 mb-5 text-[15px] text-muted">{copy.sub}</p>
      {mode === 'login' && <SocialButtons L={L} />}
      {notice && (
        <Notice tone="bad" role="alert">
          {notice}
        </Notice>
      )}
      <ErrorSummary ref={summary} title={L.summaryTitle} errors={errors} />
      {state.error && (
        <Notice tone="bad" role="alert">
          {state.error}
        </Notice>
      )}
      <form action={action} onSubmit={submit} noValidate>
        <Field label={L.email} htmlFor="email" error={errs.email} className="[&_input]:h-11 [&_input]:rounded-[11px] [&_input]:text-base">
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            aria-invalid={Boolean(errs.email)}
            aria-describedby={describedBy('email', undefined, errs.email)}
            onChange={validateOnChange('email')}
            onBlur={validateOnBlur('email')}
          />
        </Field>

        {mode === 'login' && (
          <Field
            label={L.password}
            htmlFor="password"
            error={errs.password}
            action={<Link href="/forgot" className="text-[12px]">{L.forgotLink}</Link>}
            className="[&_input]:h-11 [&_input]:rounded-[11px] [&_input]:text-base"
          >
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                aria-invalid={Boolean(errs.password)}
                aria-describedby={describedBy('password', undefined, errs.password)}
                onChange={validateOnChange('password')}
                onBlur={validateOnBlur('password')}
                className="pr-[84px]"
              />
              <button
                type="button"
                className="absolute top-1.5 right-1.5 h-8 rounded-control px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-fill hover:text-ink"
                onClick={() => setShow((value) => !value)}
                aria-pressed={show}
                aria-label={show ? L.authHidePw : L.authShowPw}
              >
                {show ? L.authHide : L.authShow}
              </button>
            </div>
          </Field>
        )}

        <button
          className="mt-2 h-[46px] w-full rounded-card bg-accent text-base font-semibold text-on-accent transition-[filter,transform] hover:brightness-110 active:scale-[.99] disabled:pointer-events-none disabled:opacity-40"
          aria-busy={pending}
        >
          {pending ? L.loading : copy.button}
        </button>
      </form>
      <p className="mt-5 flex flex-wrap justify-center gap-1.5 text-[13px] text-muted">
        {mode === 'login' ? (
          <>
            {L.noAccount} <Link href="/signup">{L.signupBtn}</Link>
          </>
        ) : (
          <Link href="/login">{L.loginBtn}</Link>
        )}
      </p>
    </>
  );
}
