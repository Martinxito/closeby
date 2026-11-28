import Link from 'next/link';
import DealPreview from './deal-preview';
import SiteHeader from './site-header';

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero page-width" aria-labelledby="home-title">
          <div className="hero-copy">
            <p className="eyebrow" data-intro-copy>Activos digitales con pago protegido</p>
            <h1 id="home-title">
              <span className="hero-line"><span data-intro-line>Paga primero.</span></span>
              <span className="hero-line"><span data-intro-line>Libera al recibir<span className="hero-period">.</span></span></span>
            </h1>
            <p className="hero-description" data-intro-copy>
              Vende audio, video, imágenes o informes. El comprador paga antes y recibes la plata cuando confirma.
            </p>
            <div className="hero-actions" data-intro-copy>
              <Link className="button button-primary" href="/vender">Vender un activo digital <span aria-hidden="true">→</span></Link>
              <a className="button" href="#demo">Ver un trato <span aria-hidden="true">↘</span></a>
            </div>
          </div>
          <DealPreview />
        </section>
        <section className="guide" id="como-funciona" aria-labelledby="guide-title">
          <div className="page-width guide-inner">
            <h2 id="guide-title">Cómo funciona</h2>
            <div className="guide-questions">
              <details>
                <summary>¿Cómo entro a una venta?</summary>
                <p>Abre el link que te compartieron por chat o escanea el QR. Los dos llevan a la misma página.</p>
              </details>
              <details>
                <summary>¿Cuándo recibe la plata el vendedor?</summary>
                <p>Cuando el comprador desbloquea el activo digital y confirma que lo recibió. Si no confirma a tiempo, se le paga igual al vendedor.</p>
              </details>
              <details>
                <summary>¿Y si me arrepiento antes de abrir el activo digital?</summary>
                <p>Mientras no desbloquees el activo digital puedes cancelar, y te devolvemos toda la plata.</p>
              </details>
            </div>
          </div>
        </section>
      </main>
      <footer className="page-width site-footer">
        <Link href="/" className="wordmark" aria-label="Closeby, inicio">closeby<span className="brand-dot" aria-hidden="true">.</span></Link>
      </footer>
    </>
  );
}
