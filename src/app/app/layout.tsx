import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { getUser, createClient } from '@/lib/supabase/server';
import UserMenu from '@/components/UserMenu';
import { NavLink } from '@/components/NavLink';
import { Tile, NAV_TINTS } from '@/components/Tile';
import { LogoMark } from '@/components/Logo';

const NAV = [
  { label: 'dashboard', tint: 'dashboard', href: '/app', icon: 'grid', exact: true },
  { label: 'atelier', tint: 'atelier', href: '/app/atelier', icon: 'beaker' },
  { label: 'materials', tint: 'materials', href: '/app/materials', icon: 'flask' },
  { label: 'batches', tint: 'batches', href: '/app/batches', icon: 'scale' },
  { label: 'collection', tint: 'collection', href: '/app/collection', icon: 'bottle' },
  { label: 'logTitle', tint: 'log', href: '/app/log', icon: 'list' },
] as const;

const tile = (key: string, icon: string) => <Tile icon={icon} from={NAV_TINTS[key][0]} to={NAV_TINTS[key][1]} />;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect('/login');

  const { t, l } = await getT();
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('layout,display_name').single();

  /* Na social login of e-mailbevestiging vult de accountmetadata de profielnaam aan. */
  const meta = (user.user_metadata ?? {}) as { display_name?: unknown; full_name?: unknown; name?: unknown };
  const metaName = [meta.display_name, meta.full_name, meta.name].find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  let displayName = String(profile?.display_name ?? '');
  if (!displayName && metaName) {
    const trimmed = metaName.trim().slice(0, 80);
    await supabase.from('profiles').update({ display_name: trimmed }).eq('id', user.id);
    displayName = trimmed;
  }

  const layout = profile?.layout as Record<string, unknown> | null;
  const mixlabOn = layout?.mixlab === true;

  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[216px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-30 flex flex-wrap gap-0.5 border-b border-line bg-surface p-3 backdrop-blur-xl lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
        <Link href="/app" className="flex items-center gap-2 px-2 pt-1 pb-2 text-[15px] font-semibold tracking-[-.02em] text-ink hover:no-underline lg:pt-2 lg:pb-4">
          <LogoMark size={20} />
          {t('brand')}
        </Link>

        {NAV.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            label={t(item.label)}
            exact={'exact' in item ? item.exact : undefined}
            icon={tile(item.tint, item.icon)}
          />
        ))}
        {mixlabOn && <NavLink href="/app/mixlab" label={t('mixlab')} icon={tile('mixlab', 'flask')} />}

        <span className="flex h-8 items-center gap-3 rounded-control px-2 whitespace-nowrap text-muted opacity-55" aria-disabled="true">
          <Tile icon="book" from="#ccc" to="#aaa" />
          {t('journal')}
          <span className="sr-only"> ({t('soon')})</span>
        </span>

        <UserMenu name={displayName} email={user.email ?? ''} locale={l} L={dict[l]} />
      </aside>

      <div className="min-w-0 max-w-[1560px] px-[clamp(16px,3.5vw,32px)] pt-5 pb-16">{children}</div>
    </div>
  );
}
