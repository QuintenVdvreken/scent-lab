import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { AuthShell } from '@/components/AuthShell';
import AuthForm from '@/components/AuthForm';
export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { l } = await getT();
  const sp = await searchParams;
  return (
    <AuthShell l={l}>
      <AuthForm mode="login" L={dict[l]} notice={sp?.error ? dict[l].errOauth : undefined} />
    </AuthShell>
  );
}
