import type { ReactNode } from 'react';
import { cx } from './cx';

/*
 * Laadskeletten. Elk skelet gebruikt dezelfde kaart, hoeken en maten als het echte scherm,
 * zodat er niets verspringt als de inhoud binnenkomt. Binnenin staan grijze "botjes" in de vorm
 * van tekstregels; een trage lichtveeg (klasse `skel` in globals.css) begint pas na 150 ms,
 * zodat snelle wissels niet flitsen. Bij "minder beweging" blijven de botjes stil.
 */

/** Eén grijze plaatsvervanger. `w` en `h` zijn Tailwind-klassen. */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx('skel block h-3 rounded-full', className)} />;
}

function Frame({ children, label = 'Loading', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div aria-busy="true" className={cx('skel-frame', className)}>
      <span className="sr-only" role="status">
        {label}…
      </span>
      {children}
    </div>
  );
}

/** Paginakop: optionele kruimel, titel, één zin uitleg en knoppen rechts (zoals PageHeader). */
export function SkeletonHeader({ crumb = false, actions = 1, sub = true }: { crumb?: boolean; actions?: number; sub?: boolean }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1">
        {crumb && <Bone className="mb-2.5 h-3 w-24" />}
        <Bone className="h-7 w-[min(18rem,70%)]" />
        {sub && <Bone className="mt-3 h-3.5 w-[min(26rem,90%)]" />}
      </div>
      {actions > 0 && (
        <div className="flex gap-2">
          {Array.from({ length: actions }, (_, index) => (
            <Bone key={index} className={cx('h-9 rounded-control', index === actions - 1 ? 'w-28' : 'w-24')} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Paginatabs (tabBar) of een segment (segBar). */
export function SkeletonTabs({ count = 3, kind = 'tabs' }: { count?: number; kind?: 'tabs' | 'segment' }) {
  if (kind === 'segment') {
    return (
      <div className="mb-4 inline-flex gap-0.5 rounded-control bg-fill p-0.5">
        {Array.from({ length: count }, (_, index) => (
          <span key={index} className="flex h-7 items-center px-3">
            <Bone className="h-2.5 w-12" />
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="mb-6 flex gap-6 border-b border-line">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="flex h-10 items-center">
          <Bone className={cx('h-3', index === 0 ? 'w-20' : 'w-16')} />
        </span>
      ))}
    </div>
  );
}

const LINE_WIDTHS = ['w-11/12', 'w-4/5', 'w-2/3', 'w-3/4', 'w-1/2'];

/** Een kaart met titel en tekstregels (zoals Card). */
export function SkeletonCard({ lines = 3, title = true, className }: { lines?: number; title?: boolean; className?: string }) {
  return (
    <div className={cx('card mb-4 rounded-card p-5', className)}>
      {title && <Bone className="mb-4 h-3.5 w-36" />}
      <div className="space-y-2.5">
        {Array.from({ length: lines }, (_, index) => (
          <Bone key={index} className={LINE_WIDTHS[index % LINE_WIDTHS.length]} />
        ))}
      </div>
    </div>
  );
}

/** Lijst met rijen in een kaart (zoals listCard + listRow). */
export function SkeletonList({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cx('card overflow-hidden rounded-card', className)}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
          <Bone className="size-8 shrink-0 rounded-control" />
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className={cx('h-3', index % 2 ? 'w-40' : 'w-52')} />
            <Bone className="h-2.5 w-28" />
          </div>
          <Bone className="h-2.5 w-14" />
        </div>
      ))}
    </div>
  );
}

/** Tabel met kop en rijen. */
export function SkeletonTable({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="card overflow-hidden rounded-card">
      <div className="flex gap-6 border-b border-line px-4 py-3">
        {Array.from({ length: cols }, (_, index) => (
          <Bone key={index} className={cx('h-2.5', index === 0 ? 'w-32' : 'w-16')} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-6 border-b border-line px-4 py-3.5 last:border-0">
          {Array.from({ length: cols }, (_, index) => (
            <Bone key={index} className={cx('h-3', index === 0 ? (row % 3 ? 'w-40' : 'w-32') : 'w-16')} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Raster van kaarten (ideeën, collectie). */
export function SkeletonGrid({ count = 6, media = false }: { count?: number; media?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="card rounded-card p-4">
          {media && <Bone className="mb-4 h-28 w-full rounded-control" />}
          <Bone className="mb-3 h-3.5 w-2/3" />
          <Bone className="mb-2 h-2.5 w-11/12" />
          <Bone className="h-2.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** Rij met kerncijfers bovenaan het dashboard. */
export function SkeletonStats({ count = 4 }: { count?: number }) {
  return (
    <div className="card mb-5 grid grid-cols-2 overflow-hidden rounded-card lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 border-line px-4 py-4 max-lg:even:border-l lg:not-first:border-l">
          <Bone className="h-7 w-6 shrink-0" />
          <div className="space-y-2">
            <Bone className="h-3 w-24" />
            <Bone className="h-2.5 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Formulier: kaarten met label en veld. */
export function SkeletonForm({ sections = 2, fields = 3 }: { sections?: number; fields?: number }) {
  return (
    <div className="max-w-3xl">
      {Array.from({ length: sections }, (_, section) => (
        <div key={section} className="card mb-4 rounded-card p-5">
          <Bone className="mb-5 h-3.5 w-32" />
          {Array.from({ length: fields }, (_, index) => (
            <div key={index} className="mb-4 last:mb-0">
              <Bone className="mb-2 h-2.5 w-20" />
              <Bone className="h-9 w-full rounded-control" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export type PageSkeletonKind = 'dashboard' | 'list' | 'table' | 'grid' | 'board' | 'detail' | 'form' | 'settings' | 'workspace' | 'batch';

/** Een batch: kop met meta en Meer, het Nu-paneel (stappenbalk, kern en context), vier tabbladen en de weegtabel. */
export function SkeletonBatch() {
  return (
    <>
      <SkeletonHeader crumb actions={1} />
      <div data-skeleton="now" className="card mb-6 overflow-hidden rounded-card">
        <div className="flex items-center gap-2 px-4 py-3.5">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} className={cx('flex items-center gap-2', index < 5 && 'flex-1')}>
              <Bone className="size-5 shrink-0" />
              <Bone className={cx('h-2.5 w-14', index > 0 && 'hidden lg:block')} />
              {index < 5 && <span className="h-0.5 min-w-3 flex-1 rounded-full bg-line" aria-hidden="true" />}
            </span>
          ))}
        </div>
        <div className="grid gap-6 border-t border-line p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
          <div>
            <Bone className="h-5 w-[min(220px,80%)]" />
            <Bone className="mt-5 h-1.5 w-[min(28rem,100%)]" />
            <Bone className="mt-3 h-3 w-48" />
            <Bone className="mt-4 h-3.5 w-[min(22rem,90%)]" />
            <div className="mt-5 flex gap-2">
              <Bone className="h-9 w-40 rounded-control" />
              <Bone className="h-9 w-28 rounded-control" />
            </div>
          </div>
          <div className="card rounded-card p-4 max-md:hidden">
            <Bone className="mb-4 h-3 w-28" />
            <div className="space-y-3.5">
              {Array.from({ length: 3 }, (_, index) => (
                <div key={index} className="flex justify-between gap-3">
                  <Bone className="h-2.5 w-16" />
                  <Bone className="h-2.5 w-12" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <SkeletonTabs count={4} />
      <SkeletonTable rows={6} cols={4} />
    </>
  );
}

/**
 * De acht vormen die een scherm kan hebben. Elke loading.tsx kiest er één,
 * zodat het skelet lijkt op het scherm dat eraan komt.
 */
export function PageSkeleton({ kind, tabs = 0, label }: { kind: PageSkeletonKind; tabs?: number; label?: string }) {
  return (
    <Frame label={label}>
      {kind === 'dashboard' && (
        <>
          <SkeletonHeader actions={0} />
          <SkeletonStats />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <div>
              <SkeletonCard lines={4} />
              <SkeletonCard lines={2} />
            </div>
            <div>
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </div>
          </div>
        </>
      )}
      {kind === 'list' && (
        <>
          <SkeletonHeader />
          {tabs > 0 && <SkeletonTabs count={tabs} kind="segment" />}
          <SkeletonList />
        </>
      )}
      {kind === 'table' && (
        <>
          <SkeletonHeader actions={2} />
          {tabs > 0 && <SkeletonTabs count={tabs} />}
          <div className="mb-3 flex flex-wrap gap-3">
            <Bone className="h-9 w-64 rounded-control" />
            <Bone className="h-9 w-32 rounded-control" />
          </div>
          <SkeletonTable />
        </>
      )}
      {kind === 'grid' && (
        <>
          <SkeletonHeader />
          {tabs > 0 && <SkeletonTabs count={tabs} kind="segment" />}
          <SkeletonGrid />
        </>
      )}
      {kind === 'detail' && (
        <>
          <SkeletonHeader crumb actions={2} />
          <SkeletonTabs count={tabs || 4} />
          <div className="grid gap-4 md:grid-cols-2">
            <SkeletonCard lines={5} />
            <SkeletonCard lines={5} />
          </div>
        </>
      )}
      {kind === 'batch' && <SkeletonBatch />}
      {kind === 'form' && (
        <>
          <SkeletonHeader crumb actions={0} />
          <SkeletonForm />
        </>
      )}
      {kind === 'settings' && (
        <>
          <SkeletonHeader actions={0} />
          <div className="grid gap-6 md:grid-cols-[180px_minmax(0,1fr)]">
            <div className="hidden space-y-1 md:block">
              {Array.from({ length: 9 }, (_, index) => (
                <div key={index} className="flex h-8 items-center px-2.5">
                  <Bone className={cx('h-2.5', index % 3 ? 'w-20' : 'w-24')} />
                </div>
              ))}
            </div>
            <SkeletonForm sections={3} fields={2} />
          </div>
        </>
      )}
      {kind === 'board' && (
        <>
          <SkeletonHeader actions={2} />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 6 }, (_, column) => (
              <div key={column} className="w-56 shrink-0 rounded-card bg-fill p-2.5">
                <div className="mb-3 flex justify-between px-1">
                  <Bone className="h-3 w-16" />
                  <Bone className="h-3 w-4" />
                </div>
                {Array.from({ length: column % 3 === 0 ? 2 : 1 }, (_, index) => (
                  <div key={index} className="card mb-2 rounded-control p-3">
                    <Bone className="mb-2 h-3 w-24" />
                    <Bone className="mb-3 h-2.5 w-16" />
                    <Bone className="h-7 w-full rounded-control" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      {kind === 'workspace' && (
        <>
          <SkeletonHeader crumb actions={2} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="card h-[min(60vh,560px)] rounded-card p-5">
              <Bone className="mb-5 h-3.5 w-40" />
              <div className="space-y-3">
                {Array.from({ length: 7 }, (_, index) => (
                  <Bone key={index} className={LINE_WIDTHS[index % LINE_WIDTHS.length]} />
                ))}
              </div>
            </div>
            <div>
              <SkeletonCard lines={3} />
              <SkeletonCard lines={2} />
            </div>
          </div>
        </>
      )}
    </Frame>
  );
}

/** Kleine lijst als plaatsvervanger binnen een scherm (bijvoorbeeld bij het wisselen van tabs). */
export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Frame>
      <SkeletonList rows={rows} />
    </Frame>
  );
}
