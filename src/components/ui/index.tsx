import Link from 'next/link';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cx } from './cx';
import { Glide, GlideItem } from './Glide';
import { Spinner } from './Spinner';

export { cx } from './cx';
export { Spinner } from './Spinner';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';
type Size = 'md' | 'sm';

/*
 * Vier soorten knoppen, overal dezelfde betekenis:
 * primary = de ene hoofdactie van een scherm of paneel, secondary = elke andere knop,
 * quiet = een lichte actie in een rij of kop, danger = iets verwijderen of afwijzen.
 */
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:brightness-[1.08] active:brightness-95',
  secondary: 'btn-gray bg-fill text-ink hover:bg-[color-mix(in_srgb,var(--fill)_100%,var(--ink)_6%)]',
  quiet: 'bg-transparent text-accent-ink hover:bg-fill',
  danger: 'bg-danger/10 text-danger hover:bg-danger/15',
};

/* Op een telefoon minstens 44 px om op te tikken: gewone knoppen worden hoger, kleine krijgen een onzichtbare rand. */
const SIZES: Record<Size, string> = {
  md: 'h-9 px-3.5 max-sm:h-11',
  sm: 'h-7 px-2.5 text-sm max-sm:relative max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:-inset-y-2',
};

const BUTTON = [
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium [&_svg]:size-4 [&_svg]:shrink-0',
  'press hover:no-underline',
  'disabled:pointer-events-none disabled:opacity-40 aria-busy:pointer-events-none aria-busy:opacity-70',
].join(' ');

export function buttonClass(variant: Variant = 'secondary', size: Size = 'md', className?: string) {
  return cx(BUTTON, SIZES[size], VARIANTS[variant], className);
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: Variant;
  size?: Size;
}

