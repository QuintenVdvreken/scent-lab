'use client';

import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  login,
  signup,
  forgot,
  resetPassword,
  resendConfirmation,
  startOAuth,
  completeOAuth,
  type FormState,
} from '@/app/actions/auth';
import { LEVELS, INTENTS, LEVEL_LABEL, LEVEL_DESC, INTENT_LABEL } from '@/lib/experience';
import { lText } from '@/lib/i18n/wp/l';
import { Button, ButtonLink, Field, Input, Notice, cx, describedBy } from '@/components/ui';

type L = Record<string, string>;
type Errs = { email?: string; password?: string };
type Mode = 'login' | 'signup' | 'forgot' | 'reset';

const EMAIL = /^\S+@\S+\.\S+$/;
const emailError = (value: string, L: L) => (EMAIL.test(value.trim()) ? undefined : L.errEmail);
/* Bij het kiezen van een wachtwoord geldt de minimumlengte, bij het inloggen alleen dat het is ingevuld. */
const newPasswordError = (value: string, L: L) => (value.length >= 8 ? undefined : L.errPassword);
const loginPasswordError = (value: string, L: L) => (value.length > 0 ? undefined : L.errPasswordRequired);
/* Focus naar het eerste veld met een fout, zodat je meteen kan verbeteren. */
const focusFirst = (errors: Errs, email: React.RefObject<HTMLInputElement | null>, password: React.RefObject<HTMLInputElement | null>) =>
  setTimeout(() => (errors.email ? email : password).current?.focus(), 0);

/* Eén plek voor meldingen boven het formulier: wat de server terugmeldt, anders een melding van
   de vorige pagina. Fouten in een veld staan alleen onder dat veld, niet nog eens in een samenvatting. */
function Alerts({
  error,
  info,
  notice,
  children,
}: {
  error?: string;
  info?: string;
  notice?: string;
  children?: React.ReactNode;
}) {
  if (error)
    return (
      <Notice tone="bad" role="alert">
        {error}
        {children}
      </Notice>
    );
  if (info)
    return (
      <Notice tone="ok" role="status">
        {info}
      </Notice>
    );
  if (notice)
    return (
      <Notice tone="bad" role="alert">
        {notice}
      </Notice>
    );
  return null;
}

function Heading({ title, sub }: { title: string; sub?: string }) {
  return (
    <>
      <h2 className={cx('text-[1.5rem] tracking-[-.022em]', !sub && 'mb-4')}>{title}</h2>
      {sub && <p className="mt-1.5 mb-5 text-[15px] text-muted">{sub}</p>}
    </>
  );
}

function SubmitButton({ pending, label, L }: { pending: boolean; label: string; L: L }) {
  return (
    <Button type="submit" variant="primary" className="mt-2 w-full" aria-busy={pending} disabled={pending}>
      {pending ? L.loading : label}
    </Button>
  );
}

function FooterLinks({ children }: { children: React.ReactNode }) {
  return <p className="mt-5 flex flex-wrap justify-center gap-1.5 text-[13px] text-muted">{children}</p>;
}

function PasswordInput({
  L,
  id = 'password',
  value,
  onChange,
  onBlur,
  error,
  help,
  autoComplete,
  inputRef,
}: {
  L: L;
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  help?: string;
  autoComplete: 'current-password' | 'new-password';
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        ref={inputRef}
        id={id}
        name="password"
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(id, help, error)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="pr-20"
      />
      <span className="absolute inset-y-0 right-[3px] flex items-center">
        <Button
          variant="quiet"
          size="sm"
          className="text-muted"
          onClick={() => setShow((current) => !current)}
          aria-pressed={show}
          aria-label={show ? L.authHidePw : L.authShowPw}
        >
          {show ? L.authHide : L.authShow}
        </Button>
      </span>
    </div>
  );
}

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

