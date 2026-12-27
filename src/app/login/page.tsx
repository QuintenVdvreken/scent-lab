import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { safeNextPath } from '@/lib/db/origin';
import { AuthShell } from '@/components/AuthShell';
import AuthForm from '@/components/AuthForm';

export const generateMetadata = titled('loginBtn');

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { l } = await getT();
  const sp = await searchParams;
  const L = dict[l];
  const notice = sp?.error === 'oauth' ? L.errOauth : sp?.error ? L.errLink : undefined;
  /* Alleen een pad binnen de app wordt meegegeven; de server controleert het opnieuw. */
  const next = safeNextPath(sp?.next, '');
  return (
    <AuthShell l={l}>
      <AuthForm mode="login" L={L} notice={notice} next={next.startsWith('/app') ? next : undefined} />
    </AuthShell>
  );
}
