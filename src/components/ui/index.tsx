import Link from 'next/link';
import type { ComponentPropsWithRef, ReactNode } from 'react';

/** Voegt classnamen samen zonder lege waarden. */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

type Variant = 'primary' | 'tinted' | 'quiet' | 'danger' | 'outline';
type Size = 'md' | 'sm';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  tinted: 'bg-tint text-accent-ink hover:brightness-95',
  quiet: 'bg-transparent text-accent-ink hover:bg-fill',
  danger: 'bg-danger/10 text-danger hover:bg-danger/15',
  outline: 'border border-line bg-solid text-ink hover:bg-fill',
};

const SIZES: Record<Size, string> = {
  md: 'h-[34px] px-4',
  sm: 'h-7 px-3 text-[13px]',
};

const BUTTON = [
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium',
  'transition-[background,filter,transform] duration-150 hover:no-underline active:scale-[.97]',
  'disabled:pointer-events-none disabled:opacity-40 aria-busy:pointer-events-none aria-busy:opacity-60',
].join(' ');

export function buttonClass(variant: Variant = 'tinted', size: Size = 'md', className?: string) {
  return cx(BUTTON, SIZES[size], VARIANTS[variant], className);
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: Variant;
  size?: Size;
}

export function Button({ variant, size, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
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

const CONTROL =
  'w-full rounded-control border border-transparent bg-fill px-3 transition-[background,border-color,box-shadow] ' +
  'focus:border-accent focus:bg-solid focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-accent/25 ' +
  'aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/20 disabled:opacity-60';

export function Input({ className, ...rest }: ComponentPropsWithRef<'input'>) {
  return <input className={cx(CONTROL, 'h-[34px]', className)} {...rest} />;
}

export function Select({ className, ...rest }: ComponentPropsWithRef<'select'>) {
  return <select className={cx(CONTROL, 'h-[34px]', className)} {...rest} />;
}

export function Textarea({ className, mono, ...rest }: ComponentPropsWithRef<'textarea'> & { mono?: boolean }) {
  return <textarea className={cx(CONTROL, 'min-h-24 py-2', mono && 'font-mono text-[13px]', className)} {...rest} />;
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
        <label htmlFor={htmlFor} className="block text-[13px] font-medium">
          {label}
        </label>
        {action}
      </div>
      {children}
      {help && (
        <p id={htmlFor ? `${htmlFor}-h` : undefined} className="mt-1 text-[12px] leading-snug text-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={htmlFor ? `${htmlFor}-e` : undefined} className="mt-1 text-[12px] text-danger">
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
      className={cx('mb-4 rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl transition-shadow duration-300 hover:shadow-lift', className)}
    >
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          {title ? <h2>{title}</h2> : <span />}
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
}

export function PageHeader({ title, sub, actions, children }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line/60 pb-4">
      <div className="min-w-0">
        {children}
        <h1 className="flex flex-wrap items-center gap-2">{title}</h1>
        {sub && <p className="mt-1.5 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const PILL_TONES = {
  neutral: 'bg-fill text-muted',
  ok: 'bg-success/15 text-success',
  warn: 'bg-[#FF9F0A]/15 text-[#B25E00]',
  bad: 'bg-danger/15 text-danger',
  accent: 'bg-tint text-accent-ink',
} as const;

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: keyof typeof PILL_TONES }) {
  return (
    <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[12px] leading-relaxed font-semibold', PILL_TONES[tone])}>
      {children}
    </span>
  );
}

const NOTE_TONES = {
  ok: 'bg-success/12 text-ink',
  bad: 'bg-danger/10 text-ink',
  warn: 'bg-[#FF9F0A]/10 text-ink',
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
    <div role={role} className={cx('rounded-shell border border-line bg-surface p-6 text-muted backdrop-blur-xl', className)}>{children}</div>
  );
}

/** Kaart voor een bibliotheek (startset, IFRA, allergenen). */
export const libraryCard = 'flex flex-col gap-1.5 rounded-card border border-line bg-fill p-4';

export interface ErrorSummaryProps {
  title: ReactNode;
  errors: Record<string, string>;
  prefix?: string;
  ref?: React.Ref<HTMLDivElement>;
}

export function ErrorSummary({ title, errors, prefix = '', ref }: ErrorSummaryProps) {
  const keys = Object.keys(errors);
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
}

export function Segmented<T extends string>({ value, options, onChange, label }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-[9px] bg-fill p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className="h-[26px] rounded-[7px] px-3 text-[13px] font-medium whitespace-nowrap text-muted transition-colors aria-pressed:bg-solid aria-pressed:text-ink aria-pressed:shadow-[0_1px_3px_rgba(0,0,0,.14)]"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Chips: kleine, togglebare keuzes (geuren, hoeveelheden, maten). */
export const chipClass = (active: boolean) =>
  cx(
    'rounded-full border border-line px-3 py-1 text-[13px] transition-colors',
    active ? 'border-transparent bg-accent font-semibold text-on-accent' : 'text-ink hover:bg-fill',
  );

export const table = 'w-full border-collapse';
export const th = 'border-b border-line px-3 py-2 text-left text-[12px] font-medium whitespace-nowrap text-muted';
export const td = 'border-b border-line px-3 py-2 align-middle';
export const listCard = 'overflow-hidden rounded-card border border-line bg-surface backdrop-blur-xl';
export const listRow = 'flex items-center justify-between gap-3 border-b border-line px-4 py-2 last:border-0';
export const toolbar = 'mb-3 flex flex-wrap items-end gap-3';
export const tabBar = 'mb-4 flex gap-1 border-b border-line';
export const tabItem = (active: boolean) =>
  cx(
    'rounded-t-control px-3 py-2 font-semibold no-underline transition-colors hover:no-underline',
    active ? 'bg-fill text-ink shadow-[inset_0_-2px_0_var(--blue-ink)]' : 'text-muted hover:bg-fill',
  );
export const stepList = 'mb-4 flex list-none flex-wrap gap-x-3 gap-y-1 p-0';
export const stepItem = (state: 'done' | 'now' | 'todo') =>
  cx(
    'flex items-center gap-1.5 text-[13px]',
    state === 'todo' && 'text-muted',
    state === 'now' && 'font-semibold',
  );
export const stepBullet = (state: 'done' | 'now' | 'todo') =>
  cx(
    'grid size-5 place-items-center rounded-full text-[11px]',
    state === 'done' && 'bg-success/15 text-success',
    state === 'now' && 'bg-accent text-on-accent',
    state === 'todo' && 'bg-fill text-muted',
  );
export const meta = 'font-mono text-[13px] tracking-wide text-accent-ink';
export const libraryList = 'm-0 mt-2 grid list-none gap-2 p-0 [&_li]:grid [&_li]:gap-px';

export const fieldset = 'mb-4 rounded-card border border-line bg-surface p-4';
export const legend = 'px-2 font-semibold';
export const muted = 'text-muted';

/** Simpele modale dialog. Gebruik portal via fixed position. */
export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Dialog({ open, onClose, title, children, className }: DialogProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className={cx('relative z-10 w-full max-w-lg overflow-hidden rounded-shell border border-line bg-solid shadow-lift', className)}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id="dialog-title" className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-full text-lg text-muted transition-colors hover:bg-fill hover:text-ink" aria-label="Close">
            ×
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
