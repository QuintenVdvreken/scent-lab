'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { login, signup, forgot, type FormState } from '@/app/actions/auth';
const actions = { login, signup, forgot };
export default function AuthForm({ mode, L }: { mode: 'login' | 'signup' | 'forgot'; L: Record<string, string> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(actions[mode], {});
  const title = { login: L.loginTitle, signup: L.signupTitle, forgot: L.forgotTitle }[mode];
  const btn = { login: L.loginBtn, signup: L.signupBtn, forgot: L.forgotBtn }[mode];
  return (
    <div className="card authbox">
      <h1 style={{ fontSize: '1.8rem', marginBottom: 20 }}>{title}</h1>
      {state.error && <div className="msg err" role="alert">{state.error}</div>}
      {state.info && <div className="msg ok" role="status">{state.info}</div>}
      <form action={action}>
        <div className="field"><label htmlFor="email">{L.email}</label><input id="email" name="email" type="email" autoComplete="email" required /></div>
        {mode !== 'forgot' && <div className="field"><label htmlFor="password">{L.password}</label><input id="password" name="password" type="password" minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></div>}
        <button className="btn primary" style={{ width: '100%' }} disabled={pending}>{btn}</button>
      </form>
      <p className="muted" style={{ marginTop: 16, fontSize: '.95rem' }}>
        {mode === 'login' && <><Link href="/forgot">{L.forgotLink}</Link><br />{L.noAccount} <Link href="/signup">{L.signupBtn}</Link></>}
        {mode === 'signup' && <>{L.haveAccount} <Link href="/login">{L.loginBtn}</Link></>}
        {mode === 'forgot' && <Link href="/login">{L.loginBtn}</Link>}
      </p>
    </div>
  );
}
