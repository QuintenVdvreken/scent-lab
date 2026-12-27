import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { getUser } from '@/lib/db/server';
import { AuthShell } from '@/components/AuthShell';
import AuthForm from '@/components/AuthForm';

/* Hier komt de link uit de resetmail terecht (via /auth/callback, dat de sessie zet). */
export const generateMetadata = titled('authResetTitle');

export default async function Page() {
  const { l } = await getT();
  const user = await getUser();
  return (
    <AuthShell l={l}>
      <AuthForm mode="reset" L={dict[l]} expired={!user} />
    </AuthShell>
  );
}
