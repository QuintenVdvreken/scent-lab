import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { AuthShell } from '@/components/AuthShell';
import AuthForm from '@/components/AuthForm';
export const generateMetadata = titled('forgotTitle');

export default async function Page() {
  const { l } = await getT();
  return (
    <AuthShell l={l}>
      <AuthForm mode="forgot" L={dict[l]} />
    </AuthShell>
  );
}
