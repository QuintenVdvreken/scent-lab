'use client';
import { Spinner } from '@/components/ui/Spinner';

import { useActionState, useCallback, useEffect, useRef, useState, useTransition, type ChangeEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, Download, LayoutGrid, Plus, RotateCcw, X } from 'lucide-react';
import { saveSettings, updatePassword, importLegacy, deleteAccount } from '@/app/actions/prefs';
import type { FormState } from '@/app/actions/auth';
import { DEFAULT_BOARD, parseBoard, type BoardStage, type Stage } from '@/lib/batches/calc';
import { formatBatchNumber } from '@/lib/batches/batch';
import { LEVELS, LEVEL_LABEL } from '@/lib/experience';
import { lText } from '@/lib/i18n/wp/l';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { readPreferredAiModel } from '@/lib/ai/providers';
import { ACCENTS, CONC_RANGE, DEFAULT_CONCENTRATIONS, GLASS_RANGE, MAX_CONCENTRATIONS, parseAccountPrefs, type Accent, type Look } from '@/lib/prefs';
import AiModelPicker from '@/components/ai/AiModelPicker';
import type { Modules } from '@/lib/modules';
import { cx, ButtonLink, Input, Button, Select, Textarea, type SaveState } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

type L = Record<string, string>;

const STAGE_LABEL: Record<Stage, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

/** De munten in de keuzelijst; een andere code die iemand al had, blijft kiesbaar. */
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'DKK', 'SEK', 'NOK', 'PLN', 'CZK', 'INR', 'JPY'];
const CATS = ['1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12'];

export interface ProfileData {
  display_name: string | null;
  locale: string;
  theme: string;
  weigh_mode: string;
  currency: string;
  ifra_category: string;
  solvent: string;
  drops_per_ml: number;
  ml_per_spray: number;
  low_stock_g: number;
  batch_format: string;
  ai_enabled: boolean;
  ai_voice: boolean;
  layout?: Record<string, unknown> | null;
}

/* ---------- Secties en navigatie ---------- */

export function settingsSections(nl: boolean) {
  return [
    { id: 'profiel', label: nl ? 'Profiel' : 'Profile' },
    { id: 'weergave', label: nl ? 'Weergave' : 'Appearance' },
    { id: 'wegen', label: nl ? 'Wegen' : 'Weighing' },
    { id: 'grondstoffen', label: nl ? 'Grondstoffen' : 'Materials' },
    { id: 'batches', label: 'Batches' },
    { id: 'meldingen', label: nl ? 'Meldingen' : 'Notifications' },
    { id: 'lumen', label: 'Lumen' },
    { id: 'modules', label: nl ? 'Modules & agenda' : 'Modules & calendar' },
    { id: 'ideeenbord', label: nl ? 'Ideeënbord' : 'Idea board' },
    { id: 'families', label: nl ? 'Families & tags' : 'Families & tags' },
    { id: 'account', label: 'Account' },
  ];
}

