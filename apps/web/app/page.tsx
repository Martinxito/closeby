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
            <p className="eyebrow" data-intro-copy>Para vender archivos por Instagram o WhatsApp</p>
            <h1 id="home-title">
              <span className="hero-line"><span data-intro-line>Ni pagas a ciegas.</span></span>
              <span className="hero-line"><span data-intro-line>Ni entregas gratis<span className="hero-period">.</span></span></span>
            </h1>
            <p className="hero-description" data-intro-copy>
              Subes tu beat, tus fotos o tus apuntes y compartes un link. El comprador paga, la plata queda guardada aparte y te llega cuando los dos aceptan. Si no cierran el trato, se le devuelve.
            </p>
            <div className="hero-actions" data-intro-copy>
              <Link className="button button-primary" href="/vender">Vender un archivo <span aria-hidden="true">→</span></Link>
              <a className="button" href="#como-funciona">Cómo funciona <span aria-hidden="true">↘</span></a>
            </div>
          </div>
          <DealPreview />
        </section>
        <section className="guide" id="como-funciona" aria-labelledby="guide-title">
          <div className="page-width guide-inner">
            <h2 id="guide-title">Cómo funciona</h2>
            <div className="guide-questions">
              <details>
                <summary>¿Qué puedo vender?</summary>
                <p>Cualquier archivo de hasta 50 MB: beats, fotos, diseños, videos, informes o apuntes. También cosas que entregas en persona, como una bicicleta o un celular.</p>
              </details>
              <details>
                <summary>¿Cómo me compra la otra persona?</summary>
                <p>Le mandas el link por chat o le muestras el QR. Entra con su email, ve una muestra del archivo y paga en pesos. No tiene que instalar nada.</p>
              </details>
              <details>
                <summary>¿Cómo sabe el comprador que el archivo es lo que dices?</summary>
                <p>Antes de pagar ve una muestra y una nota de nuestro revisor con inteligencia artificial, que abrió el archivo completo y le dice si calza con tu descripción.</p>
              </details>
              <details>
                <summary>¿Cuándo me llega la plata?</summary>
                <p>Cuando los dos tocan Aceptar: uno acepta y el otro tiene 5 segundos para aceptar también. En ese momento te pagamos y el comprador puede descargar el archivo.</p>
              </details>
              <details>
                <summary>¿Y si el comprador se arrepiente?</summary>
                <p>Mientras no cierren el trato puede cancelar, y le devolvemos todo. Si nunca lo cierran, la plata vuelve sola al comprador.</p>
              </details>
              <details>
                <summary>¿Quién tiene la plata mientras tanto?</summary>
                <p>Nadie. Queda guardada aparte, con reglas que ni nosotros podemos saltarnos: solo puede ir al comprador o al vendedor.</p>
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
