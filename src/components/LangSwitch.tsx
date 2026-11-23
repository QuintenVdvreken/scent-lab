import { getT } from '@/lib/i18n';
import { setLocale } from '@/app/actions/prefs';
export async function LangSwitch() {
  const { l } = await getT();
  return (
    <form action={setLocale} className="lang">
      {(['nl', 'en'] as const).map((x) => <button key={x} name="locale" value={x} aria-pressed={x === l} className="chip">{x.toUpperCase()}</button>)}
    </form>
  );
}
