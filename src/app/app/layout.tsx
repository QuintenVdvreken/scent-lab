import { AiNoticeHost } from '@/components/ai/AiNotice';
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
import { parseAccountPrefs } from '@/lib/prefs';
import LookSync from '@/components/layout/LookSync';
import NavProgress from '@/components/ui/NavProgress';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect('/login');

  const { t, l } = await getT();
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('layout,display_name,ai_enabled').single();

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
    { href: '/app', label: t('dashboard'), icon: 'grid', exact: true },
    { href: '/app/atelier', label: t('atelier'), icon: 'beaker' },
    { href: '/app/materials', label: t('materials'), icon: 'flask' },
    { href: '/app/batches', label: t('batches'), icon: 'scale' },
    { href: '/app/log', label: t('logTitle'), icon: 'list' },
  ];
  /* Je neus: alles wat over ruiken, onthouden en eerlijk beoordelen gaat. */
  const nose: NavItem[] = !modules.nose ? [] : [
    { href: '/app/journal', label: l === 'nl' ? 'Geurdagboek' : 'Scent journal', icon: 'book' },
    { href: '/app/training', label: l === 'nl' ? 'Neustraining' : 'Nose training', icon: 'target' },
    { href: '/app/blind', label: l === 'nl' ? 'Blindtest' : 'Blind test', icon: 'blind' },
  ];
  const collection: NavItem[] = !modules.collection ? [] : [
    { href: '/app/collection', label: t('collection'), icon: 'bottle' },
    ...(modules.mixlab ? [{ href: '/app/mixlab', label: t('mixlab'), icon: 'spark' }] : []),
  ];
  const groups = [
    { label: 'Lab', items: lab },
    { label: l === 'nl' ? 'Je neus' : 'Your nose', items: nose },
    { label: l === 'nl' ? 'Collectie' : 'Collection', items: collection },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="app-shell relative isolate">
      <div className="app-backdrop pointer-events-none fixed inset-0 -z-10 bg-app/70" aria-hidden="true" />
      <NavProgress />
      <LookSync look={parseAccountPrefs(profile?.layout).look} />
      <AppSidebar
        brand={t('brand')}
        groups={groups}
        account={{ name: displayName, email: user.email ?? '', locale: l, L: dict[l] }}
        newLabel={t('ideaNew')}
        searchLabel={t('searchOpen')}
        notifications={notifications}
      />
      <CommandPalette L={dict[l]} />
      <AiNoticeHost seen={Boolean((profile?.layout as { ai_notice_seen?: boolean } | null)?.ai_notice_seen)} aiEnabled={profile?.ai_enabled ?? true} />
      <NewIdeaDialog L={dict[l]} locale={l} />
      <CreateDrawers L={dict[l]} locale={l} axes={AXES_NAMES[l]} ownFamilies={parseFamilies(profile?.layout)} />
      <div className="min-w-0 max-w-[1560px] px-[clamp(16px,3.5vw,32px)] pt-5 pb-[calc(var(--dock)+40px)] md:pt-7">{children}</div>
    </div>
  );
}
