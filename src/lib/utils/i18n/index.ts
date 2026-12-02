import { cookies } from 'next/headers';
import { dict, type Locale, type Key } from './dict';
export async function getT() {
  const c = (await cookies()).get('locale')?.value;
  const l: Locale = c === 'en' ? 'en' : 'nl';
  return { l, t: (k: Key) => dict[l][k] };
}
