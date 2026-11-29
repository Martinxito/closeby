import Link from 'next/link';
import { HOME } from '@/lib/i18n';
import { getLang } from '@/lib/lang-server';
import DealPreview from './deal-preview';
import SiteHeader from './site-header';

export default async function HomePage() {
  const lang = await getLang();
  const t = HOME[lang];
  return (
    <>
      <SiteHeader lang={lang} />
      <main>
        <section className="hero page-width" aria-labelledby="home-title">
          <div className="hero-copy">
            <p className="eyebrow" data-intro-copy>{t.eyebrow}</p>
            <h1 id="home-title">
              <span className="hero-line"><span data-intro-line>{t.title[0]}</span></span>
              <span className="hero-line"><span data-intro-line>{t.title[1]}<span className="hero-period">.</span></span></span>
            </h1>
            <p className="hero-description" data-intro-copy>{t.lead}</p>
            <div className="hero-actions" data-intro-copy>
              <Link className="button button-primary" href="/vender">{t.sell} <span aria-hidden="true">→</span></Link>
              <a className="button" href="#como-funciona">{t.how} <span aria-hidden="true">↘</span></a>
            </div>
          </div>
          <DealPreview copy={t.preview} />
        </section>
        <section className="guide" id="como-funciona" aria-labelledby="guide-title">
          <div className="page-width guide-inner">
            <h2 id="guide-title">{t.faqTitle}</h2>
            <div className="guide-questions">
              {t.faq.map(({ q, a }) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="page-width site-footer">
        <Link href="/" className="wordmark" aria-label={t.nav.home}>closeby<span className="brand-dot" aria-hidden="true">.</span></Link>
      </footer>
    </>
  );
}
