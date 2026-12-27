import { titled } from '@/lib/site/meta';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import HashScroll from '@/components/ui/HashScroll';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { SettingsForm, SettingsNav, AccountSettings, type ProfileData } from '@/components/common/SettingsForms';
import { isLevel } from '@/lib/experience';
import { PageHeader } from '@/components/ui';
import { BoardQuestionSettings, FamilyTagSettings } from '@/components/settings/CustomLists';
import { parseBoardQuestions } from '@/lib/formulas/ideaBoard';
import { materialsHaveTags, parseFamilies, tagCounts } from '@/lib/materials/tags';
import { emailConfigured } from '@/lib/notifyEmail';
import { loadModules } from '@/lib/modules-server';

export const generateMetadata = titled('settings');

export default async function Settings() {
  const { t, l } = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  if (!data) redirect('/app');

  const profile = data as ProfileData & { calendar_token: string };
  const host = (await headers()).get('host');
  const level = isLevel(user.user_metadata?.experience) ? String(user.user_metadata.experience) : '';
  const nl = l === 'nl';
  const tagsReady = await materialsHaveTags(supabase);
  const modules = await loadModules();
  const tagRows = tagsReady ? ((await supabase.from('materials').select('tags').eq('user_id', user.id)).data ?? []) : [];

  return (
    <div className="max-w-[1000px]">
      <HashScroll />
      <PageHeader title={t('sTitle')} sub={nl ? 'Alles wordt meteen bewaard.' : 'Everything saves as you go.'} />
      <div className="lg:grid lg:grid-cols-[176px_minmax(0,1fr)] lg:gap-10">
        <SettingsNav nl={nl} />
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-9 pb-24">
          <SettingsForm
            L={dict[l]}
            p={{ ...profile, locale: l }}
            level={level}
            calendarUrl={`https://${host}/api/calendar/${profile.calendar_token}.ics`}
            emailReady={emailConfigured()}
            modules={modules}
          />
          <BoardQuestionSettings nl={nl} initial={parseBoardQuestions(profile.layout)} />
          <FamilyTagSettings
            nl={nl}
            families={parseFamilies(profile.layout)}
            tags={tagCounts(tagRows as { tags?: string[] | null }[])}
            tagsReady={tagsReady}
          />
          <AccountSettings L={dict[l]} nl={nl} email={user.email ?? ''} />
        </div>
      </div>
    </div>
  );
}