/** Bezig: de Apple-indicator komt op de plek van het icoon; de knop houdt zijn breedte en tekst. */
export function Button({ variant, size, className, type = 'button', children, ...rest }: ButtonProps) {
  const busy = rest['aria-busy'] === true || rest['aria-busy'] === 'true';
  return (
    <button type={type} className={buttonClass(variant, size, cx(busy && '[&>svg:not(.spinner)]:hidden', className))} {...rest}>
      {busy && <Spinner size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

interface ButtonLinkProps {
  href: string;
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  className?: string;
  title?: string;
  target?: string;
  download?: boolean | string;
  onClick?: () => void;
}

/** Interne links via Next, ankers en externe links als gewone <a>. */
export function ButtonLink({ href, children, variant, size, className, ...rest }: ButtonLinkProps) {
  const cls = buttonClass(variant, size, className);
  return href.startsWith('/') ? (
    <Link href={href} className={cls} {...rest}>
      {children}
    </Link>
  ) : (
    <a href={href} className={cls} {...rest}>
      {children}
    </a>
  );
}

/** Het uiterlijk van een invoerveld, ook voor een AutoTextarea in een formulier. */
export const CONTROL =
  'field w-full rounded-control border border-transparent bg-fill px-3 transition-[background,border-color,box-shadow] duration-200 ' +
  'focus:border-accent focus:bg-solid focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-accent/25 ' +
  'aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/20 disabled:opacity-60';

export function Input({ className, ...rest }: ComponentPropsWithRef<'input'>) {
  return <input className={cx(CONTROL, 'h-9', className)} {...rest} />;
}

export function Select({ className, ...rest }: ComponentPropsWithRef<'select'>) {
  return <select className={cx(CONTROL, 'h-9', className)} {...rest} />;
}

export function Textarea({ className, mono, ...rest }: ComponentPropsWithRef<'textarea'> & { mono?: boolean }) {
  return <textarea className={cx(CONTROL, 'min-h-24 py-2', mono && 'font-mono text-sm', className)} {...rest} />;
}

interface FieldProps {
  label: ReactNode;
  htmlFor?: string;
  help?: ReactNode;
  error?: ReactNode;
  action?: ReactNode;
  className?: string;
  hidden?: boolean;
  children: ReactNode;
}

/** Geeft alleen aria-describedby IDs terug die ook echt in de DOM staan. */
export const describedBy = (id: string, help?: unknown, error?: unknown) =>
  [Boolean(help) && `${id}-h`, Boolean(error) && `${id}-e`].filter(Boolean).join(' ') || undefined;

export function Field({ label, htmlFor, help, error, action, className, hidden, children }: FieldProps) {
  return (
    <div className={cx('mb-4', className)} hidden={hidden}>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="block text-sm font-medium">
          {label}
        </label>
        {action}
      </div>
      {children}
      {help && (
        <p id={htmlFor ? `${htmlFor}-h` : undefined} className="mt-1 text-xs leading-snug text-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={htmlFor ? `${htmlFor}-e` : undefined} className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}


interface CardProps {
  children: ReactNode;
  title?: ReactNode;
  actions?: ReactNode;
  id?: string;
  className?: string;
  as?: 'section' | 'div';
  labelledBy?: string;
}

export function Card({ children, title, actions, id, className, as: Tag = 'section', labelledBy }: CardProps) {
  return (
    <Tag
      id={id}
      aria-labelledby={labelledBy}
      className={cx('card mb-4 rounded-card p-5', className)}
    >
      {(title || actions) && (
        <div className="mb-3 flex items-baseline justify-between gap-3">
          {title ? <h2 className="m-0 text-md font-semibold tracking-tight">{title}</h2> : <span />}
          {actions}
        </div>
      )}
      {children}
    </Tag>
  );
}

interface PageHeaderProps {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  /** De acties blijven ook op een smal scherm naast de titel staan (bv. één icoonknop "Meer"). */
  inline?: boolean;
  /** Alles op één regel, voor een werkblad dat de hoogte zelf nodig heeft (The Lab). `children` is dan de knop terug. */
  compact?: boolean;
}

export function PageHeader({ title, sub, actions, children, inline = false, compact = false }: PageHeaderProps) {
  if (compact)
    return (
      <header className="mb-1.5 flex flex-wrap items-center justify-between gap-x-4">
        <div className="flex min-w-0 flex-1 items-center gap-x-1.5">
          {children}
          <h1 className="m-0 min-w-0 truncate text-xl!">{title}</h1>
          {sub && <p className="m-0 ml-1.5 min-w-0 flex-1 truncate text-sm text-muted max-md:hidden">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      </header>
    );
  return (
    <header className={cx('mb-6 flex justify-between gap-x-6 gap-y-3', inline ? 'items-start sm:items-end' : 'flex-wrap items-end')}>
      <div className={cx('min-w-0', inline && 'flex-1')}>
        {children && <div className="mb-1 text-sm text-muted">{children}</div>}
        <h1 className="flex flex-wrap items-center gap-x-2.5 gap-y-1">{title}</h1>
        {sub && <p className="mt-1.5 max-w-[70ch] text-base text-muted">{sub}</p>}
      </div>
      {actions && <div className={cx('flex flex-wrap items-center gap-2', inline && 'shrink-0')}>{actions}</div>}
    </header>
  );
}

const PILL_TONES = {
  neutral: 'bg-fill text-muted',
  ok: 'bg-success/15 text-success-ink',
  warn: 'bg-warn/15 text-warn-ink',
  bad: 'bg-danger/15 text-danger',
  accent: 'bg-tint text-accent-ink',
} as const;

export type PillTone = keyof typeof PILL_TONES;

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: PillTone; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs leading-relaxed font-medium whitespace-nowrap', PILL_TONES[tone], className)}>
      {children}
    </span>
  );
}

const DOT_TONES: Record<PillTone, string> = {
  neutral: 'bg-muted/50',
  ok: 'bg-success',
  warn: 'bg-warn',
  bad: 'bg-danger',
  accent: 'bg-accent',
};

/** Status als bolletje met tekst: de vaste vorm voor de status van een idee of batch. */
/** `strong`: inkt in plaats van grijs, voor een status op een getinte rij (grijs haalt daar in donker geen 4,5:1, E2). */
export function Status({ children, tone = 'neutral', className, strong = false }: { children: ReactNode; tone?: PillTone; className?: string; strong?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-sm', strong ? 'text-ink' : 'text-muted', className)}>
      <span className={cx('size-1.5 shrink-0 rounded-full', DOT_TONES[tone])} aria-hidden="true" />
      {children}
    </span>
  );
}

const NOTE_TONES = {
  ok: 'bg-success/12 text-ink',
  bad: 'bg-danger/10 text-ink',
  warn: 'bg-warn/10 text-ink',
} as const;

export function Notice({ children, tone = 'ok', role }: { children: ReactNode; tone?: keyof typeof NOTE_TONES; role?: 'status' | 'alert' }) {
  return (
    <div role={role} className={cx('mb-4 rounded-card px-4 py-3 text-sm', NOTE_TONES[tone])}>
      {children}
    </div>
  );
}

export function Empty({ children, className, role }: { children: ReactNode; className?: string; role?: 'alert' }) {
  return (
    <div role={role} className={cx('card rounded-shell p-6 text-muted', className)}>{children}</div>
  );
}

/** Kaart voor een bibliotheek (startset, IFRA, allergenen). */
export const libraryCard = 'flex flex-col gap-1.5 rounded-card border border-line bg-fill p-4';

export interface ErrorSummaryProps {
  title: ReactNode;
  errors: Record<string, string | undefined>;
  prefix?: string;
  ref?: React.Ref<HTMLDivElement>;
}

export function ErrorSummary({ title, errors, prefix = '', ref }: ErrorSummaryProps) {
  /* Formulieren wissen een fout door de sleutel op undefined te zetten: die tellen niet mee. */
  const keys = Object.keys(errors).filter((key) => errors[key]);
  if (!keys.length) return null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="mb-4 rounded-card bg-danger/10 px-4 py-3"
    >
      <strong>{title}</strong>
      <ul className="mt-1 list-disc pl-6">
        {keys.map((key) => (
          <li key={key}>
            <a className="text-danger" href={`#${prefix}${key}`}>
              {errors[key]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Check({ label, className, ...rest }: ComponentPropsWithRef<'input'> & { label: ReactNode }) {
  return (
    <label className={cx('mb-2 flex items-center gap-3', className)}>
      <input type="checkbox" className="size-[18px] shrink-0 accent-[var(--blue)]" {...rest} />
      <span>{label}</span>
    </label>
  );
}

interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label?: string;
  /** Op een aanraakscherm 44 px hoge vakken (DESIGN.md: aanraakdoelen), bv. in een paneel dat je met één hand gebruikt. */
  touch?: boolean;
}

export function Segmented<T extends string>({ value, options, onChange, label, touch = false }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className={segBar}>
      <Glide value={value} kind="segment">
        {options.map((option) => (
          <GlideItem key={option.value} value={option.value}>
            <button
              type="button"
              aria-pressed={value === option.value}
              onClick={() => onChange(option.value)}
              className={cx(segItem(value === option.value, true), touch && 'pointer-coarse:h-11')}
            >
              {option.label}
            </button>
          </GlideItem>
        ))}
      </Glide>
    </div>
  );
}

/** Chips: kleine, togglebare keuzes (geuren, hoeveelheden, maten). */
export const chipClass = (active: boolean) =>
  cx(
    'press rounded-full px-3 py-1 text-sm',
    active ? 'bg-accent font-semibold text-on-accent' : 'bg-fill text-ink hover:text-ink',
  );

export const table = 'w-full border-collapse';
export const th = 'border-b border-line px-3 py-2 text-left text-xs font-medium whitespace-nowrap text-muted';
export const td = 'border-b border-line px-3 py-2 align-middle';
export const listCard = 'card overflow-hidden rounded-card';
/** Lijst die tot de rand van een Card loopt, zonder extra kader eromheen. */
export const flatList = 'm-0 -mx-5 -mb-5 list-none border-t border-line p-0';
export const flatRow = 'flex items-center justify-between gap-3 border-b border-line px-5 py-3 last:border-0';
export const listRow = 'flex items-center justify-between gap-3 border-b border-line px-4 py-2 last:border-0';
export const toolbar = 'mb-3 flex flex-wrap items-end gap-3';
/* Tabs als segment: een capsule met binnenin capsules (concentrische hoeken). Dekkend, want het hoort bij de inhoud. */
/* Twee soorten tabs. Paginatabs (tabBar) wisselen tussen delen van een scherm: een lijn met een streep onder het actieve deel.
   Een segment (segBar) filtert of wisselt de weergave van dezelfde inhoud. */
export const tabBar = 'mb-6 flex max-w-full gap-6 overflow-x-auto border-b border-line [scrollbar-width:none]';
/** `glide`: de streep of het gekozen vlak tekent Glide en schuift mee; de knop zelf kleurt dan enkel de tekst. */
export const tabItem = (active: boolean, glide = false) =>
  cx(
    'flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-base font-medium whitespace-nowrap no-underline transition-colors hover:no-underline',
    !glide && '-mb-px',
    active ? cx('text-ink', glide ? 'border-transparent' : 'border-accent') : 'border-transparent text-muted hover:text-ink',
  );
export const segBar = 'inline-flex max-w-full gap-0.5 overflow-x-auto rounded-control bg-fill p-0.5 [scrollbar-width:none]';
/** Het gekozen vlak in een segment: concentrisch met de balk (control - 2 px). */
export const segLens = 'seg-lens rounded-inner bg-seg-on shadow-soft';
export const segItem = (active: boolean, glide = false) =>
  cx(
    'flex h-7 shrink-0 items-center gap-1.5 rounded-inner px-3 text-sm font-medium whitespace-nowrap no-underline transition-[background,color,box-shadow] duration-200 hover:no-underline',
    active ? cx('text-ink', !glide && segLens) : 'text-muted hover:text-ink',
  );
export const stepList = 'mb-4 flex list-none flex-wrap gap-x-3 gap-y-1 p-0';
export const stepItem = (state: 'done' | 'now' | 'todo') =>
  cx(
    'flex items-center gap-1.5 text-sm',
    state === 'todo' && 'text-muted',
    state === 'now' && 'font-semibold',
  );
export const stepBullet = (state: 'done' | 'now' | 'todo') =>
  cx(
    'grid size-5 place-items-center rounded-full text-2xs',
    state === 'done' && 'bg-success/15 text-success-ink',
    state === 'now' && 'bg-accent text-on-accent',
    state === 'todo' && 'bg-fill text-muted',
  );
export const meta = 'font-mono text-sm text-muted';
export const libraryList = 'm-0 mt-2 grid list-none gap-2 p-0 [&_li]:grid [&_li]:gap-px';

export const fieldset = 'card mb-4 rounded-card p-4';
export const legend = 'px-2 font-semibold';
export const muted = 'text-muted';

export { Dialog, type DialogProps } from './Dialog';
export { Actions, Drawer, DrawerActions, useIsPhone, type DrawerProps, type DrawerSize } from './Drawer';
export { Panel, SaveErrorContext, SaveIndicator, type SaveState } from './Panel';
export { AutoTextarea } from './AutoTextarea';
