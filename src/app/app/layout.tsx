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
  const { data: prof } = await (await createClient()).from('profiles').select('layout,display_name').single();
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
        <UserMenu name={String(prof?.display_name ?? '')} email={user.email ?? ''} locale={l} L={dict[l]} />
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
