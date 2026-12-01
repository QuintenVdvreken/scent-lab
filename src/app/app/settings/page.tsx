import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { formatBatchNumber } from '@/lib/calc/batch';
import { SettingsForm, PasswordForm, ImportForm, DeleteForm, type ProfileData } from '@/components/SettingsForms';
import { isLevel } from '@/lib/experience';
export default async function Settings() {
  const { t, l } = await getT(); const s = await createClient();
  const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login');
  const { data } = await s.from('profiles').select('*').eq('id', user.id).single();
  if (!data) redirect('/app');
  const p = data as ProfileData & { calendar_token: string };
  const host = (await headers()).get('host');
  const preview = formatBatchNumber(p.batch_format, { date: new Date(), code: 'ORCH', seq: 1 });
  const level = isLevel(user.user_metadata?.experience) ? String(user.user_metadata.experience) : '';
  return (
    <>
      <div style={{ maxWidth: 720 }}><h1>{t('sTitle')}</h1><div style={{ height: 16 }} />
      <SettingsForm L={dict[l]} p={p} preview={preview} level={level} calendarUrl={`https://${host}/api/calendar/${p.calendar_token}.ics`} />
      <div style={{ height: 24 }} /><PasswordForm L={dict[l]} /><ImportForm L={dict[l]} /><DeleteForm L={dict[l]} /></div>
    </>
  );
}
