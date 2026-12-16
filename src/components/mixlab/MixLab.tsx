'use client';
import { Spinner } from '@/components/ui/Spinner';

import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUp, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { blendMix, type Perfume } from '@/lib/perfumes/blend';
import { Beaker, BottleSvg } from '@/components/ui/Beaker';
import { useToast } from '@/components/common/useToast';
import { saveMix, deleteMix, patchPerfume, type PerfumePatch } from '@/app/actions/perfumes';
import type { JarvisAction } from '@/lib/ai/jarvis';
import type { PerfumeRow } from '@/lib/types';
import { LumenEmblem } from '@/components/formulas/LabJarvisDrawer';
import { Button, ButtonLink, Empty, Input, Segmented, cx } from '@/components/ui';
import { requestAiNotice } from '@/components/ai/AiNotice'; // WP-E

const MAX = 12;
const HOT = 'outline-2 outline-offset-8 outline-dashed outline-accent rounded-shell';
const GHOST = 'pointer-events-none fixed top-0 left-0 z-[60] w-[78px] origin-[50%_85%]';

type Mix = Record<string, number>;

interface Message {
  r: 'u' | 'a';
  t: string;
  err?: boolean;
  acts?: string[];
  undo?: () => Promise<void> | void;
  rev?: boolean;
}

const asPerfume = (perfume: PerfumeRow): Perfume => ({
  id: perfume.id,
  name: perfume.name,
  house: perfume.house,
  color: perfume.color,
  profile: perfume.profile,
  projection: perfume.projection,
  longevity: perfume.longevity,
  pyramid: perfume.pyramid,
});

const TIERS = [
  ['top', 'noteTop'],
  ['heart', 'noteHeart'],
  ['base', 'noteBase'],
] as const;

