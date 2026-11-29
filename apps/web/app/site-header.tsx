import Link from 'next/link';
import { LanguageSwitch } from '@/components/language-switch';
import { HOME, type Lang } from '@/lib/i18n';
import { AccountNav } from './account-nav';

/**
 * `deal` drops the marketing links on app screens. `account` hides the account slot on
 * the account page itself, where a link back to it says nothing. `lang` only comes from
 * the home page: it is the one screen that switches language, so it also shows the switch.
 */
export default function SiteHeader({ deal = false, account = true, lang }: { deal?: boolean; account?: boolean; lang?: Lang }) {
  const t = HOME[lang ?? 'es'];
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="wordmark" aria-label={t.nav.home}>
          <span className="brand-mark" aria-hidden="true" />
          closeby<span className="brand-dot" aria-hidden="true">.</span>
        </Link>
        <nav aria-label={t.nav.main}>
          {deal ? (
            <Link href="/" className="nav-link">{t.nav.back} <span aria-hidden="true">↗</span></Link>
          ) : (
            <>
              <a href="#como-funciona" className="nav-link nav-explainer">{t.nav.how}</a>
              <Link href="/vender" className="nav-link">{t.nav.sell} <span aria-hidden="true">↗</span></Link>
            </>
          )}
          {lang && <LanguageSwitch lang={lang} label={t.nav.language} />}
          {account && <AccountNav labels={{ ...t.account, balance: lang === 'en' ? 'Balance' : 'Saldo' }} />}
        </nav>
      </div>
    </header>
  );
}
