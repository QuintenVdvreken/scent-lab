'use client';
import { useActionState, useRef, useState } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/atelier';
export default function NewFormulaForm({ L, scents }: { L: Record<string, string>; scents: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const labels = scents.map((s) => s.label);
  const [scent, setScent] = useState(''); const [name, setName] = useState(''); const [code, setCode] = useState('');
  const [errs, setErrs] = useState<{ code?: string; name?: string }>({});
  const summary = useRef<HTMLDivElement>(null); const e = { ...errs, ...state.errors };
  /* Eén klik op een geur vult de naam; typ je zelf een naam, dan blijft die staan. */
  const pick = (s: string) => {
    setScent(s);
    setName((n) => (!n.trim() || labels.includes(n.trim()) ? s : n));
    setErrs((x) => ({ ...x, name: undefined }));
  };
  const chkCode = (v: string) => (!v.trim() || /^[A-Za-z0-9]{2,8}$/.test(v.trim()) ? undefined : L.errFCode);
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    const n = { code: chkCode(code), name: name.trim() || scent ? undefined : L.errFName };
    setErrs(n);
    if (n.code || n.name) { ev.preventDefault(); setTimeout(() => summary.current?.focus(), 0); }
  };
  const list = (['name', 'code'] as const).filter((k) => e[k]);
  return (
    <form action={action} onSubmit={submit} noValidate className="section">
      <h2>{L.fNew}</h2>
      {(list.length > 0 || state.error) && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{state.error ?? L.summaryTitle}</strong>{list.length > 0 && <ul>{list.map((k) => <li key={k}><a href={`#nf-${k}`}>{e[k]}</a></li>)}</ul>}</div>}
      <div className="field">
        <span className="lbl">{L.fScent}</span>
        <div className="scent-chips" role="group" aria-label={L.fScent}>
          {scents.map((s) => <button key={s.key} type="button" className="chip" aria-pressed={scent === s.label} onClick={() => pick(s.label)}>{s.label}</button>)}
        </div>
        <p className="help">{L.fScentHelp}</p>
      </div>
      <div className="field"><label htmlFor="nf-name">{L.fNameLabel}</label><input id="nf-name" name="name" type="text" value={name} placeholder={scent || L.fNamePh} autoComplete="off" aria-invalid={!!e.name} aria-describedby="nf-name-h nf-name-e" onChange={(x) => { setName(x.target.value); if (errs.name) setErrs((v) => ({ ...v, name: undefined })); }} /><p className="help" id="nf-name-h">{L.fNameHelp}</p><p className="err" id="nf-name-e">{e.name}</p></div>
      <input type="hidden" name="scent" value={scent} />
      <details className="sub"><summary>{L.fCodeAdv}</summary>
        <div className="field" style={{ marginTop: 8 }}><label htmlFor="nf-code">{L.fCode}</label><input id="nf-code" name="code" type="text" value={code} maxLength={8} autoComplete="off" aria-invalid={!!e.code} aria-describedby="nf-code-h nf-code-e" onChange={(x) => { setCode(x.target.value.toUpperCase()); if (errs.code) setErrs((v) => ({ ...v, code: chkCode(x.target.value) })); }} onBlur={(x) => setErrs((v) => ({ ...v, code: chkCode(x.target.value) }))} /><p className="help" id="nf-code-h">{L.fCodeAuto}</p><p className="err" id="nf-code-e">{e.code}</p></div>
      </details>
      <button className="btn primary" aria-busy={pending}>{pending ? L.loading : L.fCreate}</button>
    </form>
  );
}
