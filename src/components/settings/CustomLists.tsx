'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, Trash2, X } from 'lucide-react';
import { saveBoardQuestions, saveFamilies, renameTag } from '@/app/actions/prefs';
import { Section, Row } from '@/components/common/SettingsForms';
import { Button, Input, SaveIndicator, cx, type SaveState } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';
import { MAX_CUSTOM_QUESTIONS, QUESTIONS, QUESTION_KEYS, type BoardQuestionPrefs, type CustomQuestion, type QuestionKey } from '@/lib/formulas/ideaBoard';
import { FAMILY_COLORS, MAX_FAMILIES, type OwnFamily } from '@/lib/materials/tags';
import { SCENT_FAMILIES, scentKey } from '@/lib/materials/families';

/** Bewaart een lijst kort na de laatste wijziging, met een eigen statusje. */
function useDebouncedSave<T>(save: (value: T) => Promise<{ ok: boolean }>) {
  const [status, setStatus] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef<T | null>(null);

  /* Loopt pas na queue() (de timer of Opnieuw na een fout), dus er is altijd een waarde. */
  const run = async () => {
    setStatus('saving');
    const res = await save(latest.current as T).catch(() => ({ ok: false }));
    setStatus(res.ok ? 'saved' : 'error');
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (status !== 'saved') return;
    const t = setTimeout(() => setStatus('idle'), 1800);
    return () => clearTimeout(t);
  }, [status]);

  const queue = (value: T) => {
    latest.current = value;
    setStatus('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(run, 600);
  };
  return { status, queue, retry: run };
}

/* ---------- Vragen op het ideeënbord ---------- */

