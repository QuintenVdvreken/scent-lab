import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { SiteHeader } from '@/components/SiteHeader';
import AuthForm from '@/components/AuthForm';
export default async function Page() {
  const { l } = await getT();
  return (<><SiteHeader /><main className="wrap"><AuthForm mode="signup" L={dict[l]} /></main></>);
}
