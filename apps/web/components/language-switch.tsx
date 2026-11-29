'use client';

import { useRouter } from 'next/navigation';
import { LANG_COOKIE, LANGS, type Lang } from '@/lib/i18n';

/** "ES | EN" in the header. Saves the choice for a year and re-renders the page in it. */
export function LanguageSwitch({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  const choose = (next: Lang) => {
    if (next === lang) return;
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };
  return (
    <span className="lang-switch" role="group" aria-label={label}>
      {LANGS.map((code) => (
        <button key={code} type="button" aria-pressed={code === lang} onClick={() => choose(code)}>
          {code.toUpperCase()}
        </button>
      ))}
    </span>
  );
}
