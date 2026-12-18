import type { CSSProperties, ReactNode } from 'react';
import { Beaker, Check, FlaskConical, LayoutGrid, NotebookText, Scale, Sparkles, Wine } from 'lucide-react';
import { cx } from '@/components/ui';
import { LogoMark } from '@/components/ui/Logo';
import { makeFormat } from '@/lib/utils/format';

/* Mockups tonen getallen zoals de app ze toont: via makeFormat, per taal (en: 2.400 g, €3.84; nl: 2,400 g, € 3,84). */
const fmtFor = (nl: boolean) => makeFormat(nl ? 'nl' : 'en');

/*
 * Productbeelden voor de homepagina, opgebouwd uit dezelfde tokens en vormen als de app zelf.
 * Geen screenshots: zo blijven ze kloppen als de app verandert, en ze zijn scherp op elk scherm.
 */

const NOTE = {
  sun: { bg: '#FFF4C9', edge: '#EFD98C' },
  rose: { bg: '#FFE1E6', edge: '#F3B8C2' },
  mint: { bg: '#DCF3E4', edge: '#A9D9BD' },
  sky: { bg: '#DDEDFB', edge: '#AFCFEC' },
  lilac: { bg: '#EBE3FA', edge: '#C9B7EA' },
};

type Tone = keyof typeof NOTE;

function BoardCard({
  tone,
  label,
  question,
  answer,
  className,
  style,
}: {
  tone: Tone;
  label?: string;
  question?: string;
  answer: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <article
      style={{ background: NOTE[tone].bg, borderColor: NOTE[tone].edge, ...style }}
      className={cx('rounded-[12px] border p-3 text-[#2b2620] shadow-[0_8px_20px_rgba(20,18,15,.12)]', className)}
    >
      {label && (
        <p className="m-0 flex items-center gap-1.5 text-[11px] font-semibold text-[#2b2620]/70">
          <span className="grid size-3.5 place-items-center rounded-full bg-[#2b2620]/80 text-white">
            <Check className="size-2.5" strokeWidth={3.5} aria-hidden="true" />
          </span>
          {label}
        </p>
      )}
      {question && <p className="m-0 mt-1 text-[12px] font-semibold leading-snug">{question}</p>}
      <p className={cx('m-0 text-[12.5px] leading-snug text-[#2b2620]/85', (label || question) && 'mt-1.5')}>{answer}</p>
    </article>
  );
}

const dots = 'bg-[radial-gradient(var(--line)_1px,transparent_1px)] [background-size:16px_16px]';

export function JourneyBar({ nl, steps, current, animate }: { nl: boolean; steps: string[]; current: number; animate?: boolean }) {
  return (
    <div className="card rounded-card px-4 py-3">
      <ol className="m-0 flex list-none items-center gap-1 p-0">
        {steps.map((label, index) => {
          const state = index < current ? 'done' : index === current ? 'now' : 'todo';
          return (
            <li key={label} className="flex min-w-0 flex-1 items-center gap-1 last:flex-none">
              <span className="flex shrink-0 items-center gap-1.5">
                <span
                  style={animate ? { animationDelay: `${300 + index * 140}ms` } : undefined}
                  className={cx(
                    'grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold',
                    animate && 'animate-pop-in',
                    state === 'done' && 'bg-accent text-on-accent',
                    state === 'now' && 'bg-solid text-accent-ink ring-2 ring-accent',
                    state === 'todo' && 'bg-fill text-muted',
                  )}
                >
                  {state === 'done' ? <Check className="size-3" strokeWidth={3} aria-hidden="true" /> : index + 1}
                </span>
                <span
                  className={cx(
                    'text-[12px] whitespace-nowrap',
                    state === 'now' ? 'font-semibold text-ink' : state === 'done' ? 'text-ink' : 'text-muted',
                    state !== 'now' ? 'hidden xl:inline' : 'max-sm:hidden',
                  )}
                >
                  {label}
                </span>
              </span>
              {index < steps.length - 1 && <span className={cx('h-0.5 min-w-2 flex-1 rounded-full', index < current ? 'bg-accent' : 'bg-fill')} />}
            </li>
          );
        })}
      </ol>
      <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-line pt-2.5">
        <p className="m-0 min-w-0 truncate text-[12.5px] text-muted">
          <span className="font-medium text-ink">{nl ? 'Volgende stap' : 'Next step'}: </span>
          {nl ? 'weeg je eerste batch af.' : 'weigh your first batch.'}
        </p>
        <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-ink px-3 text-[12px] font-medium text-solid">
          {nl ? 'Batch starten' : 'Start batch'}
        </span>
      </div>
    </div>
  );
}

