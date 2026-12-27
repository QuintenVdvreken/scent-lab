import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { AuthShell } from '@/components/AuthShell';
import AuthForm from '@/components/AuthForm';
export const generateMetadata = titled('signupBtn');

export default async function Page() {
  const { l } = await getT();
  return (
    <AuthShell l={l} wide>
      <AuthForm mode="signup" L={dict[l]} nl={l === 'nl'} />
    </AuthShell>
  );
}
