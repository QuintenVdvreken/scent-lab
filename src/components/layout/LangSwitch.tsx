import { getT } from '@/lib/i18n';
import { setLocale } from '@/app/actions/prefs';

export async function LangSwitch() {
  const { l } = await getT();
  return (
    <form action={setLocale} className="flex gap-0.5">
      {(['en', 'nl'] as const).map((locale) => (
        <button
          key={locale}
          name="locale"
          value={locale}
          aria-pressed={locale === l}
          className="rounded-control px-2 py-0.5 text-xs text-muted transition-colors aria-pressed:bg-fill aria-pressed:font-semibold aria-pressed:text-ink"
        >
          {locale.toUpperCase()}
        </button>
      ))}
    </form>
  );
}
