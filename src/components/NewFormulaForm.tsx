'use client';
import { useActionState, useRef, useState } from 'react';
import { createFormula, type FormulaState } from '@/app/actions/atelier';
export default function NewFormulaForm({ L }: { L: Record<string, string> }) {
  const [state, action, pending] = useActionState<FormulaState, FormData>(createFormula, {});
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [errs, setErrs] = useState<{ code?: string; name?: string }>({});
  const summary = useRef<HTMLDivElement>(null); const e = { ...errs, ...state.errors };
  const chk = (k: 'code' | 'name', v: string) => setErrs((x) => ({ ...x, [k]: k === 'code' ? (/^[A-Za-z0-9]{2,8}$/.test(v.trim()) ? undefined : L.errFCode) : (v.trim() ? undefined : L.errFName) }));
  const submit = (ev: React.FormEvent<HTMLFormElement>) => { const n = { code: /^[A-Za-z0-9]{2,8}$/.test(code.trim()) ? undefined : L.errFCode, name: name.trim() ? undefined : L.errFName }; setErrs(n); if (n.code || n.name) { ev.preventDefault(); setTimeout(() => summary.current?.focus(), 0); } };
  const list = (['code', 'name'] as const).filter((k) => e[k]);
  return (
    <form action={action} onSubmit={submit} noValidate className="section">
      <h2>{L.fNew}</h2>
      {(list.length > 0 || state.error) && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{state.error ?? L.summaryTitle}</strong>{list.length > 0 && <ul>{list.map((k) => <li key={k}><a href={`#nf-${k}`}>{e[k]}</a></li>)}</ul>}</div>}
      <div className="two">
        <div className="field"><label htmlFor="nf-code">{L.fCode}</label><input id="nf-code" name="code" type="text" value={code} maxLength={8} autoComplete="off" aria-invalid={!!e.code} aria-describedby="nf-code-h nf-code-e" onChange={(x) => { setCode(x.target.value.toUpperCase()); if (errs.code) chk('code', x.target.value); }} onBlur={(x) => chk('code', x.target.value)} /><p className="help" id="nf-code-h">{L.fCodeHelp}</p><p className="err" id="nf-code-e">{e.code}</p></div>
        <div className="field"><label htmlFor="nf-name">{L.fNameLabel}</label><input id="nf-name" name="name" type="text" value={name} autoComplete="off" aria-invalid={!!e.name} aria-describedby="nf-name-e" onChange={(x) => { setName(x.target.value); if (errs.name) chk('name', x.target.value); }} onBlur={(x) => chk('name', x.target.value)} /><p className="err" id="nf-name-e">{e.name}</p></div>
      </div>
      <button className="btn primary" aria-busy={pending}>{pending ? L.loading : L.fCreate}</button>
    </form>
  );
}
