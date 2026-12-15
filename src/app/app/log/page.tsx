import Link from 'next/link';
import { loadModules } from '@/lib/modules-server';
import { BookmarkPlus, Droplet, FlaskConical, GitBranch, Lightbulb, PackageCheck, Sparkles, Star } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { GROUP_OF, activityDays, bestStreak, buildActivity, streak, type ActivityGroup, type ActivityKind, type ActivitySource } from '@/lib/activity';
import { PageHeader, cx } from '@/components/ui';
import { dayIn, isDateOnly, userTimeZone } from '@/lib/utils/tz';

const ICON: Record<ActivityKind, typeof Lightbulb> = {
  idea: Lightbulb,
  version: GitBranch,
  batch: FlaskConical,
  release: PackageCheck,
  evaluation: Star,
  material: Droplet,
  perfume: BookmarkPlus,
  mix: Sparkles,
};

const TINT: Record<ActivityGroup, string> = {
  ideas: 'bg-tier-top/12 text-tier-top',
  batches: 'bg-tint text-accent-ink',
  evaluations: 'bg-tier-heart/12 text-tier-heart',
  library: 'bg-success/12 text-success',
};

export default async function LogPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { l } = await getT();
  const modules = await loadModules();
  const nl = l === 'nl';
  const loc = nl ? 'nl-BE' : 'en-GB';
  const { f } = await searchParams;
  const supabase = await createClient();
  const tz = await userTimeZone();
  const dayOf = (iso: string) => dayIn(iso, tz);

  const [formulas, versions, batches, evaluations, materials, perfumes, mixes] = await Promise.all([
    supabase.from('formulas').select('id,name,code,created_at'),
    supabase.from('formula_versions').select('id,formula_id,version,created_at'),
    supabase.from('batches').select('id,number,product_name,created_at,released_at,formula_version_id'),
    supabase.from('evaluations').select('id,batch_id,timepoint_min,intensity,notes,created_at'),
    supabase.from('materials').select('id,name,created_at'),
    modules.collection ? supabase.from('perfumes').select('id,name,house,created_at') : Promise.resolve({ data: [] }),
    modules.mixlab ? supabase.from('mixes').select('id,name,created_at') : Promise.resolve({ data: [] }),
  ]);
  const source = {
    formulas: formulas.data ?? [],
    versions: versions.data ?? [],
    batches: batches.data ?? [],
    evaluations: evaluations.data ?? [],
    materials: materials.data ?? [],
    perfumes: perfumes.data ?? [],
    mixes: mixes.data ?? [],
  } as unknown as ActivitySource;

  const all = buildActivity(source, nl);
  const filters: [ActivityGroup | 'all', string][] = [
    ['all', nl ? 'Alles' : 'All'],
    ['ideas', nl ? 'Ideeën' : 'Ideas'],
    ['batches', 'Batches'],
    ['evaluations', nl ? 'Beoordelingen' : 'Evaluations'],
    ['library', nl ? 'Bibliotheek' : 'Library'],
  ];
  const filter = filters.some(([key]) => key === f) ? (f as ActivityGroup) : 'all';
  const shown = (filter === 'all' ? all : all.filter((event) => GROUP_OF[event.kind] === filter)).slice(0, 200);

  const grid = activityDays(all, 84, new Date(), dayOf);
  const run = streak(grid);
  const best = bestStreak(grid);
  const month = dayOf(new Date().toISOString()).slice(0, 7);
  const thisMonth = all.filter((event) => dayOf(event.at).startsWith(month)).length;
  const activeDays = grid.filter((entry) => entry.count > 0).length;
  const shade = (count: number) => (count === 0 ? 'bg-fill' : count < 2 ? 'bg-accent/30' : count < 4 ? 'bg-accent/55' : 'bg-accent');

  /* Groepeer per dag, met 'Vandaag' en 'Gisteren' in gewone taal. */
  const today = dayOf(new Date().toISOString());
  const yesterday = dayOf(new Date(Date.now() - 864e5).toISOString());
  const dayLabel = (date: string) =>
    date === today
      ? nl ? 'Vandaag' : 'Today'
      : date === yesterday
        ? nl ? 'Gisteren' : 'Yesterday'
        : new Date(`${date}T12:00:00Z`).toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' });
  const days: { date: string; events: typeof shown }[] = [];
  for (const event of shown) {
    const date = dayOf(event.at);
    const last = days[days.length - 1];
    if (last?.date === date) last.events.push(event);
    else days.push({ date, events: [event] });
  }

  return (
    <>
      <PageHeader
        title={nl ? 'Logboek' : 'Logbook'}
        sub={nl ? 'Alles wat je in het lab deed, vanzelf bijgehouden.' : 'Everything you did in the lab, kept automatically.'}
      />

      <section
        aria-label={nl ? 'Je activiteit' : 'Your activity'}
        className="mb-6 grid gap-5 rounded-card border border-line bg-solid p-5 shadow-soft md:grid-cols-[auto_minmax(0,1fr)] md:items-center"
      >
        <div>
          <div
            role="img"
            aria-label={nl ? `Actief op ${activeDays} van de laatste 84 dagen` : `Active on ${activeDays} of the last 84 days`}
            className="grid grid-flow-col grid-rows-7 gap-[3px]"
          >
            {grid.map((entry) => (
              <span key={entry.date} title={`${entry.date}: ${entry.count}`} className={cx('size-[11px] rounded-[3px]', shade(entry.count))} />
            ))}
          </div>
          <p className="m-0 mt-2 text-[12px] text-muted">{nl ? 'Laatste 12 weken' : 'Last 12 weeks'}</p>
        </div>
        <dl className="m-0 grid grid-cols-3 gap-4">
          <div>
            {/* Een lege reeks motiveert niet: toon dan je beste reeks, en dat je vandaag een nieuwe begint. */}
            <dt className="text-[12.5px] text-muted">{run > 0 ? (nl ? 'Reeks' : 'Streak') : nl ? 'Beste reeks' : 'Best streak'}</dt>
            <dd className="m-0 text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
              {run > 0 ? run : best}
              <span className="ml-1 text-[13px] font-normal text-muted">
                {(run > 0 ? run : best) === 1 ? (nl ? 'dag' : 'day') : nl ? 'dagen' : 'days'}
              </span>
            </dd>
            {run === 0 && <dd className="m-0 mt-0.5 text-[12px] text-muted">{nl ? 'Eén actie vandaag start een nieuwe reeks.' : 'One action today starts a new streak.'}</dd>}
          </div>
          <div>
            <dt className="text-[12.5px] text-muted">{nl ? 'Deze maand' : 'This month'}</dt>
            <dd className="m-0 text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
              {thisMonth}
              <span className="ml-1 text-[13px] font-normal text-muted">{nl ? 'acties' : 'actions'}</span>
            </dd>
          </div>
          <div>
            <dt className="text-[12.5px] text-muted">{nl ? 'Actieve dagen' : 'Active days'}</dt>
            <dd className="m-0 text-[26px] leading-tight font-semibold tracking-tight text-ink tabular-nums">
              {activeDays}
              <span className="ml-1 text-[13px] font-normal text-muted">/ 84</span>
            </dd>
          </div>
        </dl>
      </section>

      <nav aria-label={nl ? 'Filter' : 'Filter'} className="mb-5 inline-flex max-w-full overflow-x-auto rounded-[10px] bg-fill p-0.5">
        {filters.map(([key, label]) => (
          <Link
            key={key}
            href={key === 'all' ? '/app/log' : `/app/log?f=${key}`}
            aria-current={filter === key ? 'page' : undefined}
            className={cx(
              'rounded-[8px] px-3 py-1.5 text-[13px] whitespace-nowrap no-underline transition-colors hover:no-underline',
              filter === key ? 'bg-solid font-medium text-ink shadow-soft' : 'text-muted hover:text-ink',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {days.length ? (
        <div className="flex max-w-[760px] flex-col gap-6">
          {days.map(({ date, events }) => (
            <section key={date} aria-label={dayLabel(date)}>
              <h2 className="m-0 mb-2 text-[13px] font-semibold text-muted first-letter:uppercase">{dayLabel(date)}</h2>
              <ol className="m-0 list-none overflow-hidden rounded-card border border-line bg-solid p-0 shadow-soft">
                {events.map((event) => {
                  const Icon = ICON[event.kind];
                  const body = (
                    <>
                      <span className={cx('grid size-8 shrink-0 place-items-center rounded-full', TINT[GROUP_OF[event.kind]])} aria-hidden="true">
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-ink">{event.title}</span>
                        {event.detail && <span className="mt-0.5 block truncate text-[12.5px] text-muted">{event.detail}</span>}
                      </span>
                      {!isDateOnly(event.at) && (
                        <time dateTime={event.at} className="shrink-0 text-[12px] text-muted tabular-nums">
                          {new Date(event.at).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: tz })}
                        </time>
                      )}
                    </>
                  );
                  return (
                    <li key={event.id} className="border-b border-line last:border-0">
                      {event.href ? (
                        <Link href={event.href} className="flex items-center gap-3 px-4 py-3 no-underline transition-colors hover:bg-fill/40 hover:no-underline">
                          {body}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 px-4 py-3">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <p className="text-muted">
          {nl ? 'Nog niets te zien. Begin een idee of voeg grondstoffen toe, dan verschijnt het hier.' : 'Nothing yet. Start an idea or add materials and it shows up here.'}
        </p>
      )}
    </>
  );
}
