'use client';
import { useActionState, useRef, useState } from 'react';
import Link from 'next/link';
import { login, signup, forgot, type FormState } from '@/app/actions/auth';
const actions = { login, signup, forgot };
type Errs = { email?: string; password?: string };
export default function AuthForm({ mode, L }: { mode: 'login' | 'signup' | 'forgot'; L: Record<string, string> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(actions[mode], {});
  const [errs, setErrs] = useState<Errs>({});
  const summary = useRef<HTMLDivElement>(null);
  const title = { login: L.loginTitle, signup: L.signupTitle, forgot: L.forgotTitle }[mode];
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
  return (
    <div className="bench authbox">
      <h1>{title}</h1>
      {list.length > 0 && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{L.summaryTitle}</strong><ul>{list.map((k) => <li key={k}><a href={`#${k}`}>{errs[k]}</a></li>)}</ul></div>}
      {state.error && <div className="note-bad" role="alert">{state.error}</div>}
      {state.info && <div className="note-ok" role="status">{state.info}</div>}
      <form action={action} onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="email">{L.email}</label><input id="email" name="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!errs.email} aria-describedby="email-e" onChange={type('email')} onBlur={blur('email')} /><p className="err" id="email-e">{errs.email}</p></div>
        {mode !== 'forgot' && <div className="field"><label htmlFor="password">{L.password}</label><input id="password" name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} aria-invalid={!!errs.password} aria-describedby="password-h password-e" onChange={type('password')} onBlur={blur('password')} />{mode === 'signup' && <p className="help" id="password-h">{L.errPassword}</p>}<p className="err" id="password-e">{errs.password}</p></div>}
        <button className="btn primary" style={{ width: '100%' }} aria-busy={pending}>{pending ? L.loading : btn}</button>
      </form>
      <p className="slate" style={{ marginTop: 16 }}>
        {mode === 'login' && <><Link href="/forgot">{L.forgotLink}</Link><br />{L.noAccount} <Link href="/signup">{L.signupBtn}</Link></>}
        {mode === 'signup' && <>{L.haveAccount} <Link href="/login">{L.loginBtn}</Link></>}
        {mode === 'forgot' && <Link href="/login">{L.loginBtn}</Link>}
      </p>
    </div>
  );
}
