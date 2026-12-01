'use client';
import { useActionState, useEffect, useState } from 'react';
import { saveSettings, updatePassword, importLegacy, deleteAccount } from '@/app/actions/prefs';
import type { FormState } from '@/app/actions/auth';
import { DEFAULT_BOARD, parseBoard, type BoardStage, type Stage } from '@/lib/batchcalc';
import { LEVELS, LEVEL_LABEL } from '@/lib/experience';
type L = Record<string, string>;
const STAGE_LABEL: Record<Stage, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', bottled: 'bsBottled', macerating: 'bsMacerating', review: 'bsReview' };
export interface ProfileData { display_name: string | null; locale: string; theme: string; weigh_mode: string; currency: string; ifra_category: string; solvent: string; drops_per_ml: number; ml_per_spray: number; batch_format: string; ai_enabled: boolean; ai_voice: boolean; layout?: Record<string, unknown> | null }
const CATS = ['1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12'];
function Note({ s }: { s: FormState }) { return <>{s.error && <div className="note-bad" role="alert">{s.error}</div>}{s.info && <div className="note-ok" role="status">{s.info}</div>}</>; }
export function SettingsForm({ L, p, preview, level, calendarUrl }: { L: L; p: ProfileData; preview: string; level: string; calendarUrl: string }) {
  const [s, action, pending] = useActionState<FormState, FormData>(saveSettings, {});
  const [dirty, setDirty] = useState(false); const [fmt, setFmt] = useState(p.batch_format); const [fmtErr, setFmtErr] = useState('');
  const [board, setBoard] = useState<BoardStage[]>(() => parseBoard(p.layout));
  const moveStage = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= board.length) return;
    const next = board.slice(); [next[i], next[j]] = [next[j], next[i]]; setBoard(next); setDirty(true);
  };
  useEffect(() => { if (s.info) setDirty(false); }, [s]);
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  const submit = (e: React.FormEvent<HTMLFormElement>) => { if (!/\{(NN|NNN)\}/.test(fmt)) { e.preventDefault(); setFmtErr(L.errBatch); document.getElementById('batch_format')?.focus(); } };
  return (
    <form action={action} onChange={() => setDirty(true)} onSubmit={submit} noValidate>
      <Note s={s} />
      <div className="section"><h2>{L.sProfile}</h2><div className="two">
        <div className="field"><label htmlFor="display_name">{L.sName}</label><input id="display_name" name="display_name" type="text" defaultValue={p.display_name ?? ''} maxLength={80} /></div>
        <div className="field"><label htmlFor="locale">{L.sLang}</label><select id="locale" name="locale" defaultValue={p.locale}><option value="nl">Nederlands</option><option value="en">English</option></select></div>
        <div className="field"><label htmlFor="theme">{L.sTheme}</label><select id="theme" name="theme" defaultValue={p.theme}><option value="system">{L.themeSystem}</option><option value="light">{L.themeLight}</option><option value="dark">{L.themeDark}</option></select></div>
        <div className="field"><label htmlFor="experience">{L.sLevel}</label><select id="experience" name="experience" defaultValue={level}>{!level && <option value="">{L.sLevelNone}</option>}{LEVELS.map((lv) => <option key={lv} value={lv}>{L[LEVEL_LABEL[lv]]}</option>)}</select><small className="slate">{L.sLevelHelp}</small></div>
      </div></div>
      <div className="section"><h2>{L.sWeigh}</h2><div className="two">
        <div className="field"><label htmlFor="weigh_mode">{L.sWeigh}</label><select id="weigh_mode" name="weigh_mode" defaultValue={p.weigh_mode}><option value="g3">{L.weighG3}</option><option value="g2">{L.weighG2}</option><option value="drops">{L.weighDrops}</option></select></div>
        <div className="field"><label htmlFor="drops_per_ml">{L.sDrops}</label><input id="drops_per_ml" name="drops_per_ml" type="number" step="0.5" defaultValue={p.drops_per_ml} /></div>
        <div className="field"><label htmlFor="ml_per_spray">{L.sSpray}</label><input id="ml_per_spray" name="ml_per_spray" type="number" step="0.01" defaultValue={p.ml_per_spray} /></div>
        <div className="field"><label htmlFor="ifra_category">{L.sIfra}</label><select id="ifra_category" name="ifra_category" defaultValue={p.ifra_category}>{CATS.map((c) => <option key={c}>{c}</option>)}</select><small className="slate">{L.sIfraHelp}</small></div>
        <div className="field"><label htmlFor="solvent">{L.sSolvent}</label><input id="solvent" name="solvent" type="text" defaultValue={p.solvent} /></div>
        <div className="field"><label htmlFor="currency">{L.sCurrency}</label><input id="currency" name="currency" type="text" maxLength={3} defaultValue={p.currency} /></div>
      </div></div>
      <div className="section"><h2>{L.sBatchFmt}</h2>
        <div className="field"><label htmlFor="batch_format" className="sr">{L.sBatchFmt}</label><input id="batch_format" name="batch_format" type="text" value={fmt} aria-invalid={!!fmtErr} aria-describedby="bf-h bf-e" onChange={(e) => { setFmt(e.target.value); if (fmtErr && /\{(NN|NNN)\}/.test(e.target.value)) setFmtErr(''); }} onBlur={() => setFmtErr(/\{(NN|NNN)\}/.test(fmt) ? '' : L.errBatch)} /><p className="help" id="bf-h">{L.sBatchHelp}</p><p className="err" id="bf-e">{fmtErr}</p></div>
        <p>{L.sBatchPreview}: <span className="mono">{preview}</span></p></div>
      <div className="section"><h2>{L.sAi}</h2>
        <div className="check"><input id="ai_enabled" name="ai_enabled" type="checkbox" defaultChecked={p.ai_enabled} /><label htmlFor="ai_enabled">{L.sAiOn}</label></div>
        <div className="check"><input id="ai_voice" name="ai_voice" type="checkbox" defaultChecked={p.ai_voice} /><label htmlFor="ai_voice">{L.sAiVoice}</label></div></div>
      <div className="section"><h2>{L.sBoard}</h2>
        <p className="help" style={{ marginTop: 0 }}>{L.sBoardHelp}</p>
        <div className="board-setup">
          {board.map((st, i) => (
            <div className="board-setup-row" key={st.key}>
              <input type="hidden" name={`board_${i}_key`} value={st.key} />
              <div className="field" style={{ margin: 0 }}><label htmlFor={`board_${i}_label`}>{L[STAGE_LABEL[st.key]]}</label>
                <input id={`board_${i}_label`} name={`board_${i}_label`} type="text" value={st.label ?? ''} placeholder={L[STAGE_LABEL[st.key]]} maxLength={24} onChange={(e) => { const next = board.slice(); next[i] = { ...next[i], label: e.target.value }; setBoard(next); }} /></div>
              <label className="check"><input type="checkbox" name={`board_${i}_show`} checked={!st.hidden} onChange={(e) => { const next = board.slice(); next[i] = { ...next[i], hidden: !e.target.checked }; setBoard(next); }} />{L.sBoardShow}</label>
              <div className="board-setup-actions">
                <button type="button" className="btn sm" disabled={i === 0} onClick={() => moveStage(i, -1)} aria-label={`${L.sBoardUp}: ${L[STAGE_LABEL[st.key]]}`}>↑</button>
                <button type="button" className="btn sm" disabled={i === board.length - 1} onClick={() => moveStage(i, 1)} aria-label={`${L.sBoardDown}: ${L[STAGE_LABEL[st.key]]}`}>↓</button>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn sm" onClick={() => { setBoard(DEFAULT_BOARD.map((x) => ({ ...x }))); setDirty(true); }}>{L.sBoardReset}</button>
          <span className="help" style={{ margin: 0 }}>{L.sBoardHideHelp}</span>
        </div>
        <p className="help">{L.sBoardOrderHelp}</p></div>
      <div className="section"><h2>{L.sModules}</h2>
        <div className="check"><input id="mixlab" name="mixlab" type="checkbox" defaultChecked={p.layout?.mixlab === true} /><label htmlFor="mixlab">{L.sMixlab}</label></div>
        <p className="help">{L.sMixlabHelp}</p></div>
      <div className="section"><h2>{L.sCalendar}</h2><p className="slate">{L.sCalendarHelp}</p><p className="mono">{calendarUrl}</p></div>
      {dirty && <p className="help" role="status">{L.unsaved}</p>}<button className="btn primary" aria-busy={pending}>{pending ? L.loading : L.save}</button>
    </form>
  );
}
export function PasswordForm({ L }: { L: L }) {
  const [s, action, pending] = useActionState<FormState, FormData>(updatePassword, {});
  return <form action={action} className="section"><h2>{L.sPassword}</h2><Note s={s} /><div className="field"><label htmlFor="pw">{L.sNewPassword}</label><input id="pw" name="password" type="password" minLength={8} autoComplete="new-password" required /></div><button className="btn" disabled={pending}>{L.save}</button></form>;
}
export function ImportForm({ L }: { L: L }) {
  const [s, action, pending] = useActionState<FormState, FormData>(importLegacy, {});
  return <form action={action} className="section"><h2>{L.sImport}</h2><p className="slate">{L.sImportHelp}</p><Note s={s} /><div className="field"><label htmlFor="json" className="sr">{L.sImport}</label><textarea id="json" name="json" spellCheck={false} /></div><button className="btn" disabled={pending}>{L.importBtn}</button></form>;
}
export function DeleteForm({ L }: { L: L }) {
  const [s, action, pending] = useActionState<FormState, FormData>(deleteAccount, {});
  return <form action={action} className="section"><h2>{L.sExport}</h2><p><a className="btn sm" href="/api/export">{L.exportBtn}</a></p><h2 style={{ marginTop: 28 }}>{L.sDelete}</h2><p className="slate">{L.sDeleteHelp}</p><Note s={s} /><div className="field"><label htmlFor="confirm" className="sr">{L.sDelete}</label><input id="confirm" name="confirm" type="text" autoComplete="off" /></div><button className="btn bad" disabled={pending}>{L.deleteBtn}</button></form>;
}
