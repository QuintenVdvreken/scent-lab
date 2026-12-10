'use client';

import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { blendMix, type Perfume } from '@/lib/perfumes/blend';
import { Beaker, BottleSvg } from '@/components/ui/Beaker';
import { useToast } from '@/components/common/useToast';
import { saveMix, deleteMix, patchPerfume, type PerfumePatch } from '@/app/actions/perfumes';
import type { JarvisAction } from '@/lib/ai/jarvis';
import type { PerfumeRow } from '@/lib/types';
import { Button, ButtonLink, Empty, Input, Segmented, cx } from '@/components/ui';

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
  const sub = (id: string) => {
    const count = mix[id] ?? 0;
    if (!count) return;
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
      drag.ghost.style.transform = `translate(${event.clientX - 46}px,${event.clientY - 80}px) rotate(${over(event) ? -35 : 0}deg)`;
      beaker.current?.classList.toggle(HOT, over(event));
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
  const lead = blend && [...blend.lines].sort((a, b) => b.dominance - a.dominance)[0];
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
    const question = text.trim();
    if (!question || busy) return;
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
        const isNl = L.jarvisLimit?.includes('vragen');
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
        } else if (action.t === 'edit') {
          const result = await patchPerfume(action.id, action.patch as PerfumePatch);
          if (result.ok && result.before) {
            acts.push(L.actEdit.replace('{name}', perfumes.find((perfume) => perfume.id === action.id)?.name ?? ''));
            undos.push(() => patchPerfume(action.id, result.before!));
          }
        }
      }

      if (mixed) {
        const before = mix;
        commit('JARVIS', next);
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
      <div className="rounded-shell border border-line bg-surface px-5 pt-4 pb-2 shadow-lift backdrop-blur-xl">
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
                  <span className="absolute top-0 right-2.5 min-w-5 animate-pop rounded-full bg-accent text-center text-[11px] leading-5 font-semibold text-white">
                    {mix[perfume.id]}
                  </span>
                ) : null}
                <span className={cx('w-[52px] [filter:drop-shadow(0_5px_4px_rgba(0,0,0,.2))]', mix[perfume.id] ? '[filter:drop-shadow(0_0_9px_var(--c))]' : undefined)}>
                  <BottleSvg color={perfume.color} seed={perfume.id} />
                </span>
                <span className="mt-1 line-clamp-2 max-w-[74px] text-center text-[12px] leading-tight">
                  {perfume.name}
                  <small className="block truncate text-[11px] text-muted">{perfume.house}</small>
                </span>
              </button>
            ))
          ) : (
            <p className="p-4 text-muted">{L.noResults}</p>
          )}
        </div>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(230px,285px)_minmax(200px,1fr)_minmax(230px,300px)] max-[1060px]:grid-cols-1">
        <section className="rounded-card border border-line bg-solid p-4 shadow-soft" aria-labelledby="sh">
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
                <th className="pb-2 text-left text-[12px] font-medium text-muted">{L.colIngredient}</th>
                <th className="pb-2 text-left text-[12px] font-medium text-muted">{L.colSprays}</th>
                <th className="pb-2 text-left text-[12px] font-medium text-muted">{L.colShare}</th>
              </tr>
            </thead>
            <tbody>
              {blend ? (
                blend.lines.map((line) => (
                  <tr key={line.perfume.id}>
                    <td className="border-t border-line py-2">
                      <span className="mr-2 inline-block size-[9px] rounded-full align-middle" style={{ background: line.perfume.color }} />
                      {line.perfume.name}
                      <small className="block text-[12px] text-muted">{line.perfume.house}</small>
                    </td>
                    <td className="border-t border-line py-2 whitespace-nowrap">
                      <button
                        className="size-6 rounded-full text-[13px] transition-colors hover:bg-tint hover:text-accent-ink active:scale-90"
                        aria-label={`- ${line.perfume.name}`}
                        onClick={() => sub(line.perfume.id)}
                      >
                        −
                      </button>
                      <b className="inline-block min-w-[2.2ch] text-center">{line.sprays}</b>
                      <button
                        className="size-6 rounded-full text-[13px] transition-colors hover:bg-tint hover:text-accent-ink active:scale-90 disabled:opacity-35"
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

          {blend && lead && (
            <p className="mt-4">
              <strong>{L.conclusion}.</strong> {L.mainly} {axes[blend.topAxes[0]]}, {L.withA} {axes[blend.topAxes[1]]} {L.side}.
              {blend.lines.length > 1 && ` ${lead.perfume.name} ${L.dominant} ${Math.round(lead.dominance * 100)}%.`}
            </p>
          )}

          <div className="mt-4 mb-3">
            <label htmlFor="mn" className="mb-1 block text-[13px] font-medium">{L.mixName}</label>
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
                    className="mr-2 mb-2 inline-flex items-center gap-2 rounded-full bg-fill px-3 py-0.5 text-[13px] transition-colors aria-pressed:bg-solid aria-pressed:shadow-[0_0_0_1.5px_var(--c)]"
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
                  <small className="block text-[12px] font-medium text-muted">{L[label]}</small>
                  {blend.notes[tier].length ? (
                    blend.notes[tier].map((note) => (
                      <button
                        key={note.note}
                        className={cx(
                          'mr-1 inline-block rounded-full border-[1.5px] bg-solid px-3 leading-[1.7] transition-[opacity,font-size] duration-300',
                          focused && !note.perfumeIds.includes(focused) && 'opacity-20',
                        )}
                        style={{
                          borderColor: perfumes.find((perfume) => perfume.id === note.perfumeIds[0])?.color,
                          fontSize: `${0.88 + Math.min(note.weight, 1) * 0.35}rem`,
                        }}
                        onClick={() => setFocus(focused === note.perfumeIds[0] ? null : note.perfumeIds[0])}
                      >
                        {note.note}
                      </button>
                    ))
                  ) : (
                    <span className="text-[12px] text-muted">{L.noNotes}</span>
                  )}
                </div>
              ))}
              <h3 className="mt-6 mb-2">{L.strengthTitle}</h3>
              {[
                [L.projection, blend.projection],
                [L.longevity, blend.longevity],
              ].map(([title, value]) => (
                <div key={String(title)} className="my-2 grid grid-cols-[96px_1fr] items-center gap-3 text-[13px]">
                  <span>{title}</span>
                  <i className="relative block h-1.5 overflow-hidden rounded-[3px] bg-fill">
                    <b
                      className="absolute inset-y-0 left-0 rounded-[3px] bg-[linear-gradient(90deg,var(--blue),#5E5CE6)] transition-[width] duration-300"
                      style={{ width: `${(Number(value) / 5) * 100}%` }}
                    />
                  </i>
                </div>
              ))}
              <p className="text-[12px] text-muted">{L.focusHint} {L.estimateNote}</p>
            </>
          ) : (
            <p className="text-muted">{L.emptySheet}</p>
          )}
        </section>
      </div>

      {aiEnabled ? (
        <div className="sticky bottom-4 z-10 mx-auto mt-6 max-w-[720px]">
          <div className="rounded-shell border border-line bg-surface p-2 shadow-lift backdrop-blur-xl">
            <div
              ref={chat}
              role="log"
              aria-live="polite"
              aria-label={L.jarvis}
              className={cx('overflow-auto transition-[max-height] duration-300', open ? 'mb-2 max-h-[30vh]' : 'max-h-0')}
            >
              {!messages.length && <p className="px-3 py-2 text-muted">{L.jarvisIntro}</p>}
              {messages.map((message, index) => (
                <div key={index} className={cx('max-w-[74ch] px-3 py-2', message.r === 'u' ? 'ml-auto w-fit rounded-[16px_16px_4px_16px] bg-[#0A66C2] text-white' : 'my-1 w-fit rounded-[16px_16px_16px_4px] bg-fill')} style={message.err ? { color: 'var(--red)' } : undefined}>
                  {message.t}
                  {Boolean(message.acts?.length) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                      {message.acts!.map((act) => (
                        <span key={act} className="rounded-full bg-solid px-3 text-muted">{act}</span>
                      ))}
                      {message.undo && !message.rev ? (
                        <Button
                          variant="quiet"
                          size="sm"
                          onClick={async () => {
                            await message.undo!();
                            setMessages((current) => current.map((entry, position) => (position === index ? { ...entry, rev: true } : entry)));
                          }}
                        >
                          {L.revert}
                        </Button>
                      ) : null}
                      {message.rev && <em className="text-muted">{L.reverted}</em>}
                    </div>
                  )}
                </div>
              ))}
              {busy && <p className="px-3 py-2 text-muted" role="status">{L.jarvisBusy}...</p>}
            </div>

            {open && (
              <div className="mx-1 mb-2 flex flex-wrap gap-2">
                {chips.map((chip) => (
                  <Button key={chip} size="sm" onClick={() => ask(chip)} disabled={busy}>
                    {chip}
                  </Button>
                ))}
              </div>
            )}

            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void ask(input);
              }}
            >
              <label className="sr-only" htmlFor="jin">{L.jarvis}</label>
              <Input
                id="jin"
                type="text"
                value={input}
                placeholder={L.jarvisPlaceholder}
                onChange={(event) => setInput(event.target.value)}
                onFocus={() => setOpen(true)}
                autoComplete="off"
                className="rounded-full px-4"
              />
              <Button type="submit" variant="primary" className="rounded-full" aria-busy={busy}>
                {L.send}
              </Button>
              {open && (
                <Button variant="quiet" className="rounded-full" onClick={() => setOpen(false)} aria-label="−">
                  −
                </Button>
              )}
            </form>
          </div>
        </div>
      ) : (
        <p className="mt-6 text-[12px] text-muted">{L.jarvisOff}</p>
      )}
      {node}
    </>
  );
}
