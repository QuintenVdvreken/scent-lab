import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { formatBatchNumber } from '@/lib/batches/batch';
import { SettingsForm, PasswordForm, ImportForm, DeleteForm, type ProfileData } from '@/components/common/SettingsForms';
import { isLevel } from '@/lib/experience';
import { PageHeader } from '@/components/ui';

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
  const preview = formatBatchNumber(profile.batch_format, { date: new Date(), code: 'ORCH', seq: 1 });
  const level = isLevel(user.user_metadata?.experience) ? String(user.user_metadata.experience) : '';

  return (
    <div className="max-w-[720px]">
      <PageHeader title={t('sTitle')} />
      <SettingsForm
        L={dict[l]}
        p={profile}
        preview={preview}
        level={level}
        calendarUrl={`https://${host}/api/calendar/${profile.calendar_token}.ics`}
      />
      <div className="mt-6 grid gap-4">
        <PasswordForm L={dict[l]} />
        <ImportForm L={dict[l]} />
        <DeleteForm L={dict[l]} />
      </div>
    </div>
  );
}