const TIERS = [
  { key: 'top', color: 'var(--tier-top)', nl: 'Top', en: 'Top', items: ['Bergamot', 'Neroli'], itemsEn: ['Bergamot', 'Neroli'], share: 22 },
  { key: 'heart', color: 'var(--tier-heart)', nl: 'Hart', en: 'Heart', items: ['Vijgenblad', 'Jasmijn'], itemsEn: ['Fig leaf', 'Jasmine'], share: 38 },
  { key: 'base', color: 'var(--tier-base)', nl: 'Basis', en: 'Base', items: ['Ambroxan', 'Ceder'], itemsEn: ['Ambroxan', 'Cedar'], share: 40 },
];

export function PyramidCard({ nl }: { nl: boolean }) {
  return (
    <div className="card rounded-card p-4">
      <p className="m-0 text-[13px] font-semibold text-ink">{nl ? 'Geurpiramide' : 'Scent pyramid'}</p>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
        {TIERS.map((tier) => (
          <span key={tier.key} style={{ width: `${tier.share}%`, background: tier.color }} />
        ))}
      </div>
      <ul className="m-0 mt-3 grid list-none gap-2.5 p-0">
        {TIERS.map((tier) => (
          <li key={tier.key}>
            <p className="m-0 flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
              <span className="size-2 rounded-full" style={{ background: tier.color }} />
              {nl ? tier.nl : tier.en}
              <span className="ml-auto tabular-nums">{fmtFor(nl).pct(tier.share, 0)}</span>
            </p>
            <p className="m-0 mt-0.5 text-[12.5px] text-ink">{(nl ? tier.items : tier.itemsEn).join(', ')}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SideNav({ nl }: { nl: boolean }) {
  const items: [ReactNode, string, boolean][] = [
    [<LayoutGrid key="d" className="size-3.5" />, 'Dashboard', false],
    [<Beaker key="a" className="size-3.5" />, 'Atelier', true],
    [<FlaskConical key="g" className="size-3.5" />, nl ? 'Grondstoffen' : 'Materials', false],
    [<Scale key="b" className="size-3.5" />, 'Batches', false],
    [<Wine key="c" className="size-3.5" />, nl ? 'Collectie' : 'Collection', false],
    [<NotebookText key="l" className="size-3.5" />, nl ? 'Logboek' : 'Logbook', false],
  ];
  return (
    <div className="hidden border-r border-line bg-solid/70 px-3 py-4 lg:block">
      <p className="m-0 mb-4 flex items-center gap-2 px-1 text-[13px] font-semibold text-ink">
        <LogoMark size={18} />
        Scent Lab
      </p>
      <ul className="m-0 grid list-none gap-0.5 p-0">
        {items.map(([icon, label, active]) => (
          <li
            key={label}
            className={cx('flex items-center gap-2 rounded-[7px] px-2 py-1.5 text-[12.5px]', active ? 'bg-fill font-semibold text-ink' : 'text-muted')}
          >
            <span aria-hidden="true">{icon}</span>
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Het grote beeld bovenaan: een idee in het atelier, met bord, voortgang en piramide. */
export function HeroWindow({ nl }: { nl: boolean }) {
  const steps = nl ? ['Idee', 'Noten', 'Formule', 'Batch', 'Rijpen', 'Beoordelen', 'Klaar'] : ['Idea', 'Notes', 'Formula', 'Batch', 'Mature', 'Evaluate', 'Done'];
  return (
    <div className="overflow-hidden rounded-shell border border-line bg-app shadow-[0_30px_80px_-20px_rgba(20,18,30,.35)]">
      <div className="flex h-9 items-center gap-1.5 border-b border-line bg-solid/80 px-3.5" aria-hidden="true">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="mx-auto rounded-md bg-fill px-3 py-0.5 text-[11px] text-muted">scent-lab.app/atelier/{nl ? 'zomeravond' : 'summer-evening'}</span>
      </div>
      <div className="grid lg:grid-cols-[176px_minmax(0,1fr)]">
        <SideNav nl={nl} />
        <div className="min-w-0 p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="m-0 text-[22px] font-bold tracking-tight text-ink">{nl ? 'Zomeravond' : 'Summer evening'}</p>
            <span className="text-[12px] text-muted tabular-nums">{nl ? 'ZOMER' : 'SUMME'}</span>
            <span className="rounded-full bg-tint px-2 py-0.5 text-[11.5px] font-medium text-accent-ink">{nl ? 'Testen' : 'Testing'}</span>
          </div>
          <div className="mt-3 mb-4 flex gap-1 border-b border-line text-[12.5px]" aria-hidden="true">
            {(nl ? ['Inspiratie', 'Lab', 'Iteraties', 'Instellingen'] : ['Inspiration', 'Lab', 'Iterations', 'Settings']).map((tab, i) => (
              <span key={tab} className={cx('-mb-px border-b-2 px-2.5 pb-2', i === 0 ? 'border-accent font-semibold text-ink' : 'border-transparent text-muted max-sm:hidden')}>
                {tab}
              </span>
            ))}
          </div>

          <JourneyBar nl={nl} steps={steps} current={3} animate />

          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_200px]">
            <div className={cx('relative rounded-card border border-line bg-solid/60 p-3 sm:h-[300px]', dots)}>
              <div className="grid gap-2.5 sm:block">
                <BoardCard
                  tone="sky"
                  label={nl ? 'Doel' : 'Goal'}
                  question={nl ? 'Wat wil je oproepen?' : 'What should it evoke?'}
                  answer={nl ? 'Warme stenen na een lange zomerdag, vijgenbomen, de zee in de verte.' : 'Warm stones after a long summer day, fig trees, the sea far away.'}
                  className="sm:absolute sm:top-4 sm:left-4 sm:w-[230px] sm:-rotate-1"
                />
                <BoardCard
                  tone="sun"
                  label={nl ? 'Moment' : 'Moment'}
                  question={nl ? 'Wanneer draag je het?' : 'When would you wear it?'}
                  answer={nl ? 'Op een terras, net na zonsondergang.' : 'On a terrace, just after sunset.'}
                  className="sm:absolute sm:top-8 sm:right-5 sm:w-[200px] sm:rotate-1"
                />
                <BoardCard
                  tone="mint"
                  answer={nl ? 'Ambroxan voor die huidwarme basis, niet te zoet.' : 'Ambroxan for that skin-warm base, not too sweet.'}
                  className="sm:absolute sm:bottom-6 sm:left-[22%] sm:w-[210px] sm:rotate-[1.5deg]"
                />
                <BoardCard
                  tone="rose"
                  label={nl ? 'Liever niet' : 'Avoid'}
                  answer={nl ? 'Geen zware vanille.' : 'No heavy vanilla.'}
                  className="max-sm:hidden sm:absolute sm:right-8 sm:bottom-10 sm:w-[170px] sm:-rotate-2"
                />
              </div>
            </div>
            <div className="max-md:hidden">
              <PyramidCard nl={nl} />
              <div className="card mt-3 flex items-start gap-2 rounded-card p-3 text-[12px] leading-snug text-muted">
                <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-ink">Lumen: </span>
                  {nl ? 'een vleugje zeezout-accord kan "de zee in de verte" dragen.' : 'a touch of sea-salt accord could carry "the sea far away".'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Kleinere beelden bij de functies ---------- */

function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-shell border border-line bg-app p-4 shadow-lift sm:p-5', className)}>{children}</div>;
}

export function BoardShot({ nl }: { nl: boolean }) {
  return (
    <Frame className={dots}>
      <div className="grid gap-3 sm:grid-cols-2">
        <BoardCard
          tone="lilac"
          label={nl ? 'Referentie' : 'Reference'}
          question={nl ? 'Welke geur komt in de buurt?' : 'Which scent comes close?'}
          answer={nl ? 'Een vijgenblad-eau, maar droger en zouter.' : 'A fig leaf eau, but drier and saltier.'}
          className="-rotate-1"
        />
        <BoardCard
          tone="rose"
          label={nl ? 'Gevoel' : 'Feeling'}
          question={nl ? 'Hoe moet het voelen?' : 'How should it feel?'}
          answer={nl ? 'Rustig, zonnig, een beetje nostalgisch.' : 'Calm, sunny, a little nostalgic.'}
          className="rotate-1 sm:mt-6"
        />
        <BoardCard tone="sun" answer={nl ? 'Bergamot voor het eerste licht.' : 'Bergamot for the first light.'} className="rotate-[1.5deg]" />
        <BoardCard tone="mint" answer={nl ? 'Ceder om alles te laten landen.' : 'Cedar to let everything settle.'} className="-rotate-1 sm:-mt-3" />
      </div>
    </Frame>
  );
}

const LAB_ROWS: { nl: string; en: string; tier: 'top' | 'heart' | 'base' | null; g: number }[] = [
  { nl: 'Bergamot', en: 'Bergamot', tier: 'top', g: 2.4 },
  { nl: 'Neroli 10%', en: 'Neroli 10%', tier: 'top', g: 0.6 },
  { nl: 'Vijgenblad-accord', en: 'Fig leaf accord', tier: 'heart', g: 1.8 },
  { nl: 'Jasmijn abs. 10%', en: 'Jasmine abs. 10%', tier: 'heart', g: 0.9 },
  { nl: 'Ambroxan', en: 'Ambroxan', tier: 'base', g: 1.2 },
  { nl: 'Cederhout', en: 'Cedarwood', tier: 'base', g: 2 },
  { nl: 'Ethanol', en: 'Ethanol', tier: null, g: 11.1 },
];
const LAB_TOTAL = LAB_ROWS.reduce((sum, row) => sum + row.g, 0);

export function LabShot({ nl }: { nl: boolean }) {
  const tierColor = { top: 'var(--tier-top)', heart: 'var(--tier-heart)', base: 'var(--tier-base)' };
  const f = fmtFor(nl);
  return (
    <Frame>
      <div className="card overflow-hidden rounded-card">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <p className="m-0 text-[13.5px] font-semibold text-ink">{nl ? 'Formule, versie 3' : 'Formula, version 3'}</p>
          <span className="text-[12px] text-muted tabular-nums">{f.g(LAB_TOTAL, { dp: 3, fixed: true })}</span>
        </div>
        <ul className="m-0 list-none p-0">
          {LAB_ROWS.map((row) => (
            <li key={row.en} className="flex items-center gap-3 border-b border-line px-4 py-2 text-[13px] last:border-0">
              <span className="size-2 shrink-0 rounded-full" style={{ background: row.tier ? tierColor[row.tier] : 'var(--fill)' }} />
              <span className={cx('min-w-0 flex-1 truncate', row.tier ? 'text-ink' : 'text-muted')}>{nl ? row.nl : row.en}</span>
              <span className="w-16 text-right text-ink tabular-nums">{f.g(row.g, { dp: 3, fixed: true })}</span>
              <span className="w-12 text-right text-muted tabular-nums">{f.pct((row.g / LAB_TOTAL) * 100, 1)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="card flex items-center gap-2.5 rounded-card px-3.5 py-3">
          <span className="grid size-6 place-items-center rounded-full bg-success/15 text-success-ink">
            <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
          </span>
          <span className="text-[12.5px] leading-snug">
            <span className="block font-semibold text-ink">IFRA {nl ? 'categorie' : 'category'} 4</span>
            <span className="text-muted">{nl ? 'Alles binnen de limieten' : 'Everything within limits'}</span>
          </span>
        </div>
        <div className="card rounded-card px-3.5 py-3">
          <span className="block text-[12.5px] text-muted">{nl ? 'Kostprijs per batch' : 'Cost per batch'}</span>
          <span className="block text-[17px] font-semibold text-ink tabular-nums">{f.money(3.84)}</span>
        </div>
      </div>
    </Frame>
  );
}

export function BatchShot({ nl }: { nl: boolean }) {
  const f = fmtFor(nl);
  const rows: [string, number, number | null, 'ok' | 'warn' | 'todo'][] = [
    ['Bergamot', 2.4, 2.403, 'ok'],
    ['Neroli 10%', 0.6, 0.598, 'ok'],
    [nl ? 'Vijgenblad-accord' : 'Fig leaf accord', 1.8, 1.826, 'warn'],
    [nl ? 'Jasmijn abs. 10%' : 'Jasmine abs. 10%', 0.9, null, 'todo'],
  ];
  return (
    <Frame>
      <div className="card overflow-hidden rounded-card">
        <div className="border-b border-line px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 text-[13.5px] font-semibold text-ink tabular-nums">{nl ? 'ZOMER' : 'SUMME'}-261211-01</p>
            <span className="text-[12px] text-muted">{nl ? '3 van 7 gewogen' : '3 of 7 weighed'}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
            <span className="block h-full w-[43%] rounded-full bg-accent" />
          </div>
        </div>
        <ul className="m-0 list-none p-0">
          {rows.map(([name, planned, actual, state]) => (
            <li key={name} className={cx('flex items-center gap-3 border-b border-line px-4 py-2.5 text-[13px] last:border-0', state === 'todo' && 'bg-tint')}>
              <span
                className={cx(
                  'grid size-5 shrink-0 place-items-center rounded-full',
                  state === 'ok' && 'bg-success text-white',
                  state === 'warn' && 'bg-warn text-white',
                  state === 'todo' && 'ring-2 ring-accent',
                )}
              >
                {state !== 'todo' && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-ink">{name}</span>
              <span className="text-muted tabular-nums">{f.g(planned, { dp: 3, fixed: true })}</span>
              <span className={cx('w-16 text-right tabular-nums', state === 'todo' ? 'text-accent-ink' : 'text-ink')}>
                {state === 'todo' || actual == null ? (nl ? 'Wegen…' : 'Weigh…') : f.g(actual, { dp: 3, fixed: true })}
              </span>
              <span className="w-11 shrink-0 text-right max-sm:hidden">
                {state === 'warn' && <span className="rounded-full bg-warn/15 px-1.5 text-[11px] font-medium text-warn-ink tabular-nums">{f.signed(1.4, '%', 1)}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card mt-3 rounded-card px-4 py-3">
        <div className="flex items-center justify-between text-[12.5px]">
          <span className="font-semibold text-ink">{nl ? 'Rijpt nog 12 dagen' : 'Matures for 12 more days'}</span>
          <span className="text-muted">{nl ? 'Filteren op 23 dec' : 'Filter on 23 Dec'}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
          <span className="block h-full w-[57%] rounded-full bg-[var(--tier-heart)]" />
        </div>
      </div>
    </Frame>
  );
}