/** Zijnavigatie: houdt bij welke sectie in beeld is; op smalle schermen een rij chips bovenaan. */
export function SettingsNav({ nl }: { nl: boolean }) {
  const sections = settingsSections(nl);
  const [active, setActive] = useState(sections[0].id);

  useEffect(() => {
    const nodes = sections.map((s) => document.getElementById(s.id)).filter((n): n is HTMLElement => Boolean(n));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-15% 0px -70% 0px' },
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [nl]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Op smalle schermen schuift de actieve chip mee in beeld. */
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !link || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({ left: link.offsetLeft - 16, behavior: 'smooth' });
  }, [active]);

  return (
    <nav
      aria-label={nl ? 'Secties' : 'Sections'}
      className="sticky top-12 z-20 -mx-[clamp(16px,3.5vw,32px)] mb-5 border-b border-line bg-app/85 px-[clamp(16px,3.5vw,32px)] py-2 backdrop-blur-xl lg:top-7 lg:mx-0 lg:mb-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
    >
      <ul ref={listRef} className="relative m-0 flex list-none gap-1 overflow-x-auto p-0 [scrollbar-width:none] lg:flex-col lg:gap-0.5">
        {sections.map((section) => (
          <li key={section.id} className="shrink-0">
            <a
              href={`#${section.id}`}
              aria-current={active === section.id ? 'true' : undefined}
              onClick={() => setActive(section.id)}
              className={cx(
                'block rounded-control px-3 py-1.5 text-sm whitespace-nowrap no-underline transition-colors',
                active === section.id ? 'bg-fill font-semibold text-ink' : 'text-muted hover:bg-fill/60 hover:text-ink',
              )}
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Section({ id, title, description, children, tone }: { id: string; title: string; description?: string; children: ReactNode; tone?: 'danger' }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 lg:scroll-mt-7">
      <div className="mb-2.5 px-1">
        <h2 id={`${id}-title`} className="m-0 text-lg font-semibold tracking-tight text-ink">
          {title}
        </h2>
        {description && <p className="m-0 mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      <div className={cx('card rounded-card', tone === 'danger' ? 'border-danger/30' : 'border-line')}>{children}</div>
    </section>
  );
}

/** Eén instelling: uitleg links, bediening rechts; op smalle schermen onder elkaar. */
export function Row({
  label,
  help,
  htmlFor,
  labelId,
  children,
  wide,
  end,
  className,
}: {
  label: ReactNode;
  help?: ReactNode;
  htmlFor?: string;
  labelId?: string;
  children: ReactNode;
  wide?: boolean;
  end?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'grid gap-3 border-b border-line px-5 py-4 last:border-0',
        end ? 'grid-cols-[minmax(0,1fr)_auto] items-center gap-6' : !wide && 'sm:grid-cols-[minmax(0,1fr)_minmax(0,290px)] sm:items-center sm:gap-8',
        className,
      )}
    >
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-base font-medium text-ink">
            {label}
          </label>
        ) : (
          <p id={labelId} className="m-0 text-base font-medium text-ink">
            {label}
          </p>
        )}
        {help && <p className="m-0 mt-0.5 text-sm leading-snug text-muted">{help}</p>}
      </div>
      <div className={cx('min-w-0', end && 'justify-self-end')}>{children}</div>
    </div>
  );
}

function Switch({
  id,
  name,
  defaultChecked,
  label,
  onChange,
}: {
  id: string;
  name: string;
  defaultChecked?: boolean;
  label?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <input
        id={id}
        name={name}
        type="checkbox"
        role="switch"
        aria-label={label}
        defaultChecked={defaultChecked}
        onChange={onChange}
        className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        className="flex h-[28px] w-[48px] items-center rounded-full bg-fill p-[3px] transition-colors duration-200 peer-checked:bg-accent peer-focus-visible:ring-3 peer-focus-visible:ring-accent/35 peer-checked:*:translate-x-[20px]"
      >
        <span className="size-[22px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] transition-transform duration-200 [transition-timing-function:var(--ease)]" />
      </span>
    </span>
  );
}

/** Keuzerondjes als gesegmenteerde knop: hoort gewoon bij het formulier. */
function RadioSegment({
  name,
  value,
  options,
  labelledBy,
  onPick,
}: {
  name: string;
  value: string;
  options: { value: string; label: string }[];
  labelledBy: string;
  onPick?: (value: string) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex w-full rounded-card bg-fill p-0.5">
      {options.map((option) => (
        <label key={option.value} className="relative flex-1">
          <input
            type="radio"
            name={name}
            value={option.value}
            defaultChecked={value === option.value}
            onChange={() => onPick?.(option.value)}
            className="peer sr-only"
          />
          <span className="flex h-[30px] cursor-pointer items-center justify-center rounded-control px-2 text-sm font-medium whitespace-nowrap text-muted transition-colors peer-checked:bg-solid peer-checked:text-ink peer-checked:shadow-soft peer-focus-visible:ring-3 peer-focus-visible:ring-accent/35">
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}

function UnitInput({ unit, className, ...rest }: React.ComponentProps<'input'> & { unit: string }) {
  return (
    <div className="relative">
      <Input {...rest} className={cx('pr-12 tabular-nums user-invalid:border-danger user-invalid:ring-3 user-invalid:ring-danger/20', className)} />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{unit}</span>
    </div>
  );
}

const ACCENT_SWATCH: Record<Accent, { color: string; nl: string; en: string }> = {
  blue: { color: '#0a7cff', nl: 'Blauw', en: 'Blue' },
  violet: { color: '#9b4de6', nl: 'Iris', en: 'Iris' },
  rose: { color: '#e0416c', nl: 'Roos', en: 'Rose' },
  amber: { color: '#c97a1e', nl: 'Amber', en: 'Amber' },
  green: { color: '#2f9a55', nl: 'Vetiver', en: 'Vetiver' },
  graphite: { color: '#55555a', nl: 'Grafiet', en: 'Graphite' },
};

/** Kleine voorvertoning van een uitstraling: dekkende vlakken of glas over een gloed. */
function LookTile({ value, label, current, onPick }: { value: Look; label: string; current: Look; onPick: (v: Look) => void }) {
  const liquid = value === 'liquid';
  const pane = liquid
    ? 'bg-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_2px_6px_rgba(40,30,10,.08)] backdrop-blur-sm'
    : 'bg-white shadow-[0_1px_2px_rgba(40,30,10,.06)]';
  return (
    <label className="group flex cursor-pointer flex-col items-center gap-1.5">
      <input type="radio" name="look" value={value} defaultChecked={current === value} onChange={() => onPick(value)} className="peer sr-only" />
      <span className="relative block h-[58px] w-full overflow-hidden rounded-card border border-line ring-accent ring-offset-2 ring-offset-solid transition-shadow peer-checked:ring-2 peer-focus-visible:ring-2">
        <span
          className="absolute inset-0"
          style={{
            background: liquid
              ? 'radial-gradient(70% 90% at 15% 10%, color-mix(in srgb, var(--blue) 45%, transparent), transparent 70%), radial-gradient(60% 80% at 95% 30%, rgba(255,170,120,.5), transparent 70%), radial-gradient(70% 70% at 60% 110%, rgba(120,210,200,.5), transparent 70%), #f6f5f3'
              : '#f6f5f3',
          }}
        />
        <span className={cx('absolute top-2 left-2 h-[calc(100%-16px)] w-6', liquid ? 'rounded-[7px]' : 'rounded-sm', pane)} />
        <span className={cx('absolute top-2 right-2 left-10 h-3', liquid ? 'rounded-[7px]' : 'rounded-sm', pane)} />
        <span className={cx('absolute top-7 right-2 left-10 h-6', liquid ? 'rounded-[7px]' : 'rounded-sm', pane)} />
        <span className="absolute top-3 left-3 h-1 w-4 rounded-full bg-accent" />
      </span>
      <span className="text-sm text-muted peer-checked:font-semibold peer-checked:text-ink">{label}</span>
    </label>
  );
}

/** Glassterkte zoals de doorzichtigheid op een Mac: schuif naar links voor dekkender, naar rechts voor meer glas. Je ziet het meteen. */
function GlassSlider({ initial, nl }: { initial: number; nl: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-muted">{nl ? 'Dekkend' : 'Solid'}</span>
      <input
        id="glass"
        name="glass"
        type="range"
        min={GLASS_RANGE[0]}
        max={GLASS_RANGE[1]}
        step={5}
        value={value}
        aria-valuetext={`${value}%`}
        onChange={(event) => {
          const next = Number(event.target.value);
          setValue(next);
          document.documentElement.style.setProperty('--glass-k', String(next / 100));
        }}
        className="h-5 min-w-0 flex-1 accent-[var(--blue)]"
      />
      <span className="text-xs text-muted">{nl ? 'Glas' : 'Glass'}</span>
      <output htmlFor="glass" className="w-[4ch] text-right text-sm text-ink tabular-nums">
        {value}%
      </output>
    </div>
  );
}

function ThemeTile({ value, label, current, onPick }: { value: string; label: string; current: string; onPick: (v: string) => void }) {
  const light = (
    <span className="absolute inset-0 bg-[#f5f5f7]">
      <span className="absolute top-2 left-2 h-[calc(100%-16px)] w-6 rounded-sm bg-white" />
      <span className="absolute top-2 right-2 left-10 h-3 rounded-sm bg-white" />
      <span className="absolute top-7 right-2 left-10 h-6 rounded-sm bg-white" />
      <span className="absolute top-3 left-3 h-1 w-4 rounded-full bg-accent" />
    </span>
  );
  const dark = (
    <span className="absolute inset-0 bg-[#1c1c1e]">
      <span className="absolute top-2 left-2 h-[calc(100%-16px)] w-6 rounded-sm bg-[#2c2c2e]" />
      <span className="absolute top-2 right-2 left-10 h-3 rounded-sm bg-[#2c2c2e]" />
      <span className="absolute top-7 right-2 left-10 h-6 rounded-sm bg-[#2c2c2e]" />
      <span className="absolute top-3 left-3 h-1 w-4 rounded-full bg-accent" />
    </span>
  );
  return (
    <label className="group flex cursor-pointer flex-col items-center gap-1.5">
      <input type="radio" name="theme" value={value} defaultChecked={current === value} onChange={() => onPick(value)} className="peer sr-only" />
      <span className="relative block h-[58px] w-full overflow-hidden rounded-card border border-line ring-accent ring-offset-2 ring-offset-solid transition-shadow peer-checked:ring-2 peer-focus-visible:ring-2">
        {value === 'dark' ? dark : value === 'light' ? light : (
          <>
            {light}
            <span className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">{dark}</span>
          </>
        )}
      </span>
      <span className="text-sm text-muted peer-checked:font-semibold peer-checked:text-ink">{label}</span>
    </label>
  );
}

/**
 * Zoekt het eerste veld dat echt niet kan en zegt welk en waarom. Een "stap" telt niet mee:
 * 4,9 g in een veld met stappen van 0,5 is een prima waarde en mag het bewaren niet blokkeren.
 */
function firstInvalid(form: HTMLFormElement, nl: boolean): string | null {
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || !el.willValidate) continue;
    const v = el.validity;
    if (v.valid || (v.stepMismatch && !v.rangeOverflow && !v.rangeUnderflow && !v.valueMissing && !v.badInput && !v.tooLong && !v.tooShort)) continue;
    const label = (el.id && form.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || el.getAttribute('aria-label') || el.name;
    const min = 'min' in el ? el.min : '';
    const max = 'max' in el ? el.max : '';
    const why = v.valueMissing
      ? nl ? 'mag niet leeg zijn' : 'can’t be empty'
      : v.rangeUnderflow
        ? nl ? `moet minstens ${min} zijn` : `must be at least ${min}`
        : v.rangeOverflow
          ? nl ? `mag hoogstens ${max} zijn` : `can be at most ${max}`
          : nl ? 'is geen geldige waarde' : 'isn’t a valid value';
    return nl ? `„${label}” ${why}.` : `“${label}” ${why}.`;
  }
  return null;
}

/* ---------- Instellingen met automatisch bewaren ---------- */

export function SettingsForm({
  L,
  p,
  level,
  calendarUrl,
  emailReady,
  modules,
}: {
  L: L;
  p: ProfileData;
  level: string;
  calendarUrl: string;
  /** Wat nu aan staat (ook voor wie nog nooit koos). */
  modules: Modules;
  /** Kan de server e-mails versturen (Resend en een afzender ingesteld)? */
  emailReady: boolean;
}) {
  const nl = p.locale === 'nl';
  const prefs = parseAccountPrefs(p.layout);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettings, {});
  const [, startTransition] = useTransition();
  const [status, setStatus] = useState<SaveState>('idle');
  const [problem, setProblem] = useState('');
  const [format, setFormat] = useState(p.batch_format);
  const [board, setBoard] = useState<BoardStage[]>(() => parseBoard(p.layout));
  const [conc, setConc] = useState(() => prefs.concentrations.map((c, i) => ({ key: i, label: c.label, pct: String(c.pct) })));
  const concKey = useRef(conc.length);
  const [copied, setCopied] = useState(false);
  const [collectionOn, setCollectionOn] = useState(modules.collection);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const formatOk = /\{(NN|NNN)\}/.test(format);

  useUnsavedChanges(status === 'pending' || status === 'saving');

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    /* Alleen aangeroepen terwijl het formulier er staat; bij het weggaan wordt de timer gewist. */
    const form = formRef.current!;
    if (!/\{(NN|NNN)\}/.test(String(new FormData(form).get('batch_format')))) {
      setProblem(L.errBatch);
      setStatus('error');
      return;
    }
    const issue = firstInvalid(form, nl);
    if (issue) {
      setProblem(issue);
      setStatus('error');
      return;
    }
    setProblem('');
    startTransition(() => action(new FormData(form)));
  }, [action, L.errBatch, nl]);

  const queue = useCallback(
    (delay = 650) => {
      setStatus('pending');
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [flush],
  );

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (pending) setStatus('saving');
  }, [pending]);
  useEffect(() => {
    if (state.info) setStatus('saved');
    else if (state.error) {
      setProblem(state.error);
      setStatus('error');
    }
  }, [state]);
  useEffect(() => {
    if (status !== 'saved') return;
    const t = setTimeout(() => setStatus('idle'), 1800);
    return () => clearTimeout(t);
  }, [status]);

  /* Thema, uitstraling, accent en dichtheid zie je meteen, nog voor de server antwoordt. */
  const preview = (key: 'theme' | 'accent' | 'density' | 'look', value: string) => {
    document.documentElement.dataset[key] = value;
  };

  const moveStage = (index: number, direction: -1 | 1) => {
    /* De knoppen aan de uiteinden zijn uitgeschakeld, dus het doel ligt altijd binnen de lijst. */
    const target = index + direction;
    const next = board.slice();
    [next[index], next[target]] = [next[target], next[index]];
    setBoard(next);
    queue();
  };

  const updateStage = (index: number, patch: Partial<BoardStage>) => {
    setBoard((current) => current.map((stage, i) => (i === index ? { ...stage, ...patch } : stage)));
  };

  const removeConc = (key: number) => {
    setConc((current) => current.filter((c) => c.key !== key));
    queue();
  };
  const addConc = () => {
    /* De knop is uitgeschakeld bij MAX_CONCENTRATIONS. */
    setConc((current) => [...current, { key: concKey.current++, label: '', pct: '' }]);
  };
  const resetConc = () => {
    setConc(DEFAULT_CONCENTRATIONS.map((c) => ({ key: concKey.current++, label: c.label, pct: String(c.pct) })));
    queue();
  };

  const copyCalendar = async () => {
    try {
      await navigator.clipboard.writeText(calendarUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* geen klembord: de link staat er nog om te selecteren */
    }
  };

  const batchPreview = formatOk ? formatBatchNumber(format, { date: new Date(), code: nl ? 'ZOMER' : 'SUMMER', seq: 1 }) : '—';
  const num = (v: number | null) => (v == null ? '' : String(v));

  return (
    <>
      <form
        ref={formRef}
        onChange={() => queue()}
        onBlur={() => status === 'pending' && flush()}
        onSubmit={(event) => {
          event.preventDefault();
          flush();
        }}
        noValidate
        className="grid gap-9"
      >
        <Section id="profiel" title={nl ? 'Profiel' : 'Profile'} description={nl ? 'Hoe Scent Lab je aanspreekt en hoeveel uitleg je krijgt.' : 'How Scent Lab addresses you and how much guidance you get.'}>
          <Row label={L.sName} htmlFor="display_name">
            <Input id="display_name" name="display_name" type="text" defaultValue={p.display_name ?? ''} maxLength={80} autoComplete="name" />
          </Row>
          <Row label={L.sLang} htmlFor="locale">
            <Select id="locale" name="locale" defaultValue={p.locale}>
              <option value="en">English</option>
              <option value="nl">Nederlands</option>
            </Select>
          </Row>
          <Row label={L.sLevel} htmlFor="experience" help={L.sLevelHelp}>
            <Select id="experience" name="experience" defaultValue={level}>
              {!level && <option value="">{L.sLevelNone}</option>}
              {LEVELS.map((item) => (
                <option key={item} value={item}>
                  {L[LEVEL_LABEL[item]]}
                </option>
              ))}
            </Select>
          </Row>
        </Section>

        <Section id="weergave" title={nl ? 'Weergave' : 'Appearance'} description={nl ? 'Je ziet elke keuze meteen.' : 'Every choice shows right away.'}>
          <Row
            label={nl ? 'Stijl' : 'Style'}
            labelId="look-label"
            help={nl ? 'Klassiek is rustig en dekkend. Liquid glass maakt vlakken doorschijnend boven een zachte gloed in je accentkleur.' : 'Classic is calm and solid. Liquid glass turns surfaces translucent over a soft glow in your accent colour.'}
            wide
          >
            <div role="radiogroup" aria-labelledby="look-label" className="grid max-w-[420px] grid-cols-2 gap-3">
              <LookTile value="classic" label={nl ? 'Klassiek' : 'Classic'} current={prefs.look} onPick={(v) => preview('look', v)} />
              <LookTile value="liquid" label="Liquid glass" current={prefs.look} onPick={(v) => preview('look', v)} />
            </div>
          </Row>
          <Row
            label={nl ? 'Glassterkte' : 'Glass strength'}
            htmlFor="glass"
            /* Alleen bij Liquid glass; verborgen telt het veld nog mee, zodat je keuze bewaard blijft. */
            className="[html[data-look=classic]_&]:hidden"
            help={nl ? 'Hoe doorschijnend Liquid glass is, voor alle vlakken tegelijk. Menu\'s blijven altijd leesbaar.' : 'How translucent Liquid glass is, for every surface at once. Menus always stay readable.'}
          >
            <GlassSlider initial={prefs.glass} nl={nl} />
          </Row>
          <Row label={L.sTheme} labelId="theme-label" wide>
            <div role="radiogroup" aria-labelledby="theme-label" className="grid max-w-[420px] grid-cols-3 gap-3">
              <ThemeTile value="system" label={nl ? 'Automatisch' : 'Automatic'} current={p.theme} onPick={(v) => preview('theme', v)} />
              <ThemeTile value="light" label={L.themeLight} current={p.theme} onPick={(v) => preview('theme', v)} />
              <ThemeTile value="dark" label={L.themeDark} current={p.theme} onPick={(v) => preview('theme', v)} />
            </div>
          </Row>
          <Row label={nl ? 'Accentkleur' : 'Accent colour'} labelId="accent-label" help={nl ? 'Voor knoppen, links en geselecteerde items.' : 'For buttons, links and selected items.'}>
            <div role="radiogroup" aria-labelledby="accent-label" className="flex flex-wrap gap-2.5 sm:justify-end">
              {ACCENTS.map((accent) => (
                <label key={accent} title={ACCENT_SWATCH[accent][nl ? 'nl' : 'en']} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="accent"
                    value={accent}
                    defaultChecked={prefs.accent === accent}
                    onChange={() => preview('accent', accent)}
                    aria-label={ACCENT_SWATCH[accent][nl ? 'nl' : 'en']}
                    className="peer sr-only"
                  />
                  <span
                    className="block size-7 rounded-full ring-offset-2 ring-offset-solid transition-transform peer-checked:ring-2 peer-checked:ring-[var(--swatch)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--swatch)] hover:scale-110"
                    style={{ background: ACCENT_SWATCH[accent].color, ['--swatch' as string]: ACCENT_SWATCH[accent].color }}
                  />
                  <Check className="pointer-events-none absolute inset-0 m-auto size-3.5 text-white opacity-0 peer-checked:opacity-100" strokeWidth={3} aria-hidden="true" />
                </label>
              ))}
            </div>
          </Row>
          <Row label={nl ? 'Dichtheid' : 'Density'} labelId="density-label" help={nl ? 'Compact toont meer op één scherm.' : 'Compact fits more on one screen.'}>
            <RadioSegment
              name="density"
              value={prefs.density}
              labelledBy="density-label"
              onPick={(v) => preview('density', v)}
              options={[
                { value: 'comfortable', label: nl ? 'Ruim' : 'Comfortable' },
                { value: 'compact', label: 'Compact' },
              ]}
            />
          </Row>
          <Row label={nl ? 'Startpagina' : 'Start page'} htmlFor="start_page" help={nl ? 'Waar je landt na het inloggen.' : 'Where you land after signing in.'}>
            <Select id="start_page" name="start_page" defaultValue={prefs.startPage}>
              <option value="dashboard">{L.dashboard}</option>
              <option value="atelier">{L.atelier}</option>
              <option value="batches">{L.batches}</option>
              <option value="materials">{L.materials}</option>
            </Select>
          </Row>
          <Row
            label={nl ? 'Mijlpalen en vieringen' : 'Milestones and celebrations'}
            htmlFor="playful"
            help={nl ? 'Badges op je dashboard en een klein feestje als een idee een stap verder gaat.' : 'Badges on your dashboard and a small celebration when an idea moves forward.'}
            end
          >
            <Switch id="playful" name="playful" defaultChecked={prefs.playful} />
          </Row>
          <Row
            label={nl ? 'Dashboard' : 'Dashboard'}
            help={nl ? 'Kies welke blokken je ziet en in welke volgorde.' : 'Choose which blocks you see and in what order.'}
            end
          >
            <ButtonLink href="/app?edit=1" size="sm" variant="secondary">
              <LayoutGrid className="size-3.5" aria-hidden="true" />
              {nl ? 'Dashboard aanpassen' : 'Customize dashboard'}
            </ButtonLink>
          </Row>
        </Section>

        <Section id="wegen" title={nl ? 'Wegen' : 'Weighing'} description={nl ? 'Hoe precies je weegschaal is en hoe je doseert.' : 'How precise your scale is and how you dose.'}>
          <Row label={nl ? 'Weegprecisie' : 'Scale precision'} labelId="weigh-label" help={nl ? 'Zo nauwkeurig toont het lab gewichten.' : 'How precisely the lab shows weights.'}>
            <RadioSegment
              name="weigh_mode"
              value={p.weigh_mode}
              labelledBy="weigh-label"
              options={[
                { value: 'g3', label: nl ? '0,001 g' : '0.001 g' },
                { value: 'g2', label: nl ? '0,01 g' : '0.01 g' },
                { value: 'drops', label: nl ? 'Druppels' : 'Drops' },
              ]}
            />
          </Row>
          <Row label={L.sDrops} htmlFor="drops_per_ml" help={nl ? 'Hangt af van je pipet; meestal 20.' : 'Depends on your pipette; usually 20.'}>
            <UnitInput unit={nl ? 'dr/ml' : 'dr/ml'} id="drops_per_ml" name="drops_per_ml" type="number" min={5} max={60} step="0.5" defaultValue={p.drops_per_ml} />
          </Row>
          <Row label={L.sSpray} htmlFor="ml_per_spray" help={nl ? 'Om in te schatten hoeveel sprays een flesje geeft.' : 'To estimate how many sprays a bottle holds.'}>
            <UnitInput unit="ml" id="ml_per_spray" name="ml_per_spray" type="number" min={0.01} max={1} step="0.01" defaultValue={p.ml_per_spray} />
          </Row>
        </Section>

        <Section id="grondstoffen" title={nl ? 'Grondstoffen' : 'Materials'} description={nl ? 'Standaarden voor veiligheid, verdunning en voorraad.' : 'Defaults for safety, dilution and stock.'}>
          <Row label={L.sIfra} htmlFor="ifra_category" help={L.sIfraHelp}>
            <Select id="ifra_category" name="ifra_category" defaultValue={p.ifra_category}>
              {CATS.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </Select>
          </Row>
          <Row label={L.sSolvent} htmlFor="solvent" help={nl ? 'Waarmee je verdunt, bv. ethanol of DPG.' : 'What you dilute with, e.g. ethanol or DPG.'}>
            <Input id="solvent" name="solvent" type="text" required maxLength={40} defaultValue={p.solvent} />
          </Row>
          <Row label={nl ? 'Valuta' : 'Currency'} htmlFor="currency" help={nl ? 'Voor prijzen en kosten per batch.' : 'For prices and the cost of a batch.'}>
            <Select id="currency" name="currency" defaultValue={p.currency}>
              {/* Een code die je vroeger zelf typte, blijft staan. */}
              {[...new Set([...CURRENCIES, p.currency])].map((code) => (
                <option key={code}>{code}</option>
              ))}
            </Select>
          </Row>
          <Row label={L.sLowStock} htmlFor="low_stock_g" help={L.sLowStockHelp}>
            <UnitInput unit="g" id="low_stock_g" name="low_stock_g" type="number" min={0} step="any" defaultValue={p.low_stock_g ?? 5} />
          </Row>
        </Section>

        <Section
          id="batches"
          title="Batches"
          description={nl ? 'Standaarden voor elke nieuwe batch. Per idee kun je ze nog overschrijven.' : 'Defaults for every new batch. You can still override them per idea.'}
        >
          <Row label={L.sBatchFmt} htmlFor="batch_format" help={L.sBatchHelp}>
            <Input
              id="batch_format"
              name="batch_format"
              type="text"
              value={format}
              aria-invalid={!formatOk}
              onChange={(event) => setFormat(event.target.value)}
              className="tabular-nums"
            />
            <p className="m-0 mt-1.5 text-sm text-muted">
              {L.sBatchPreview}: <span className="rounded-control bg-fill px-1.5 py-0.5 font-medium text-ink tabular-nums">{batchPreview}</span>
            </p>
          </Row>
          <Row label={nl ? 'Standaard batchgrootte' : 'Default batch size'} htmlFor="default_target_g" help={nl ? 'Staat al ingevuld als je een batch start.' : 'Prefilled when you start a batch.'}>
            <UnitInput unit="g" id="default_target_g" name="default_target_g" type="number" min={0.5} step="any" placeholder={nl ? 'Geen' : 'None'} defaultValue={num(prefs.defaultTargetG)} />
          </Row>
          <Row label={nl ? 'Standaard flesje' : 'Default bottle'} htmlFor="default_bottle_ml" help={nl ? 'Voor batches in flesjes.' : 'For batches made in bottles.'}>
            <UnitInput unit="ml" id="default_bottle_ml" name="default_bottle_ml" type="number" min={0.5} step="any" placeholder={nl ? 'Geen' : 'None'} defaultValue={num(prefs.defaultBottleMl)} />
          </Row>
          <Row label={nl ? 'Rijpingstijd' : 'Maturation time'} htmlFor="default_maturation_days" help={nl ? 'Hoelang een batch rijpt voor je filtert.' : 'How long a batch matures before you filter.'}>
            <UnitInput unit={nl ? 'dagen' : 'days'} id="default_maturation_days" name="default_maturation_days" type="number" min={1} max={365} step="1" placeholder="28" defaultValue={num(prefs.defaultMaturationDays)} />
          </Row>
          <Row label={nl ? 'Weegtolerantie' : 'Weighing tolerance'} htmlFor="tolerance_pct" help={nl ? 'Wanneer een afwijking bij het wegen een waarschuwing krijgt.' : 'When a weighing deviation gets a warning.'}>
            <UnitInput unit="%" id="tolerance_pct" name="tolerance_pct" type="number" min={0.1} max={25} step="0.1" placeholder="1" defaultValue={num(prefs.tolerancePct)} />
          </Row>
          <Row
            label={nl ? 'Concentraties in The Lab' : 'Concentrations in The Lab'}
            help={
              nl
                ? 'De concentraties voor een parfum bij "Wat wordt het?" in The Lab: hoeveel concentraat er in je flesje gaat. Geef ze een eigen naam en sterkte; je kunt er ook altijd een eigen percentage typen.'
                : 'The perfume strengths under "What will it be?" in The Lab: how much concentrate goes into your bottle. Give them your own name and strength; you can always type a custom percentage too.'
            }
            wide
          >
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {conc.map((c, index) => (
                <li key={c.key} className="flex items-center gap-2 rounded-card bg-fill py-1.5 pr-1.5 pl-3">
                  <Input
                    name={`conc_${index}_label`}
                    type="text"
                    aria-label={nl ? `Naam van concentratie ${index + 1}` : `Name of concentration ${index + 1}`}
                    value={c.label}
                    placeholder={nl ? 'Naam, bv. EDP' : 'Name, e.g. EDP'}
                    maxLength={16}
                    onChange={(event) => setConc((cur) => cur.map((x) => (x.key === c.key ? { ...x, label: event.target.value } : x)))}
                    className="h-[30px] min-w-0 flex-1 bg-solid"
                  />
                  <div className="w-28 shrink-0">
                    <UnitInput
                      unit="%"
                      name={`conc_${index}_pct`}
                      type="number"
                      min={CONC_RANGE[0]}
                      max={CONC_RANGE[1]}
                      step="any"
                      inputMode="decimal"
                      aria-label={nl ? `Percentage van concentratie ${index + 1}` : `Percentage of concentration ${index + 1}`}
                      value={c.pct}
                      placeholder="18"
                      onChange={(event) => setConc((cur) => cur.map((x) => (x.key === c.key ? { ...x, pct: event.target.value } : x)))}
                      className="h-[30px] bg-solid"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() => removeConc(c.key)}
                    aria-label={nl ? `Verwijder ${c.label || `concentratie ${index + 1}`}` : `Remove ${c.label || `concentration ${index + 1}`}`}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
            {conc.length === 0 && (
              <p className="m-0 text-sm text-muted">
                {nl ? 'Zonder eigen concentraties toont The Lab EDT 10%, EDP 18% en Extrait 25%.' : 'Without your own concentrations, The Lab shows EDT 10%, EDP 18% and Extrait 25%.'}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <Button size="sm" variant="quiet" onClick={addConc} disabled={conc.length >= MAX_CONCENTRATIONS}>
                <Plus className="size-3.5" aria-hidden="true" />
                {nl ? 'Concentratie toevoegen' : 'Add concentration'}
              </Button>
              <Button size="sm" variant="quiet" onClick={resetConc}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {nl ? 'EDT, EDP en Extrait terugzetten' : 'Restore EDT, EDP and Extrait'}
              </Button>
              {conc.length >= MAX_CONCENTRATIONS && (
                <span className="text-xs text-muted">{nl ? `Hoogstens ${MAX_CONCENTRATIONS}.` : `At most ${MAX_CONCENTRATIONS}.`}</span>
              )}
            </div>
          </Row>
          <Row label={L.sBoard} help={L.sBoardHelp} wide>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {board.map((stage, index) => (
                <li key={stage.key} className="flex items-center gap-2 rounded-card bg-fill py-1.5 pr-1.5 pl-3">
                  <input type="hidden" name={`board_${index}_key`} value={stage.key} />
                  <span className="w-4 shrink-0 text-xs text-muted tabular-nums">{index + 1}</span>
                  <Input
                    id={`board_${index}_label`}
                    name={`board_${index}_label`}
                    type="text"
                    aria-label={L[STAGE_LABEL[stage.key]]}
                    value={stage.label ?? ''}
                    placeholder={L[STAGE_LABEL[stage.key]]}
                    maxLength={24}
                    onChange={(event) => updateStage(index, { label: event.target.value })}
                    className={cx('h-[30px] min-w-0 flex-1 bg-solid', stage.hidden && 'opacity-55')}
                  />
                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-sm text-muted">
                    <input
                      type="checkbox"
                      name={`board_${index}_show`}
                      checked={!stage.hidden}
                      onChange={(event) => updateStage(index, { hidden: !event.target.checked })}
                      className="size-4 accent-[var(--blue)]"
                    />
                    <span className="max-sm:sr-only">{L.sBoardShow}</span>
                  </label>
                  <span className="flex shrink-0">
                    <Button size="sm" variant="quiet" disabled={index === 0} onClick={() => moveStage(index, -1)} aria-label={`${L.sBoardUp}: ${L[STAGE_LABEL[stage.key]]}`}>
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="quiet"
                      disabled={index === board.length - 1}
                      onClick={() => moveStage(index, 1)}
                      aria-label={`${L.sBoardDown}: ${L[STAGE_LABEL[stage.key]]}`}
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                    </Button>
                  </span>
                </li>
              ))}
            </ol>
            <Button
              size="sm"
              variant="quiet"
              className="mt-2 justify-self-start"
              onClick={() => {
                setBoard(DEFAULT_BOARD.map((stage) => ({ ...stage })));
                queue();
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {L.sBoardReset}
            </Button>
          </Row>
        </Section>

        <Section
          id="meldingen"
          title={nl ? 'Meldingen' : 'Notifications'}
          description={nl ? 'Het belletje bovenaan houdt je op de hoogte; e-mail is optioneel.' : 'The bell at the top keeps you posted; email is optional.'}
        >
          <Row label={nl ? 'Batch klaar om te filteren' : 'Batch ready to filter'} htmlFor="notify_mature" help={nl ? 'Als de maceratie van een batch erop zit of bijna.' : 'When a batch has finished macerating, or nearly.'} end>
            <Switch id="notify_mature" name="notify_mature" defaultChecked={prefs.notify.mature} />
          </Row>
          {/* WP-F: ruikschema */}
          <Row label={L.fNotifySmell} htmlFor="notify_smell" help={L.fNotifySmellHelp} end>
            <Switch id="notify_smell" name="notify_smell" defaultChecked={prefs.notify.smell} />
          </Row>
          <Row label={nl ? 'Bijna op' : 'Running low'} htmlFor="notify_stock" help={nl ? 'Als een grondstof onder je voorraadgrens zakt of niet genoeg is voor een geplande batch.' : 'When a material drops below your stock limit or is short for a planned batch.'} end>
            <Switch id="notify_stock" name="notify_stock" defaultChecked={prefs.notify.stock} />
          </Row>
          <Row label={nl ? 'Vooraf laten weten' : 'Heads-up'} htmlFor="notify_soon_days" help={nl ? 'Hoeveel dagen voor het einde van de maceratie je al een seintje krijgt.' : 'How many days before maceration ends you get a heads-up.'}>
            <Select id="notify_soon_days" name="notify_soon_days" defaultValue={String(prefs.notify.soonDays)}>
              {[0, 1, 2, 3, 5, 7, 14].map((d) => (
                <option key={d} value={d}>
                  {d === 0 ? (nl ? 'Pas als hij klaar is' : 'Only when ready') : nl ? `${d} ${d === 1 ? 'dag' : 'dagen'} vooraf` : `${d} ${d === 1 ? 'day' : 'days'} before`}
                </option>
              ))}
            </Select>
          </Row>
          {emailReady ? (
            <Row
              label={nl ? 'Dagelijkse e-mail' : 'Daily email'}
              htmlFor="notify_email"
              help={nl ? 'Elke ochtend een mailtje, enkel als er iets nieuws is.' : 'A short email each morning, only when something is new.'}
              end
            >
              <Switch id="notify_email" name="notify_email" defaultChecked={prefs.notify.email} />
            </Row>
          ) : (
            /* Zonder mailserver tonen we geen schakelaar die niets doet; een eerdere keuze blijft wel bewaard. */
            prefs.notify.email && <input type="hidden" name="notify_email" value="on" />
          )}
        </Section>

        <Section id="lumen" title="Lumen" description={nl ? 'Je AI-assistent in het atelier en het lab.' : 'Your AI assistant in the atelier and lab.'}>
          <Row label={L.sAiOn} htmlFor="ai_enabled" help={<>{(nl ? eNl : eEn).eSettingsAiHelp} <a href="/privacy#ai" className="text-accent-ink underline">{(nl ? eNl : eEn).eSettingsPrivacy}</a>.</>} end>
            <Switch id="ai_enabled" name="ai_enabled" defaultChecked={p.ai_enabled} />
          </Row>
          <Row label={L.sAiVoice} htmlFor="ai_voice" help={nl ? 'Lumen leest antwoorden voor.' : 'Lumen reads answers aloud.'} end>
            <Switch id="ai_voice" name="ai_voice" defaultChecked={p.ai_voice} />
          </Row>
          <Row
            label={nl ? 'Voorkeursmodel' : 'Preferred model'}
            htmlFor="ai_model"
            help={nl ? 'Op automatisch kiest Lumen zelf een model en wisselt het als dat model even niet beschikbaar is.' : 'On automatic, Lumen picks a model and switches when that model is briefly unavailable.'}
          >
            <AiModelPicker id="ai_model" name="ai_model" nl={nl} value={readPreferredAiModel(p.layout)} />
          </Row>
          <Row label={nl ? 'Lengte' : 'Length'} labelId="lumen_length-label" help={nl ? 'Kort en to the point, of met meer uitleg.' : 'Short and to the point, or with more explanation.'}>
            <RadioSegment
              name="lumen_length"
              labelledBy="lumen_length-label"
              value={prefs.lumen.length}
              options={[
                { value: 'short', label: nl ? 'Kort' : 'Short' },
                { value: 'detailed', label: nl ? 'Uitgebreid' : 'Detailed' },
              ]}
            />
          </Row>
          <Row label={nl ? 'Toon' : 'Tone'} labelId="lumen_style-label" help={nl ? 'Technisch spreekt in materialen en percentages, beeldend in sferen en beelden.' : 'Technical talks materials and percentages, evocative talks moods and images.'}>
            <RadioSegment
              name="lumen_style"
              labelledBy="lumen_style-label"
              value={prefs.lumen.style}
              options={[
                { value: 'technical', label: nl ? 'Technisch' : 'Technical' },
                { value: 'balanced', label: nl ? 'Gemengd' : 'Balanced' },
                { value: 'evocative', label: nl ? 'Beeldend' : 'Evocative' },
              ]}
            />
          </Row>
          <Row label={nl ? 'Eigen voorstellen' : 'Own suggestions'} labelId="lumen_initiative-label" help={nl ? 'Hoe vaak Lumen uit zichzelf iets voorstelt.' : 'How often Lumen suggests something on its own.'}>
            <RadioSegment
              name="lumen_initiative"
              labelledBy="lumen_initiative-label"
              value={prefs.lumen.initiative}
              options={[
                { value: 'quiet', label: nl ? 'Nooit' : 'Never' },
                { value: 'normal', label: nl ? 'Soms' : 'Sometimes' },
                { value: 'active', label: nl ? 'Vaak' : 'Often' },
              ]}
            />
          </Row>
        </Section>

        <Section
          id="modules"
          title={nl ? 'Modules & agenda' : 'Modules & calendar'}
          description={nl ? 'Het lab staat altijd aan. Deze delen zet je erbij als je ze gebruikt; uitzetten wist niets.' : 'The lab is always on. Add these when you use them; turning one off deletes nothing.'}
        >
          <Row
            label={nl ? 'Je neus' : 'Your nose'}
            htmlFor="module_nose"
            help={nl ? 'Geurdagboek, neustraining en blindtests.' : 'Scent journal, nose training and blind tests.'}
            end
          >
            <Switch id="module_nose" name="module_nose" defaultChecked={modules.nose} />
          </Row>
          <Row
            label={nl ? 'Collectie' : 'Collection'}
            htmlFor="module_collection"
            help={nl ? 'Parfums die je hebt, en afgewerkte batches als fles in je rek.' : 'Perfumes you own, and finished batches as a bottle on your shelf.'}
            end
          >
            <Switch
              id="module_collection"
              name="module_collection"
              defaultChecked={modules.collection}
              onChange={(event) => setCollectionOn(event.currentTarget.checked)}
            />
          </Row>
          {collectionOn && (
            <Row label={L.sMixlab} htmlFor="mixlab" help={nl ? 'Parfums uit je collectie samen sprayen tot een eigen layering.' : 'Spray perfumes from your collection together into your own layering.'} end>
              <Switch id="mixlab" name="mixlab" defaultChecked={modules.mixlab} />
            </Row>
          )}
          <Row label={L.sCalendar} help={L.sCalendarHelp} wide>
            <div className="flex gap-2">
              <Input readOnly value={calendarUrl} aria-label={L.sCalendar} onFocus={(event) => event.target.select()} className="min-w-0 flex-1 text-sm text-muted" />
              <Button size="sm" onClick={copyCalendar} className="h-[34px] shrink-0">
                {copied ? <Check className="size-3.5 text-success-ink" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                {copied ? (nl ? 'Gekopieerd' : 'Copied') : nl ? 'Kopieer' : 'Copy'}
              </Button>
            </div>
          </Row>
        </Section>
      </form>

      <SaveStatus status={status} problem={problem} nl={nl} onRetry={flush} />
    </>
  );
}

/** Zwevende status: je hoeft nergens heen te scrollen om te zien of iets bewaard is. */
function SaveStatus({ status, problem, nl, onRetry }: { status: SaveState; problem: string; nl: boolean; onRetry: () => void }) {
  if (status === 'idle') return null;
  const busy = status === 'pending' || status === 'saving';
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--dock)+20px)] z-40 flex justify-center px-4 lg:justify-end lg:pr-8">
      <div
        role="status"
        className={cx(
          'popover pointer-events-auto flex max-w-[min(440px,100%)] animate-pop-in items-center gap-2 rounded-full border px-4 py-2 text-sm shadow-lift',
          status === 'error' ? 'border-danger/30 text-danger' : 'border-line text-ink',
        )}
      >
        {busy && <Spinner size={14} className="text-muted" />}
        {status === 'saved' && <Check className="size-3.5 text-success-ink" aria-hidden="true" />}
        {/* Elke fout zet ook een uitleg (problem), dus die staat er altijd bij. */}
        <span className="min-w-0 truncate">
          {busy ? (nl ? 'Bewaren…' : 'Saving…') : status === 'saved' ? (nl ? 'Bewaard' : 'Saved') : problem}
        </span>
        {status === 'error' && (
          <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline underline-offset-2">
            {nl ? 'Opnieuw' : 'Retry'}
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- Account ---------- */

/* Het effect loopt alleen als er een nieuw antwoord is; een fout staat al in de rij zelf. */
function useFeedback(state: FormState) {
  useEffect(() => {
    if (state.info) pushToast({ message: state.info, tone: 'ok' });
  }, [state]);
}

function PasswordRow({ L }: { L: L }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePassword, {});
  useFeedback(state);
  return (
    <Row label={L.sPassword} htmlFor="pw" help={state.error ? <span className="text-danger">{state.error}</span> : L.sNewPassword}>
      <form action={action} className="flex gap-2">
        <Input id="pw" name="password" type="password" minLength={8} autoComplete="new-password" required className="min-w-0 flex-1" />
        <Button type="submit" size="sm" disabled={pending} className="h-[34px] shrink-0">
          {pending ? <Spinner size={14} /> : null}
          {L.save}
        </Button>
      </form>
    </Row>
  );
}

function ImportRow({ L, nl }: { L: L; nl: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(importLegacy, {});
  useFeedback(state);
  return (
    <Row label={L.sImport} help={lText(nl).lImportOld} wide>
      <details className="group">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-accent-ink [&::-webkit-details-marker]:hidden">
          {nl ? 'Gegevens plakken' : 'Paste data'}
        </summary>
        <form action={action} className="mt-3 grid gap-2">
          <p className="m-0 text-sm text-muted">{L.sImportHelp}</p>
          <Textarea id="json" name="json" spellCheck={false} aria-label={L.sImport} mono />
          {state.error && <p className="m-0 text-sm text-danger">{state.error}</p>}
          <Button type="submit" size="sm" disabled={pending} className="justify-self-start">
            {L.importBtn}
          </Button>
        </form>
      </details>
    </Row>
  );
}

function DeleteRow({ L }: { L: L }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccount, {});
  const [word, setWord] = useState('');
  return (
    <Row label={L.sDelete} htmlFor="confirm" help={state.error ? <span className="text-danger">{state.error}</span> : L.sDeleteHelp}>
      <form action={action} className="flex gap-2">
        <Input id="confirm" name="confirm" type="text" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} placeholder={L.deleteWord} className="min-w-0 flex-1" />
        <Button type="submit" size="sm" variant="danger" disabled={pending || word.trim() !== L.deleteWord} className="h-[34px] shrink-0">
          {L.deleteBtn}
        </Button>
      </form>
    </Row>
  );
}

export function AccountSettings({ L, nl, email }: { L: L; nl: boolean; email: string }) {
  return (
    <Section id="account" title="Account" description={email}>
      <PasswordRow L={L} />
      <Row label={L.sExport} help={nl ? 'Al je formules, grondstoffen, batches en notities in één bestand.' : 'All your formulas, materials, batches and notes in one file.'} end>
        <div className="flex flex-wrap justify-end gap-2">
        <ButtonLink href="/api/export" size="sm">
          <Download className="size-3.5" aria-hidden="true" />
          {nl ? 'Download JSON' : 'Download JSON'}
        </ButtonLink>
        <ButtonLink href="/api/materials/export" size="sm">
          <Download className="size-3.5" aria-hidden="true" />
          {(nl ? eNl : eEn).eExportCsv}
        </ButtonLink>
        </div>
      </Row>
      <ImportRow L={L} nl={nl} />
      <DeleteRow L={L} />
    </Section>
  );
}
