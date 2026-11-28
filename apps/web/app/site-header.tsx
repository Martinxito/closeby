import Link from 'next/link';
import { AccountNav } from './account-nav';

/**
 * `deal` drops the marketing links on app screens. `account` hides the account slot on
 * the account page itself, where a link back to it says nothing.
 */
export default function SiteHeader({ deal = false, account = true }: { deal?: boolean; account?: boolean }) {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="wordmark" aria-label="Closeby, inicio">
          <span className="brand-mark" aria-hidden="true" />
          closeby<span className="brand-dot" aria-hidden="true">.</span>
        </Link>
        <nav aria-label="Navegación principal">
          {deal ? (
            <Link href="/" className="nav-link">Volver al inicio <span aria-hidden="true">↗</span></Link>
          ) : (
            <>
              <a href="#como-funciona" className="nav-link nav-explainer">Cómo funciona</a>
              <Link href="/vender" className="nav-link">Vender <span aria-hidden="true">↗</span></Link>
            </>
          )}
          {account && <AccountNav />}
        </nav>
      </div>
    </header>
  );
}
