import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { getUser, createClient } from '@/lib/supabase/server';
import UserMenu from '@/components/UserMenu';
import { NavLink } from '@/components/NavLink';
import { Tile, NAV_TINTS } from '@/components/Tile';
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect('/login');
  const { t, l } = await getT();
  const s = await createClient();
  const { data: prof } = await s.from('profiles').select('layout,display_name').single();
  /* Na social login of e-mailbevestiging vult de accountmetadata de profielnaam aan. */
  const meta = (user.user_metadata ?? {}) as { display_name?: unknown; full_name?: unknown; name?: unknown };
  const rawName = [meta.display_name, meta.full_name, meta.name].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  const metaName = rawName ? rawName.trim().slice(0, 80) : '';
  let displayName = String(prof?.display_name ?? '');
  if (!displayName && metaName) { await s.from('profiles').update({ display_name: metaName }).eq('id', user.id); displayName = metaName; }
  const mixlabOn = (prof?.layout as Record<string, unknown> | null)?.mixlab === true;
  const soon = [['journal', 'book']] as const;
  const tile = (k: string, icon: string) => <Tile icon={icon} from={NAV_TINTS[k][0]} to={NAV_TINTS[k][1]} />;
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/app" className="brand">{t('brand')}</Link>
        <NavLink href="/app" label={t('dashboard')} icon={tile('dashboard', 'grid')} exact />
        <NavLink href="/app/atelier" label={t('atelier')} icon={tile('atelier', 'beaker')} />
        <NavLink href="/app/materials" label={t('materials')} icon={tile('materials', 'flask')} />
        <NavLink href="/app/batches" label={t('batches')} icon={tile('batches', 'scale')} />
        {mixlabOn && <NavLink href="/app/mixlab" label={t('mixlab')} icon={tile('mixlab', 'flask')} />}
        <NavLink href="/app/collection" label={t('collection')} icon={tile('collection', 'bottle')} />
        <NavLink href="/app/log" label={t('logTitle')} icon={tile('log', 'list')} />
        {soon.map(([k, ic]) => <span key={k} className="off" aria-disabled="true"><Tile icon={ic} from="#ccc" to="#aaa" />{t(k)}<span className="sr"> ({t('soon')})</span></span>)}
        <UserMenu name={displayName} email={user.email ?? ''} locale={l} L={dict[l]} />
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