export function BoardQuestionSettings({ nl, initial }: { nl: boolean; initial: BoardQuestionPrefs }) {
  const [hidden, setHidden] = useState<QuestionKey[]>(initial.hidden);
  const [custom, setCustom] = useState<CustomQuestion[]>(initial.custom);
  const { status, queue, retry } = useDebouncedSave(saveBoardQuestions);
  const lang = nl ? 'nl' : 'en';

  const commit = (nextHidden: QuestionKey[], nextCustom: CustomQuestion[]) => {
    setHidden(nextHidden);
    setCustom(nextCustom);
    /* Een vraag zonder tekst bewaren we niet; zolang je typt blijft hij hier wel staan. */
    queue({ hidden: nextHidden, custom: nextCustom.filter((q) => q.question.trim()).map((q) => ({ ...q, question: q.question.trim(), label: q.label.trim() })) });
  };

  const toggle = (key: QuestionKey) => commit(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key], custom);
  const edit = (id: string, patch: Partial<CustomQuestion>) => commit(hidden, custom.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  const remove = (id: string) => commit(hidden, custom.filter((q) => q.id !== id));
  const add = () => {
    const id = `c${Date.now().toString(36)}`;
    setCustom((list) => [...list, { id, label: '', question: '' }]);
    requestAnimationFrame(() => document.getElementById(`cq-${id}`)?.focus());
  };

  return (
    <Section
      id="ideeenbord"
      title={nl ? 'Ideeënbord' : 'Idea board'}
      description={nl ? 'De vragen waarmee je een idee uitwerkt. Lumen helpt ze ook invullen.' : 'The questions you shape an idea with. Lumen helps fill them in too.'}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 pt-4 pb-3">
        <p className="m-0 text-base font-medium text-ink">{nl ? 'Standaardvragen' : 'Standard questions'}</p>
        <SaveIndicator state={status} nl={nl} onRetry={retry} />
      </div>
      <ul className="m-0 list-none border-b border-line p-0">
        {QUESTION_KEYS.map((key) => {
          const q = QUESTIONS[key][lang];
          const off = hidden.includes(key);
          return (
            <li key={key} className="flex items-center gap-3 px-5 py-2.5">
              <div className={cx('min-w-0 flex-1', off && 'opacity-50')}>
                <p className="m-0 text-sm font-medium text-ink">{q.label}</p>
                <p className="m-0 truncate text-sm text-muted">{q.question}</p>
              </div>
              <Button size="sm" variant="quiet" aria-pressed={!off} onClick={() => toggle(key)} className="shrink-0">
                {off ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
                {off ? (nl ? 'Verborgen' : 'Hidden') : nl ? 'Zichtbaar' : 'Shown'}
                <span className="sr-only">: {q.label}</span>
              </Button>
            </li>
          );
        })}
      </ul>

      <div className="px-5 pt-4 pb-1">
        <p className="m-0 text-base font-medium text-ink">{nl ? 'Eigen vragen' : 'Your own questions'}</p>
        <p className="m-0 mt-0.5 text-sm leading-snug text-muted">
          {nl
            ? 'Staan als keuze klaar op elk bord. Je kan ook op een bord een vraag bedenken en ze daar bewaren.'
            : 'Ready to pick on every board. You can also write a question on a board and save it there.'}
        </p>
      </div>
      <ul className="m-0 grid list-none gap-2 px-5 py-3">
        {custom.map((q) => (
          <li key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[120px_minmax(0,1fr)_auto]">
            <Input
              aria-label={nl ? 'Korte naam' : 'Short name'}
              placeholder={nl ? 'Naam' : 'Name'}
              maxLength={30}
              value={q.label}
              onChange={(e) => edit(q.id, { label: e.target.value })}
              className="col-span-2 sm:col-span-1"
            />
            <Input
              id={`cq-${q.id}`}
              aria-label={nl ? 'Vraag' : 'Question'}
              placeholder={nl ? 'bv. Welk seizoen hoort erbij?' : 'e.g. Which season does it belong to?'}
              maxLength={160}
              value={q.question}
              onChange={(e) => edit(q.id, { question: e.target.value.replace(/\n/g, ' ') })}
            />
            <Button size="sm" variant="quiet" onClick={() => remove(q.id)} aria-label={nl ? `Verwijder ${q.label || q.question || 'vraag'}` : `Remove ${q.label || q.question || 'question'}`} className="h-[34px]">
              <Trash2 className="size-3.5" aria-hidden="true" />
            </Button>
          </li>
        ))}
        <li>
          <Button size="sm" variant="secondary" onClick={add} disabled={custom.length >= MAX_CUSTOM_QUESTIONS}>
            <Plus className="size-3.5" aria-hidden="true" />
            {nl ? 'Vraag toevoegen' : 'Add question'}
          </Button>
          {custom.length >= MAX_CUSTOM_QUESTIONS && (
            <span className="ml-3 text-sm text-muted">{nl ? `Maximaal ${MAX_CUSTOM_QUESTIONS} eigen vragen.` : `Up to ${MAX_CUSTOM_QUESTIONS} questions.`}</span>
          )}
        </li>
      </ul>
    </Section>
  );
}

/* ---------- Eigen geurfamilies en tags ---------- */

type FamilyDraft = { id: string; label: string; color: string };

export function FamilyTagSettings({
  nl,
  families: initialFamilies,
  tags: initialTags,
  tagsReady,
}: {
  nl: boolean;
  families: OwnFamily[];
  tags: { tag: string; count: number }[];
  /** Bestaat de tags-kolom al in de database? */
  tagsReady: boolean;
}) {
  const [families, setFamilies] = useState<FamilyDraft[]>(() => initialFamilies.map((f) => ({ id: f.key, label: f.label, color: f.color })));
  const { status, queue, retry } = useDebouncedSave(saveFamilies);

  const builtIn = (label: string) => {
    const key = scentKey(label);
    return Boolean(key) && SCENT_FAMILIES.some((f) => f.key === key);
  };
  const duplicate = (f: FamilyDraft) => families.some((o) => o.id !== f.id && o.label.trim() && scentKey(o.label) === scentKey(f.label));

  const commit = (next: FamilyDraft[]) => {
    setFamilies(next);
    queue(next.filter((f) => f.label.trim()).map((f) => ({ label: f.label.trim(), color: f.color })));
  };
  const edit = (id: string, patch: Partial<FamilyDraft>) => commit(families.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const add = () => {
    const id = `f${Date.now().toString(36)}`;
    setFamilies((list) => [...list, { id, label: '', color: FAMILY_COLORS[list.length % FAMILY_COLORS.length] }]);
    requestAnimationFrame(() => document.getElementById(`fam-${id}`)?.focus());
  };

  return (
    <Section
      id="families"
      title={nl ? 'Families & tags' : 'Families & tags'}
      description={nl ? 'Je eigen manier om grondstoffen te ordenen, naast de standaardfamilies.' : 'Your own way to organise materials, next to the standard families.'}
    >
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <div>
          <p className="m-0 text-base font-medium text-ink">{nl ? 'Eigen geurfamilies' : 'Your scent families'}</p>
          <p className="m-0 mt-0.5 text-sm leading-snug text-muted">
            {nl ? 'Kies je bij een grondstof en filter je op in je voorraad.' : 'Pick them on a material and filter your stock by them.'}
          </p>
        </div>
        <SaveIndicator state={status} nl={nl} onRetry={retry} />
      </div>
      <ul className="m-0 grid list-none gap-2 border-b border-line px-5 py-3">
        {families.map((f) => {
          const clash = f.label.trim() && (builtIn(f.label) || duplicate(f));
          return (
            <li key={f.id}>
              <div className="flex items-center gap-2">
                <label className="relative size-[34px] shrink-0 cursor-pointer rounded-control border border-line" style={{ background: f.color }}>
                  <span className="sr-only">{nl ? `Kleur voor ${f.label || 'familie'}` : `Colour for ${f.label || 'family'}`}</span>
                  <input type="color" value={f.color} onChange={(e) => edit(f.id, { color: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                </label>
                <Input
                  id={`fam-${f.id}`}
                  aria-label={nl ? 'Naam van de familie' : 'Family name'}
                  placeholder={nl ? 'bv. Zeezout' : 'e.g. Sea salt'}
                  maxLength={30}
                  value={f.label}
                  aria-invalid={clash ? true : undefined}
                  onChange={(e) => edit(f.id, { label: e.target.value })}
                  className="min-w-0 flex-1"
                />
                <Button size="sm" variant="quiet" onClick={() => commit(families.filter((o) => o.id !== f.id))} aria-label={nl ? `Verwijder ${f.label || 'familie'}` : `Remove ${f.label || 'family'}`} className="h-[34px]">
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
              {clash && (
                <p className="m-0 mt-1 ml-[42px] text-sm text-warn">
                  {builtIn(f.label)
                    ? nl
                      ? 'Deze familie bestaat al als standaardfamilie en wordt niet dubbel bewaard.'
                      : 'This is already a standard family and won’t be saved twice.'
                    : nl
                      ? 'Deze naam staat er al.'
                      : 'You already have this one.'}
                </p>
              )}
            </li>
          );
        })}
        <li>
          <Button size="sm" variant="secondary" onClick={add} disabled={families.length >= MAX_FAMILIES}>
            <Plus className="size-3.5" aria-hidden="true" />
            {nl ? 'Familie toevoegen' : 'Add family'}
          </Button>
        </li>
      </ul>

      <TagManager nl={nl} initial={initialTags} ready={tagsReady} />
    </Section>
  );
}

function TagManager({ nl, initial, ready }: { nl: boolean; initial: { tag: string; count: number }[]; ready: boolean }) {
  const [tags, setTags] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = async (from: string, to: string) => {
    setBusy(true);
    const res = await renameTag(from, to).catch(() => ({ ok: false, changed: 0 }));
    setBusy(false);
    if (!res.ok) {
      pushToast({ message: nl ? 'Dat lukte niet. Probeer het opnieuw.' : 'That didn’t work. Try again.', tone: 'bad' });
      return;
    }
    setTags((list) => {
      /* Je kunt alleen een tag uit de lijst bewerken, dus hij staat erin. */
      const moved = list.find((t) => t.tag === from)!;
      const rest = list.filter((t) => t.tag !== from);
      if (!to.trim()) return rest;
      const target = rest.find((t) => t.tag.toLowerCase() === to.trim().toLowerCase());
      /* Samenvoegen telt ongeveer: een grondstof met beide tags telt maar één keer. */
      if (target) return rest.map((t) => (t === target ? { ...t, count: Math.max(t.count, moved.count) } : t));
      return [...rest, { tag: to.trim(), count: moved.count }].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    });
    setEditing(null);
    setConfirming(null);
    pushToast(
      to.trim()
        ? nl
          ? `Tag hernoemd op ${res.changed} ${res.changed === 1 ? 'grondstof' : 'grondstoffen'}.`
          : `Tag renamed on ${res.changed} ${res.changed === 1 ? 'material' : 'materials'}.`
        : nl
          ? `Tag verwijderd van ${res.changed} ${res.changed === 1 ? 'grondstof' : 'grondstoffen'}.`
          : `Tag removed from ${res.changed} ${res.changed === 1 ? 'material' : 'materials'}.`,
    );
  };

  return (
    <Row
      label={nl ? 'Tags' : 'Tags'}
      help={
        !ready
          ? nl
            ? 'Tags worden beschikbaar zodra de database is bijgewerkt.'
            : 'Tags become available once the database is updated.'
          : tags.length
            ? nl
              ? 'Klik een tag om hem op al je grondstoffen te hernoemen of te verwijderen.'
              : 'Click a tag to rename or remove it on all your materials.'
            : nl
              ? 'Nog geen tags. Je voegt ze toe bij het bewerken van een grondstof.'
              : 'No tags yet. Add them when editing a material.'
      }
      wide
    >
      {ready && tags.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {tags.map(({ tag, count }) =>
            editing === tag ? (
              <li key={tag} className="flex w-full flex-wrap items-center gap-2 rounded-control bg-fill p-2">
                <Input
                  autoFocus
                  aria-label={nl ? `Nieuwe naam voor ${tag}` : `New name for ${tag}`}
                  value={draft}
                  maxLength={30}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && draft.trim() && draft.trim() !== tag) apply(tag, draft);
                    if (e.key === 'Escape') setEditing(null);
                  }}
                  className="h-[32px] min-w-0 flex-1 basis-40"
                />
                <Button size="sm" variant="primary" disabled={busy || !draft.trim() || draft.trim() === tag} onClick={() => apply(tag, draft)}>
                  <Check className="size-3.5" aria-hidden="true" />
                  {nl ? 'Hernoem' : 'Rename'}
                </Button>
                {confirming === tag ? (
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => apply(tag, '')}>
                    {nl ? `Verwijder van ${count}` : `Remove from ${count}`}
                  </Button>
                ) : (
                  <Button size="sm" variant="quiet" disabled={busy} onClick={() => setConfirming(tag)}>
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    {nl ? 'Verwijder' : 'Remove'}
                  </Button>
                )}
                <Button size="sm" variant="quiet" onClick={() => setEditing(null)} aria-label={nl ? 'Annuleer' : 'Cancel'}>
                  <X className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            ) : (
              <li key={tag}>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(tag);
                    setDraft(tag);
                    setConfirming(null);
                  }}
                  className="group inline-flex h-[28px] items-center gap-1.5 rounded-full border border-line bg-solid px-2.5 text-sm text-ink transition-colors hover:border-accent/40 hover:bg-tint focus-visible:ring-3 focus-visible:ring-accent/35 focus-visible:outline-none"
                >
                  {tag}
                  <span className="tabular-nums text-muted">{count}</span>
                  <Pencil className="size-3 text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </Row>
  );
}
