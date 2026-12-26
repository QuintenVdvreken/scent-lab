import { AiNoticeHost } from '@/components/ai/AiNotice';
import LumenProvider from '@/components/ai/LumenProvider';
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
import { parseAccountPrefs, type AccountPrefs } from '@/lib/prefs';
import LookSync from '@/components/layout/LookSync';
import { getProviderStatuses } from '@/lib/ai/providers';
import NavProgress from '@/components/ui/NavProgress';

/** Uitstraling en glassterkte uit je profiel, voor LookSync. */
const lookOf = ({ look, glass }: AccountPrefs) => ({ look, glass });

/** Zonder sleutel op de server is er geen Lumen, dus ook geen knop. */
const lumenReady = () => getProviderStatuses().some((p) => p.configured);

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
  ];
  /* Neus (dagboek, training, blindtest) en Collectie (met Mixlab) zijn elk één item. Staat een module uit,
     dan blijft het item zichtbaar maar stil: de pagina zegt waar je hem aanzet. Het logboek zit op het dashboard. */
  const more: NavItem[] = [
    { href: '/app/nose', label: t('dNose'), icon: 'target', quiet: !modules.nose },
    { href: '/app/collection', label: t('dCollection'), icon: 'bottle', quiet: !modules.collection },
  ];
  const groups = [
    { label: 'Lab', items: lab },
    { label: t('dMoreGroup'), items: more },
  ];

  return (
    <div className="app-shell relative isolate">
      <div className="app-backdrop pointer-events-none fixed inset-0 -z-10 bg-app/70" aria-hidden="true" />
      <NavProgress />
      <LookSync {...lookOf(parseAccountPrefs(profile?.layout))} />
      <AppSidebar
        brand={t('brand')}
        groups={groups}
        account={{ name: displayName, email: user.email ?? '', locale: l, L: dict[l] }}
        newLabel={t('ideaNew')}
        searchLabel={t('searchOpen')}
        notifications={notifications}
      />
      <LumenProvider aiEnabled={(profile?.ai_enabled ?? true) && lumenReady()} nl={l === 'nl'}>
      <CommandPalette L={dict[l]} />
      <AiNoticeHost seen={Boolean((profile?.layout as { ai_notice_v2?: boolean } | null)?.ai_notice_v2)} aiEnabled={profile?.ai_enabled ?? true} />
      <NewIdeaDialog L={dict[l]} nl={l === 'nl'} />
      <CreateDrawers L={dict[l]} locale={l} axes={AXES_NAMES[l]} ownFamilies={parseFamilies(profile?.layout)} />
      <main id="main" className="min-w-0 max-w-[1560px] px-[clamp(16px,3.5vw,32px)] pt-5 pb-[calc(var(--dock)+40px)] md:pt-7">{children}</main>
      </LumenProvider>
    </div>
  );
}