export default function MixLab({
  perfumes,
  initialMix,
  initialMsgs,
  aiEnabled,
  L,
  axes,
}: {
  perfumes: PerfumeRow[];
  initialMix: Mix;
  initialMsgs: { r: 'u' | 'a'; t: string }[];
  aiEnabled: boolean;
  L: Record<string, string>;
  axes: string[];
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [mix, setMix] = useState<Mix>(initialMix);
  const [past, setPast] = useState<{ mix: Mix; label: string }[]>([]);
  const [future, setFuture] = useState<{ mix: Mix; label: string }[]>([]);
  const last = useRef({ label: '', t: 0 });
  const [tab, setTab] = useState<'main' | 'test'>('main');
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  const [pulse, setPulse] = useState(0);
  const [mixName, setMixName] = useState('');
  const [saving, startSave] = useTransition();
  const [messages, setMessages] = useState<Message[]>(initialMsgs);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const beaker = useRef<HTMLDivElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const lastDrag = useRef(0);
  const total = Object.values(mix).reduce((sum, sprays) => sum + sprays, 0);

  function commit(label: string, next: Mix, coalesce = false) {
    const now = Date.now();
    if (!(coalesce && last.current.label === label && now - last.current.t < 1500)) {
      setPast((current) => [...current.slice(-49), { mix, label }]);
    }
    last.current = { label, t: now };
    setFuture([]);
    setMix(next);
  }

  const undo = () => {
    const entry = past[past.length - 1];
    if (!entry) return;
    setPast(past.slice(0, -1));
    setFuture([...future, { mix, label: entry.label }]);
    setMix(entry.mix);
  };
  const redo = () => {
    const entry = future[future.length - 1];
    if (!entry) return;
    setFuture(future.slice(0, -1));
    setPast([...past, { mix, label: entry.label }]);
    setMix(entry.mix);
  };

  const add = (id: string) => {
    if (total >= MAX) {
      flash(L.beakerFull);
      return;
    }
    commit('sprays', { ...mix, [id]: (mix[id] ?? 0) + 1 }, true);
    setPulse((value) => value + 1);
  };
  /* Min staat alleen bij flesjes die al in de mix zitten, dus count is minstens 1. */
  const sub = (id: string) => {
    const count = mix[id];
    const next = { ...mix };
    if (count > 1) next[id] = count - 1;
    else delete next[id];
    commit('sprays', next, true);
  };
  const addRef = useRef(add);
  addRef.current = add;

  // Concept bewaren zodat een refresh je mix niet kwijtraakt
  useEffect(() => {
    if (Object.keys(initialMix).length) return;
    try {
      const draft = JSON.parse(localStorage.getItem('geurlab.draft') ?? '{}') as Mix;
      const valid = Object.fromEntries(
        Object.entries(draft).filter(([id, count]) => perfumes.some((perfume) => perfume.id === id) && count > 0),
      );
      if (Object.keys(valid).length) setMix(valid);
    } catch {
      /* geen concept */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      localStorage.setItem('geurlab.draft', JSON.stringify(mix));
    } catch {
      /* vol of geblokkeerd */
    }
  }, [mix]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test((event.target as HTMLElement).tagName)) {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  });

  useEffect(() => {
    const element = chat.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, busy, open]);

  // Slepen: pak een flesje en laat het boven de beaker los
  useEffect(() => {
    let drag: { id: string; x: number; y: number; ghost?: HTMLElement; el: HTMLElement } | null = null;
    const over = (event: PointerEvent) => {
      const rect = beaker.current?.getBoundingClientRect();
      return Boolean(rect && event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
    };
    const down = (event: PointerEvent) => {
      const element = (event.target as HTMLElement).closest<HTMLElement>('[data-pid]');
      if (element && event.button <= 0) drag = { id: element.dataset.pid!, x: event.clientX, y: event.clientY, el: element };
    };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      if (!drag.ghost) {
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 10) return;
        const ghost = drag.el.cloneNode(true) as HTMLElement;
        ghost.className = GHOST;
        ghost.removeAttribute('data-pid');
        document.body.appendChild(ghost);
        drag.ghost = ghost;
        drag.el.style.opacity = '.3';
      }
      const hit = over(event);
      drag.ghost.style.transform = `translate(${event.clientX - 46}px,${event.clientY - 80}px) rotate(${hit ? -35 : 0}deg)`;
      /* classList.toggle neemt één klasse per keer; met spaties gooit de browser een fout. */
      for (const name of HOT.split(' ')) beaker.current?.classList.toggle(name, hit);
    };
    const up = (event: PointerEvent) => {
      if (!drag) return;
      const current = drag;
      drag = null;
      if (!current.ghost) return;
      current.ghost.remove();
      current.el.style.opacity = '';
      beaker.current?.classList.remove(...HOT.split(' '));
      lastDrag.current = Date.now();
      if (over(event)) addRef.current(current.id);
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };
  }, []);

  const blend = useMemo(() => blendMix(perfumes.map((perfume) => ({ perfume: asPerfume(perfume), sprays: mix[perfume.id] ?? 0 }))), [perfumes, mix]);
  /* Een blend heeft altijd minstens één regel, dus er is altijd een leider. */
  const lead = blend && [...blend.lines].sort((a, b) => b.dominance - a.dominance)[0]!;
  const focused = focus && blend?.lines.some((line) => line.perfume.id === focus) ? focus : null;
  const shown = perfumes.filter(
    (perfume) => perfume.is_tester === (tab === 'test') && (!query || `${perfume.name} ${perfume.house}`.toLowerCase().includes(query.toLowerCase())),
  );

  const items = (value: Mix) =>
    Object.entries(value)
      .filter(([, sprays]) => sprays > 0)
      .map(([perfume_id, sprays]) => ({ perfume_id, sprays }));
  const nameFor = (value: Mix) =>
    Object.keys(value)
      .map((id) => perfumes.find((perfume) => perfume.id === id)?.name)
      .filter(Boolean)
      .join(' × ');

  const onSave = () =>
    startSave(async () => {
      const name = mixName.trim() || nameFor(mix);
      const result = await saveMix(name, items(mix), blend ? axes[blend.topAxes[0]] : undefined);
      if ('error' in result) {
        flash(L.saveFailed);
        return;
      }
      setMixName('');
      flash(L.mixSaved.replace('{name}', name), {
        label: L.undoAction,
        run: () => {
          void deleteMix(result.id);
        },
      });
    });

  async function ask(text: string) {
    /* Chips en het formulier sturen alleen tekst en staan uit terwijl Lumen antwoordt. */
    const question = text.trim();
    if (!(await requestAiNotice())) return; // WP-E
    setOpen(true);
    setInput('');
    setMessages((current) => [...current, { r: 'u', t: question }]);
    setBusy(true);
    try {
      const response = await fetch('/api/jarvis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          mix,
          history: messages.slice(-8).map((message) => ({ role: message.r === 'u' ? 'user' : 'assistant', content: message.t })),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        say?: string;
        actions?: JarvisAction[];
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!response.ok) {
        const isNl = L.jarvisLimit.includes('vragen');
        const msg =
          response.status === 403
            ? L.jarvisOff
            : payload.error === 'local-rate-limit'
              ? L.jarvisLimit
              : payload.error === 'provider-quota'
                ? `${isNl ? 'AI-provider limiet bereikt' : 'AI provider quota reached'}${Array.isArray(payload.tried) && payload.tried.length ? ` (${payload.tried.join(', ')})` : ''}.`
                : L.jarvisError;
        throw new Error(msg);
      }
      const data = payload as { say: string; actions: JarvisAction[] };
      const acts: string[] = [];
      const undos: (() => Promise<unknown> | void)[] = [];
      let next = mix;
      let mixed = false;

      for (const action of data.actions) {
        if (action.t === 'mix') {
          next = action.mix;
          mixed = true;
          acts.push(L.actMix);
        } else if (action.t === 'clear') {
          next = {};
          mixed = true;
          acts.push(L.actClear);
        } else if (action.t === 'save') {
          const result = await saveMix(action.name || nameFor(next), items(next));
          if (!('error' in result)) {
            acts.push(L.actSave);
            undos.push(() => deleteMix(result.id));
          }
        } else {
          /* De laatste soort: 'edit'. */
          const result = await patchPerfume(action.id, action.patch as PerfumePatch);
          if (result.ok && result.before) {
            /* Lumen mag alleen bestaande parfums bewerken (sanitizeActions). */
            acts.push(L.actEdit.replace('{name}', perfumes.find((perfume) => perfume.id === action.id)!.name));
            undos.push(() => patchPerfume(action.id, result.before!));
          }
        }
      }

      if (mixed) {
        const before = mix;
        commit('Lumen', next);
        undos.push(() => setMix(before));
        setPulse((value) => value + 1);
      }
      if (acts.length) router.refresh();
      setMessages((current) => [
        ...current,
        {
          r: 'a',
          t: data.say,
          acts,
          undo: acts.length
            ? async () => {
                for (const undoAction of undos.reverse()) await undoAction();
                router.refresh();
              }
            : undefined,
        },
      ]);
    } catch (error) {
      setMessages((current) => [...current, { r: 'a', t: error instanceof Error ? error.message : L.jarvisError, err: true }]);
    }
    setBusy(false);
  }

  if (!perfumes.length) {
    return (
      <Empty>
        <p>{L.emptyShelf}</p>
        <ButtonLink href="/app/collection/edit/new" variant="primary" className="mt-3">
          {L.addPerfume}
        </ButtonLink>
      </Empty>
    );
  }

  const chips = total ? [L.chip3, L.chip4, L.chip5] : [L.chip1, L.chip2];

  return (
    <>
      <div className="card rounded-shell px-5 pt-4 pb-2 shadow-lift">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'main', label: L.tabCollection },
              { value: 'test', label: L.tabTesters },
            ]}
          />
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="q">{L.searchPerfume}</label>
            <Input
              id="q"
              type="text"
              placeholder={L.searchPerfume}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="max-w-[220px]"
            />
            <ButtonLink href="/app/collection/edit/new" size="sm">
              {L.addPerfume}
            </ButtonLink>
          </div>
        </div>

        <div
          className="flex gap-0.5 overflow-x-auto border-b border-line px-1 pt-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label={L.tabCollection}
        >
          {shown.length ? (
            shown.map((perfume) => (
              <button
                key={perfume.id}
                data-pid={perfume.id}
                className="relative flex w-[84px] shrink-0 touch-pan-x flex-col items-center pb-2 transition-transform duration-300 hover:-translate-y-1 active:scale-[.97]"
                style={{ '--c': perfume.color } as CSSProperties}
                aria-label={`${perfume.name}, ${mix[perfume.id] ?? 0} ${L.sprays}. +1`}
                onClick={() => {
                  if (Date.now() - lastDrag.current > 400) add(perfume.id);
                }}
              >
                {mix[perfume.id] ? (
                  <span className="absolute top-0 right-2.5 min-w-5 animate-pop rounded-full bg-accent text-center text-2xs leading-5 font-semibold text-white">
                    {mix[perfume.id]}
                  </span>
                ) : null}
                <span className={cx('w-[52px] [filter:drop-shadow(0_5px_4px_rgba(0,0,0,.2))]', mix[perfume.id] ? '[filter:drop-shadow(0_0_9px_var(--c))]' : undefined)}>
                  <BottleSvg color={perfume.color} seed={perfume.id} />
                </span>
                <span className="mt-1 line-clamp-2 max-w-[74px] text-center text-xs leading-tight">
                  {perfume.name}
                  <small className="block truncate text-2xs text-muted">{perfume.house}</small>
                </span>
              </button>
            ))
          ) : (
            <p className="p-4 text-muted">{L.noResults}</p>
          )}
        </div>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(230px,285px)_minmax(200px,1fr)_minmax(230px,300px)] max-[1060px]:grid-cols-1">
        <section className="card rounded-card p-4" aria-labelledby="sh">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 id="sh">{L.sheetTitle}</h2>
            <div className="flex gap-1">
              <Button variant="quiet" size="sm" onClick={undo} disabled={!past.length}>
                {L.undo}
              </Button>
              <Button variant="quiet" size="sm" onClick={redo} disabled={!future.length}>
                {L.redo}
              </Button>
            </div>
          </div>

          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="pb-2 text-left text-xs font-medium text-muted">{L.colIngredient}</th>
                <th className="pb-2 text-left text-xs font-medium text-muted">{L.colSprays}</th>
                <th className="pb-2 text-left text-xs font-medium text-muted">{L.colShare}</th>
              </tr>
            </thead>
            <tbody>
              {blend ? (
                blend.lines.map((line) => (
                  <tr key={line.perfume.id}>
                    <td className="border-t border-line py-2">
                      <span className="mr-2 inline-block size-[9px] rounded-full align-middle" style={{ background: line.perfume.color }} />
                      {line.perfume.name}
                      <small className="block text-xs text-muted">{line.perfume.house}</small>
                    </td>
                    <td className="border-t border-line py-2 whitespace-nowrap">
                      <button
                        className="size-6 rounded-full text-sm transition-colors hover:bg-tint hover:text-accent-ink active:scale-90"
                        aria-label={`- ${line.perfume.name}`}
                        onClick={() => sub(line.perfume.id)}
                      >
                        −
                      </button>
                      <b className="inline-block min-w-[2.2ch] text-center">{line.sprays}</b>
                      <button
                        className="size-6 rounded-full text-sm transition-colors hover:bg-tint hover:text-accent-ink active:scale-90 disabled:opacity-35"
                        aria-label={`+ ${line.perfume.name}`}
                        onClick={() => add(line.perfume.id)}
                        disabled={total >= MAX}
                      >
                        +
                      </button>
                    </td>
                    <td className="border-t border-line py-2">{Math.round(line.share * 100)}%</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="border-t border-line py-6 text-muted">{L.emptySheet}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="border-t border-line pt-2 font-semibold">{L.total}</td>
                <td className="border-t border-line pt-2 font-semibold">{total} / {MAX}</td>
                <td className="border-t border-line pt-2" />
              </tr>
            </tfoot>
          </table>

          {lead && (
            <p className="mt-4">
              <strong>{L.conclusion}.</strong> {L.mainly} {axes[blend.topAxes[0]]}, {L.withA} {axes[blend.topAxes[1]]} {L.side}.
              {blend.lines.length > 1 && ` ${lead.perfume.name} ${L.dominant} ${Math.round(lead.dominance * 100)}%.`}
            </p>
          )}

          <div className="mt-4 mb-3">
            <label htmlFor="mn" className="mb-1 block text-sm font-medium">{L.mixName}</label>
            <Input id="mn" type="text" value={mixName} placeholder={nameFor(mix)} onChange={(event) => setMixName(event.target.value)} />
          </div>
          <div className="flex gap-2">
            <Button variant="primary" size="sm" onClick={onSave} disabled={!total} aria-busy={saving}>
              {L.saveMix}
            </Button>
            <Button size="sm" onClick={() => commit('clear', {})} disabled={!total}>
              {L.clearMix}
            </Button>
          </div>
        </section>

        <div ref={beaker} className="relative">
          <Beaker layers={perfumes.map((perfume) => ({ id: perfume.id, color: perfume.color, n: mix[perfume.id] ?? 0 }))} label={`${total} / ${MAX} ${L.sprays}`} pulse={pulse} />
        </div>

        <section aria-labelledby="nt">
          <h2 id="nt" className="mb-3">{L.notesTitle}</h2>
          {blend ? (
            <>
              <div>
                {blend.lines.map((line) => (
                  <button
                    key={line.perfume.id}
                    className="mr-2 mb-2 inline-flex items-center gap-2 rounded-full bg-fill px-3 py-0.5 text-sm transition-colors aria-pressed:bg-solid aria-pressed:shadow-[0_0_0_1.5px_var(--c)]"
                    style={{ '--c': line.perfume.color } as CSSProperties}
                    aria-pressed={focused === line.perfume.id}
                    onClick={() => setFocus(focused === line.perfume.id ? null : line.perfume.id)}
                  >
                    <i className="size-2.5 rounded-full" style={{ background: line.perfume.color }} />
                    {line.perfume.name}
                  </button>
                ))}
              </div>
              {TIERS.map(([tier, label], index) => (
                <div key={tier} className={cx('mx-auto mb-2 rounded-card bg-fill px-3 py-2', index === 0 && 'w-2/3', index === 1 && 'w-5/6')}>
                  <small className="block text-xs font-medium text-muted">{L[label]}</small>
                  {blend.notes[tier].length ? (
                    blend.notes[tier].map((note) => (
                      <button
                        key={note.note}
                        className={cx(
                          'mr-1 inline-block rounded-full border-[1.5px] bg-solid px-3 leading-[1.7] transition-[opacity,font-size] duration-300',
                          focused && !note.perfumeIds.includes(focused) && 'opacity-20',
                        )}
                        style={{
                          borderColor: perfumes.find((perfume) => perfume.id === note.perfumeIds[0])!.color,
                          fontSize: `${0.88 + Math.min(note.weight, 1) * 0.35}rem`,
                        }}
                        onClick={() => setFocus(focused === note.perfumeIds[0] ? null : note.perfumeIds[0])}
                      >
                        {note.note}
                      </button>
                    ))
                  ) : (
                    <span className="text-xs text-muted">{L.noNotes}</span>
                  )}
                </div>
              ))}
              <h3 className="mt-6 mb-2">{L.strengthTitle}</h3>
              {[
                [L.projection, blend.projection],
                [L.longevity, blend.longevity],
              ].map(([title, value]) => (
                <div key={String(title)} className="my-2 grid grid-cols-[96px_1fr] items-center gap-3 text-sm">
                  <span>{title}</span>
                  <i className="relative block h-1.5 overflow-hidden rounded-sm bg-fill">
                    <b
                      className="absolute inset-y-0 left-0 rounded-sm bg-[linear-gradient(90deg,var(--blue),#5E5CE6)] transition-[width] duration-300"
                      style={{ width: `${(Number(value) / 5) * 100}%` }}
                    />
                  </i>
                </div>
              ))}
              <p className="text-xs text-muted">{L.focusHint} {L.estimateNote}</p>
            </>
          ) : (
            <p className="text-muted">{L.emptySheet}</p>
          )}
        </section>
      </div>

      {aiEnabled ? (
        <div className="sticky bottom-3.5 z-20 mx-auto mt-6 max-w-[700px]">
          <section
            aria-label={L.jarvis}
            className="overflow-hidden rounded-shell border border-[color-mix(in_srgb,var(--line)_95%,transparent)] bg-[color-mix(in_srgb,var(--solid)_78%,transparent)] shadow-[0_22px_54px_-16px_rgba(0,0,0,0.20),0_4px_14px_rgba(0,0,0,0.06),inset_0_1px_0_color-mix(in_srgb,var(--solid)_75%,rgba(255,255,255,0.14))] backdrop-blur-2xl backdrop-saturate-[185%] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
          >
            {open && (
              <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <LumenEmblem active={busy} size="sm" />
                  <span className="text-sm font-semibold tracking-tight text-ink">{L.jarvis}</span>
                  <span className="text-2xs text-muted">{total} / {MAX} {L.sprays}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Minimaliseer"
                  className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-fill/75 hover:text-ink"
                >
                  <ChevronDown className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <div
              ref={chat}
              role="log"
              aria-live="polite"
              aria-label={L.jarvis}
              className={cx(
                'overflow-auto transition-[max-height] duration-300',
                open ? 'max-h-[34vh] space-y-2.5 px-4 py-3' : 'max-h-0',
              )}
            >
              {!messages.length && <p className="m-0 text-sm text-muted">{L.jarvisIntro}</p>}
              {messages.map((message, index) => (
                <div
                  key={index}
                  className={cx(
                    'text-sm leading-relaxed',
                    message.r === 'u'
                      ? 'ml-auto w-fit max-w-[82%] rounded-shell rounded-br-sm bg-accent px-3.5 py-2 text-on-accent shadow-[0_1px_3px_rgba(0,113,227,0.22)]'
                      : 'w-fit max-w-[90%] rounded-shell rounded-bl-sm border border-line/70 bg-[color-mix(in_srgb,var(--solid)_90%,transparent)] px-3.5 py-2.5 text-ink shadow-[0_1px_3px_rgba(0,0,0,0.04)]',
                  )}
                  style={message.err ? { color: 'var(--red)' } : undefined}
                >
                  <div>{message.t}</div>
                  {Boolean(message.acts?.length) && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/60 pt-1.5 text-xs text-muted">
                      <span>{message.acts!.join(' · ')}</span>
                      {message.undo && !message.rev ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await message.undo!();
                            setMessages((current) => current.map((entry, position) => (position === index ? { ...entry, rev: true } : entry)));
                          }}
                          className="inline-flex items-center gap-1 font-medium text-accent-ink hover:underline"
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          <span>{L.revert}</span>
                        </button>
                      ) : null}
                      {message.rev && <em className="text-muted">{L.reverted}</em>}
                    </div>
                  )}
                </div>
              ))}
              {busy && (
                <div className="inline-flex items-center gap-2 rounded-shell rounded-bl-sm border border-line/70 bg-[color-mix(in_srgb,var(--solid)_90%,transparent)] px-3.5 py-2 text-xs text-muted" role="status">
                  <Spinner size={14} className="text-accent-ink" />
                  <span>{L.jarvisBusy}…</span>
                </div>
              )}
            </div>

            {open && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/65 px-4 py-1.5 text-xs">
                {chips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => ask(chip)}
                    disabled={busy}
                    className="font-medium text-muted transition-colors hover:text-ink disabled:opacity-40"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <form
              className="p-2.5 sm:px-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (input.trim()) void ask(input);
                else setOpen((v) => !v);
              }}
            >
              <label className="sr-only" htmlFor="jin">{L.jarvis}</label>
              <div className="flex items-center gap-2 rounded-shell border border-line/85 bg-[color-mix(in_srgb,var(--solid)_92%,transparent)] px-3 py-1.5 transition-shadow focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
                {!open && <LumenEmblem active={busy} size="sm" />}
                <input
                  id="jin"
                  type="text"
                  value={input}
                  placeholder={L.jarvisPlaceholder}
                  onChange={(event) => setInput(event.target.value)}
                  onFocus={() => setOpen(true)}
                  autoComplete="off"
                  className="h-8 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted/80 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  aria-label={input.trim() ? L.send : L.jarvis}
                  className={cx(
                    'grid size-7 shrink-0 place-items-center rounded-full transition-all duration-150 active:scale-95',
                    input.trim()
                      ? 'bg-accent text-on-accent shadow-[0_2px_6px_rgba(0,113,227,0.3)] hover:brightness-105'
                      : 'bg-fill text-ink hover:bg-tint hover:text-accent-ink',
                  )}
                >
                  {busy ? (
                    <Spinner size={14} />
                  ) : input.trim() ? (
                    <ArrowUp className="size-4" aria-hidden="true" />
                  ) : (
                    <ChevronUp className={cx('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : (
        <p className="mt-6 text-xs text-muted">{L.jarvisOff}</p>
      )}
      {node}
    </>
  );
}