/* Google-knop. Fouten gaan naar de gedeelde meldingenplek van het formulier (onError). */
function SocialButtons({ L, next, onError }: { L: L; next?: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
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
        onError(L.errOauth);
        setBusy(false);
        return;
      }
      if (data.type === 'SCENTLAB_OAUTH_CODE' && typeof data.code === 'string') {
        clearPoll();
        const res = await completeOAuth(data.code);
        if (res.error) {
          onError(res.error);
          setBusy(false);
          return;
        }
        const target =
          typeof data.next === 'string' && data.next.startsWith('/') && !data.next.startsWith('//') && !data.next.includes('\\')
            ? data.next
            : '/app';
        window.location.assign(target);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearPoll();
      window.removeEventListener('message', onMessage);
    };
  }, [L.errOauth, onError]);

  const go = () => {
    /* Een klik loopt altijd in de browser, dus window bestaat. */
    const inIframe = window.self !== window.top;
    let popup: Window | null = null;
    if (inIframe) {
      popup = window.open('about:blank', 'scentlab_oauth', 'width=520,height=680,resizable=yes,scrollbars=yes');
      if (!popup) {
        onError(L.oauthPopupBlocked);
        return;
      }
    }

    setBusy(true);
    onError('');
    startTransition(async () => {
      const result = await startOAuth('google', inIframe, next);
      if (!result.url) {
        if (popup && !popup.closed) popup.close();
        onError(result.error ?? L.oauthFail);
        setBusy(false);
        return;
      }

      if (inIframe && popup) {
        popup.location.replace(result.url);
        clearPoll();
        pollRef.current = window.setInterval(() => {
          if (popup && popup.closed) {
            clearPoll();
            setBusy(false);
          }
        }, 600);
        return;
      }

      window.location.href = result.url;
    });
  };

  return (
    <>
      <Button variant="secondary" className="w-full" onClick={go} aria-busy={busy} disabled={busy}>
        <GoogleIcon />
        {busy ? L.loading : L.oauthGoogle}
      </Button>
      <div className="my-4 flex items-center gap-3 text-[12px] text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        <span>{L.orLabel}</span>
      </div>
    </>
  );
}

interface AuthFormProps {
  nl?: boolean;
  mode: Mode;
  L: L;
  /** Melding van de vorige stap, bv. een mislukte Google-login of een verlopen link. */
  notice?: string;
  /** Pagina binnen de app om na het inloggen naartoe te gaan. */
  next?: string;
  /** Resetpagina zonder geldige sessie uit de resetlink. */
  expired?: boolean;
}

export default function AuthForm({ mode, L, nl = false, notice, next, expired = false }: AuthFormProps) {
  if (mode === 'signup') return <SignupForm L={L} nl={nl} />;
  if (mode === 'forgot') return <ForgotForm L={L} />;
  if (mode === 'reset') return <ResetForm L={L} expired={expired} />;
  return <LoginForm L={L} notice={notice} next={next} />;
}

/* ---------- Inloggen ---------- */

