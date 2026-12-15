'use client';
import { Spinner } from '@/components/ui/Spinner';

import type { ReactNode } from 'react';
import { useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Skeleton } from '@/components/ui/Skeleton';
import { cx, tabBar, tabItem } from '@/components/ui';
import { Glide, GlideItem } from '@/components/ui/Glide';
import { startNavigation } from '@/components/ui/NavProgress';

export interface RouteTabItem {
  href: string;
  label: string;
}

/** Tabbladen tussen verwante pagina's. `header` staat erboven: eerst de titel, dan de keuze. */
export default function RouteTabs({ items, header, children }: { items: RouteTabItem[]; header?: ReactNode; children?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const switching = isPending && pendingHref != null && pendingHref !== pathname;
  const activeHref = switching ? pendingHref : pathname;

  const navigate = (href: string) => {
    if (href === pathname || (isPending && pendingHref === href)) return;
    setPendingHref(href);
    startNavigation(href);
    startTransition(() => {
      router.push(href);
    });
  };

  return (
    <>
      {header}
      <div className={tabBar} role="tablist">
        <Glide value={activeHref} kind="tab">
          {items.map((item) => {
            const active = activeHref === item.href;
            const loadingThis = switching && pendingHref === item.href;
            return (
              <GlideItem key={item.href} value={item.href} className="-mb-px flex shrink-0">
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-busy={loadingThis}
                  onClick={() => navigate(item.href)}
                  className={cx(tabItem(active, true), 'inline-flex items-center gap-1.5')}
                >
                  <span>{item.label}</span>
                  {loadingThis && <Spinner size={14} className="text-accent-ink" />}
                </button>
              </GlideItem>
            );
          })}
        </Glide>
      </div>

      {switching ? (
        <div className="my-4">
          <Skeleton rows={5} />
        </div>
      ) : (
        children
      )}
    </>
  );
}
