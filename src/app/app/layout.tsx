import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { getUser, createClient } from '@/lib/db/server';
import AppSidebar, { type NavItem } from '@/components/AppSidebar';
import CommandPalette from '@/components/CommandPalette';
import NewIdeaDialog from '@/components/formulas/NewIdeaDialog';
import CreateDrawers from '@/components/common/CreateDrawers';
import { parseFamilies } from '@/lib/materials/tags';
import { loadNotifications } from '@/lib/notifications';
import { loadModules } from '@/lib/modules-server';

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

  const notifications = await loadNotifications(supabase, { nl: l === 'nl' }).catch(() => []);
  const modules = await loadModules();

  const lab: NavItem[] = [
    { href: '/app', label: t('dashboard'), icon: 'grid', exact: true, tone: '#3b6fd4' },
    { href: '/app/atelier', label: t('atelier'), icon: 'beaker', tone: '#8059c4' },
    { href: '/app/materials', label: t('materials'), icon: 'flask', tone: '#3f8a5c' },
    { href: '/app/batches', label: t('batches'), icon: 'scale', tone: '#b97a35' },
    { href: '/app/log', label: t('logTitle'), icon: 'list', tone: '#7a7a82' },
  ];
  /* Je neus: alles wat over ruiken, onthouden en eerlijk beoordelen gaat. */
  const nose: NavItem[] = !modules.nose ? [] : [
    { href: '/app/journal', label: l === 'nl' ? 'Geurdagboek' : 'Scent journal', icon: 'book', tone: '#b0607a' },
    { href: '/app/training', label: l === 'nl' ? 'Neustraining' : 'Nose training', icon: 'target', tone: '#2f8f83' },
    { href: '/app/blind', label: l === 'nl' ? 'Blindtest' : 'Blind test', icon: 'blind', tone: '#5d6fb8' },
  ];
  const collection: NavItem[] = !modules.collection ? [] : [
    { href: '/app/collection', label: t('collection'), icon: 'bottle', tone: '#c0506f' },
    ...(modules.mixlab ? [{ href: '/app/mixlab', label: t('mixlab'), icon: 'spark', tone: '#3a8f8f' }] : []),
  ];
  const groups = [
    { label: 'Lab', items: lab },
    { label: l === 'nl' ? 'Je neus' : 'Your nose', items: nose },
    { label: l === 'nl' ? 'Collectie' : 'Collection', items: collection },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="relative isolate min-h-dvh lg:grid lg:grid-cols-[236px_minmax(0,1fr)]">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-app/70" aria-hidden="true" />
      <AppSidebar
        brand={t('brand')}
        groups={groups}
        account={{ name: displayName, email: user.email ?? '', locale: l, L: dict[l] }}
        newLabel={t('ideaNew')}
        searchLabel={t('searchOpen')}
        notifications={notifications}
      />
      <CommandPalette L={dict[l]} />
      <NewIdeaDialog L={dict[l]} locale={l} />
      <CreateDrawers L={dict[l]} locale={l} axes={AXES_NAMES[l]} ownFamilies={parseFamilies(profile?.layout)} />
      <div className="min-w-0 max-w-[1560px] px-[clamp(16px,3.5vw,32px)] pt-5 pb-16 lg:pt-7">{children}</div>
    </div>
  );
}