function LoginForm({ L, notice, next }: { L: L; notice?: string; next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(login, {});
  /* Gecontroleerde velden: React leegt een formulier na een actie, en wie zich vertypt wil zijn e-mailadres niet opnieuw typen. */
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errs, setErrs] = useState<Errs>({});
  const [socialError, setSocialError] = useState('');
  const [resend, setResend] = useState<FormState>({});
  const [resending, startResend] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  const check = (): Errs => ({ email: emailError(email, L), password: loginPasswordError(password, L) });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const errors = check();
    setErrs(errors);
    setSocialError('');
    setResend({});
    if (errors.email || errors.password) {
      event.preventDefault();
      focusFirst(errors, emailRef, pwRef);
    }
  };

  const sendAgain = () => startResend(async () => setResend(await resendConfirmation(email)));

  return (
    <>
      <Heading title={L.authLoginTitle} sub={L.authLoginSub} />
      <SocialButtons L={L} next={next} onError={setSocialError} />
      <Alerts
        error={resend.info ? undefined : (resend.error ?? (pending ? undefined : socialError || state.error))}
        info={resend.info}
        notice={notice}
      >
        {state.unconfirmed && !resend.info && !resend.error && (
          <Button variant="quiet" size="sm" className="mt-2 -ml-3 flex" onClick={sendAgain} aria-busy={resending} disabled={resending}>
            {resending ? L.loading : L.authResend}
          </Button>
        )}
      </Alerts>
      <form action={action} onSubmit={submit} noValidate>
        {next && <input type="hidden" name="next" value={next} />}
        <Field label={L.email} htmlFor="email" error={errs.email}>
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
            onBlur={() => email && setErrs((current) => ({ ...current, email: emailError(email, L) }))}
          />
        </Field>
        <Field
          label={L.password}
          htmlFor="password"
          error={errs.password}
          action={
            <Link href="/forgot" className="text-[12px]">
              {L.forgotLink}
            </Link>
          }
        >
          <PasswordInput
            L={L}
            inputRef={pwRef}
            value={password}
            autoComplete="current-password"
            error={errs.password}
            onChange={(value) => {
              setPassword(value);
              if (errs.password && value) setErrs((current) => ({ ...current, password: undefined }));
            }}
          />
        </Field>
        <SubmitButton pending={pending} label={L.loginBtn} L={L} />
      </form>
      <FooterLinks>
        {L.noAccount} <Link href="/signup">{L.signupBtn}</Link>
      </FooterLinks>
    </>
  );
}

/* ---------- Wachtwoord vergeten ---------- */

function ForgotForm({ L }: { L: L }) {
  const [state, action, pending] = useActionState<FormState, FormData>(forgot, {});
  const [email, setEmail] = useState('');
  const [errs, setErrs] = useState<Errs>({});
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  if (state.info) {
    return (
      <>
        <Heading title={L.authSentTitle} />
        <p className="mt-1.5 mb-5 text-[15px] text-muted" role="status">
          {state.info}
        </p>
        <ButtonLink href="/login" variant="primary" className="w-full">
          {L.authBackToLogin}
        </ButtonLink>
      </>
    );
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const errors = { email: emailError(email, L) };
    setErrs(errors);
    if (errors.email) {
      event.preventDefault();
      focusFirst(errors, emailRef, pwRef);
    }
  };

  return (
    <>
      <Heading title={L.forgotTitle} sub={L.authForgotSub} />
      <Alerts error={pending ? undefined : state.error} />
      <form action={action} onSubmit={submit} noValidate>
        <Field label={L.email} htmlFor="email" error={errs.email}>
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
              if (errs.email && !emailError(event.target.value, L)) setErrs({});
            }}
          />
        </Field>
        <SubmitButton pending={pending} label={L.forgotBtn} L={L} />
      </form>
      <FooterLinks>
        <Link href="/login">{L.authBackToLogin}</Link>
      </FooterLinks>
    </>
  );
}

/* ---------- Nieuw wachtwoord na de resetlink ---------- */

function ResetForm({ L, expired }: { L: L; expired: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resetPassword, {});
  const [password, setPassword] = useState('');
  const [errs, setErrs] = useState<Errs>({});
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  if (expired || state.expired) {
    return (
      <>
        <Heading title={L.authResetTitle} />
        <Notice tone="warn" role="alert">
          {L.authResetExpired}
        </Notice>
        <ButtonLink href="/forgot" variant="primary" className="w-full">
          {L.authResetAgain}
        </ButtonLink>
        <FooterLinks>
          <Link href="/login">{L.authBackToLogin}</Link>
        </FooterLinks>
      </>
    );
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const errors = { password: newPasswordError(password, L) };
    setErrs(errors);
    if (errors.password) {
      event.preventDefault();
      focusFirst(errors, emailRef, pwRef);
    }
  };

  return (
    <>
      <Heading title={L.authResetTitle} sub={L.authResetSub} />
      <Alerts error={pending ? undefined : state.error} />
      <form action={action} onSubmit={submit} noValidate>
        <Field label={L.authNewPassword} htmlFor="password" help={errs.password ? undefined : L.errPassword} error={errs.password}>
          <PasswordInput
            L={L}
            inputRef={pwRef}
            value={password}
            autoComplete="new-password"
            help={errs.password ? undefined : L.errPassword}
            error={errs.password}
            onChange={(value) => {
              setPassword(value);
              if (errs.password && !newPasswordError(value, L)) setErrs({});
            }}
          />
        </Field>
        <SubmitButton pending={pending} label={L.authResetBtn} L={L} />
      </form>
    </>
  );
}

