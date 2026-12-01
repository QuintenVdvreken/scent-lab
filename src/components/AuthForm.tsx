'use client';
import { useActionState, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { login, signup, forgot, startOAuth, type FormState } from '@/app/actions/auth';
import { LEVELS, INTENTS, LEVEL_LABEL, LEVEL_DESC, INTENT_LABEL } from '@/lib/experience';
const actions = { login, signup, forgot };
type Errs = { email?: string; password?: string };
type Mode = 'login' | 'signup' | 'forgot';
type Social = 'google' | 'apple';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}
function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702z" />
    </svg>
  );
}

const SOCIAL: Social[] = ['google', 'apple'];

export default function AuthForm({ mode, L, notice }: { mode: Mode; L: Record<string, string>; notice?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(actions[mode], {});
  const [errs, setErrs] = useState<Errs>({});
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<Social | null>(null);
  const [oauthErr, setOauthErr] = useState('');
  const [, startTransition] = useTransition();
  const summary = useRef<HTMLDivElement>(null);
  const social = mode === 'forgot' ? [] : SOCIAL;
  const title = { login: L.authLoginTitle, signup: L.authSignupTitle, forgot: L.forgotTitle }[mode];
  const sub = { login: L.authLoginSub, signup: L.authSignupSub, forgot: L.authForgotSub }[mode];
  const btn = { login: L.loginBtn, signup: L.signupBtn, forgot: L.forgotBtn }[mode];
  const check = (name: 'email' | 'password', v: string): string | undefined =>
    name === 'email' ? (/^\S+@\S+\.\S+$/.test(v.trim()) ? undefined : L.errEmail) : (v.length >= 8 ? undefined : L.errPassword);
  const type = (name: 'email' | 'password') => (e: React.ChangeEvent<HTMLInputElement>) => { if (errs[name] && !check(name, e.target.value)) setErrs((x) => ({ ...x, [name]: undefined })); };
  const blur = (name: 'email' | 'password') => (e: React.FocusEvent<HTMLInputElement>) => setErrs((x) => ({ ...x, [name]: check(name, e.target.value) }));
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    const fd = new FormData(e.currentTarget);
    const next: Errs = { email: check('email', String(fd.get('email') ?? '')), password: mode === 'forgot' ? undefined : check('password', String(fd.get('password') ?? '')) };
    setErrs(next);
    if (next.email || next.password) { e.preventDefault(); setTimeout(() => summary.current?.focus(), 0); }
  };
  const list = (['email', 'password'] as const).filter((k) => errs[k]);
  const go = (p: Social) => {
    setBusy(p); setOauthErr('');
    startTransition(async () => {
      const r = await startOAuth(p);
      if (r.url) { window.location.href = r.url; return; }
      setOauthErr(r.error ?? L.oauthFail); setBusy(null);
    });
  };

  if (mode === 'signup' && state.info) {
    return (
      <>
        <h2>{L.authCheckTitle}</h2>
        <p className="auth-sub">{state.info}</p>
        <div className="auth-done"><strong>{L.authCheckTitle}</strong><p>{L.authData}</p></div>
        <Link className="btn primary auth-submit" href="/login">{L.loginBtn}</Link>
      </>
    );
  }

  return (
    <>
      <h2>{title}</h2>
      <p className="auth-sub">{sub}</p>

      {social.length > 0 && (
        <>
          <div className="auth-oauth">
            {social.map((p) => (
              <button key={p} type="button" className="oauth" onClick={() => go(p)} aria-busy={busy === p} disabled={!!busy}>
                {p === 'google' ? <GoogleIcon /> : <AppleIcon />}
                {busy === p ? L.loading : p === 'google' ? L.oauthGoogle : L.oauthApple}
              </button>
            ))}
          </div>
          <div className="auth-div"><span>{L.orLabel}</span></div>
        </>
      )}

      {oauthErr && <div className="note-bad" role="alert">{oauthErr}</div>}
      {notice && !oauthErr && <div className="note-bad" role="alert">{notice}</div>}
      {list.length > 0 && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{L.summaryTitle}</strong><ul>{list.map((k) => <li key={k}><a href={`#${k}`}>{errs[k]}</a></li>)}</ul></div>}
      {state.error && <div className="note-bad" role="alert">{state.error}</div>}

      <form action={action} onSubmit={submit} noValidate>
        {mode === 'signup' && (
          <div className="field"><label htmlFor="name">{L.authName}</label><input id="name" name="name" type="text" autoComplete="name" maxLength={80} placeholder={L.authNamePh} /><p className="help">{L.authNameHelp}</p></div>
        )}
        <div className="field"><label htmlFor="email">{L.email}</label><input id="email" name="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!errs.email} aria-describedby="email-e" onChange={type('email')} onBlur={blur('email')} /><p className="err" id="email-e">{errs.email}</p></div>
        {mode !== 'forgot' && (
          <div className="field">
            <div className="auth-label-row"><label htmlFor="password">{L.password}</label>{mode === 'login' && <Link href="/forgot">{L.forgotLink}</Link>}</div>
            <div className="pw">
              <input id="password" name="password" type={show ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} aria-invalid={!!errs.password} aria-describedby={mode === 'signup' ? 'password-h password-e' : 'password-e'} onChange={type('password')} onBlur={blur('password')} />
              <button type="button" className="pw-btn" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? L.authHidePw : L.authShowPw}>{show ? L.authHide : L.authShow}</button>
            </div>
            {mode === 'signup' && <p className="help" id="password-h">{L.errPassword}</p>}
            <p className="err" id="password-e">{errs.password}</p>
          </div>
        )}

        {mode === 'signup' && (
          <>
            <fieldset className="auth-group">
              <legend>{L.authLevel}</legend>
              <div className="choices">
                {LEVELS.map((lv, i) => (
                  <label className="choice" key={lv}>
                    <input type="radio" name="experience" value={lv} defaultChecked={i === 0} />
                    <span><b>{L[LEVEL_LABEL[lv]]}</b><small>{L[LEVEL_DESC[lv]]}</small></span>
                  </label>
                ))}
              </div>
              <p className="help">{L.authLevelHelp}</p>
            </fieldset>
            <fieldset className="auth-group">
              <legend>{L.authIntent}</legend>
              <div className="choices compact">
                {INTENTS.map((it, i) => (
                  <label className="choice" key={it}>
                    <input type="radio" name="intent" value={it} defaultChecked={i === 0} />
                    <span><b>{L[INTENT_LABEL[it]]}</b></span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}

        <button className="btn primary auth-submit" aria-busy={pending}>{pending ? L.loading : btn}</button>
      </form>

      {mode === 'signup' && <p className="auth-note">{L.authNoCard} {L.authData}</p>}
      <p className="auth-alt">
        {mode === 'login' && <>{L.noAccount} <Link href="/signup">{L.signupBtn}</Link></>}
        {mode === 'signup' && <>{L.haveAccount} <Link href="/login">{L.loginBtn}</Link></>}
        {mode === 'forgot' && <Link href="/login">{L.loginBtn}</Link>}
      </p>
    </>
  );
}