/* ---------- Account maken ---------- */

/* Twee stappen: eerst het account (naam is optioneel), dan iets over jou (over te slaan). */
function SignupSteps({ step, L }: { step: number; L: L }) {
  const labels = [L.authStepAccess, L.authStepAbout];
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
              index === step ? 'bg-accent text-on-accent' : index < step ? 'bg-success/18 text-success-ink' : 'bg-solid text-muted',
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

const choiceCard =
  'block h-full rounded-card border border-line bg-fill px-3 py-2.5 transition-[border-color,background,box-shadow] hover:border-accent/40 ' +
  'peer-checked:border-accent peer-checked:bg-tint peer-checked:ring-2 peer-checked:ring-accent/20 ' +
  'peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent/45';

function SignupForm({ L, nl }: { L: L; nl: boolean }) {
  const A = lText(nl);
  /* De actie wordt met de hand aangeroepen: met <form action> zou de klik die de laatste
     stap opent meteen het formulier versturen dat op dat moment verschijnt. */
  const [state, setState] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errs, setErrs] = useState<Errs>({});
  const [socialError, setSocialError] = useState('');
  const [resend, setResend] = useState<FormState>({});
  const [resending, startResend] = useTransition();
  const emailRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  /* Bij een nieuwe stap gaat de focus naar de kop, zodat schermlezers en toetsenbord meegaan. */
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const checkAccount = (): Errs => ({ email: emailError(email, L), password: newPasswordError(password, L) });

  const send = (data: FormData) =>
    startTransition(async () => {
      const result = await signup({}, data);
      setState(result);
      if (result.error) setStep(0);
    });

  const toAbout = () => {
    const errors = checkAccount();
    setErrs(errors);
    setSocialError('');
    if (errors.email || errors.password) {
      focusFirst(errors, emailRef, pwRef);
      return;
    }
    setState({});
    setStep(1);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === 0) return toAbout();
    send(new FormData(event.currentTarget));
  };

  /* Overslaan op de laatste stap: dezelfde gegevens, zonder niveau en doel. */
  const skip = () => {
    /* De knop staat in het formulier, dus het formulier bestaat. */
    const data = new FormData(formRef.current!);
    data.set('skip', '1');
    send(data);
  };

  if (state.info) {
    return (
      <>
        <Heading title={L.authCheckTitle} />
        <p className="mt-1.5 mb-5 text-[15px] text-muted" role="status">
          {state.info}
        </p>
        <Alerts error={resend.error} info={resend.info} />
        <ButtonLink href="/login" variant="primary" className="w-full">
          {L.loginBtn}
        </ButtonLink>
        {!resend.info && (
          <Button
            variant="quiet"
            className="mt-2 w-full"
            onClick={() => startResend(async () => setResend(await resendConfirmation(email)))}
            aria-busy={resending}
            disabled={resending}
          >
            {resending ? L.loading : L.authResend}
          </Button>
        )}
      </>
    );
  }

  const titles: [string, string][] = [
    [L.authSignupTitle, L.authSignupSub],
    [L.authAboutTitle, L.authAboutSub],
  ];

  return (
    <>
      <div ref={headingRef} tabIndex={-1} className="outline-none">
        <Heading title={titles[step][0]} sub={titles[step][1]} />
      </div>
      <SignupSteps step={step} L={L} />

      {step === 0 && <SocialButtons L={L} onError={setSocialError} />}
      <Alerts error={pending ? undefined : socialError || state.error} />

      <form ref={formRef} onSubmit={submit} noValidate>
        <div hidden={step !== 0}>
          <Field label={L.authName} htmlFor="name" help={L.authNameHelp}>
            <Input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              maxLength={80}
              placeholder={L.authNamePh}
              aria-describedby="name-h"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <Field label={L.email} htmlFor="email" error={errs.email}>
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
              onBlur={() => email && setErrs((current) => ({ ...current, email: emailError(email, L) }))}
            />
          </Field>

          <Field label={L.password} htmlFor="password" help={errs.password ? undefined : L.errPassword} error={errs.password}>
            <PasswordInput
              L={L}
              inputRef={pwRef}
              value={password}
              autoComplete="new-password"
              help={errs.password ? undefined : L.errPassword}
              error={errs.password}
              onChange={(value) => {
                setPassword(value);
                if (errs.password && !newPasswordError(value, L)) setErrs((current) => ({ ...current, password: undefined }));
              }}
              onBlur={() => password && setErrs((current) => ({ ...current, password: newPasswordError(password, L) }))}
            />
          </Field>
        </div>

        <div hidden={step !== 1}>
          <fieldset className="mb-5 border-0 p-0">
            <legend className="mb-2.5 text-[13px] font-semibold">{L.authLevel}</legend>
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
              {LEVELS.map((level) => (
                <label className="relative block h-full cursor-pointer" key={level}>
                  <input type="radio" name="experience" value={level} className="peer sr-only" />
                  <span className={choiceCard}>
                    <b className="block text-[13px] font-semibold">{L[LEVEL_LABEL[level]]}</b>
                    <small className="mt-0.5 block text-[12px] leading-snug text-muted">{L[LEVEL_DESC[level]]}</small>
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-muted">{L.authLevelHelp}</p>
          </fieldset>

          <fieldset className="mb-5 border-0 p-0">
            <legend className="mb-2.5 text-[13px] font-semibold">{L.authIntent}</legend>
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
              {INTENTS.map((intent) => (
                <label className="relative block cursor-pointer" key={intent}>
                  <input type="radio" name="intent" value={intent} className="peer sr-only" />
                  <span className={cx(choiceCard, 'text-[13px] font-semibold')}>{L[INTENT_LABEL[intent]]}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {step === 0 ? (
          <Button type="submit" variant="primary" className="mt-2 w-full">
            {L.authNext}
          </Button>
        ) : (
          <SubmitButton pending={pending} label={L.signupBtn} L={L} />
        )}

        {step === 1 && (
          <div className="mt-2 flex items-center justify-between gap-3">
            <Button variant="quiet" size="sm" className="text-muted" onClick={() => setStep(0)} disabled={pending}>
              {L.authBackStep}
            </Button>
            <Button variant="quiet" size="sm" className="text-muted" onClick={skip} disabled={pending}>
              {L.authSkip}
            </Button>
          </div>
        )}
      </form>

      <p className="mt-4 text-[12px] leading-relaxed text-muted">
        {A.lAgreeBefore}
        <Link href="/terms" target="_blank" className="underline">{A.lAgreeTerms}</Link>
        {A.lAgreeBetween}
        <Link href="/privacy" target="_blank" className="underline">{A.lAgreePrivacy}</Link>.
      </p>
      <p className="mt-2 text-[12px] leading-relaxed text-muted">{step === 1 ? L.authSkipHint : `${L.authNoCard} ${L.authData}`}</p>
      <FooterLinks>
        {L.haveAccount} <Link href="/login">{L.loginBtn}</Link>
      </FooterLinks>
    </>
  );
}
