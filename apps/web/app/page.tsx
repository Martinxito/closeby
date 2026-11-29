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
            <p className="eyebrow" data-intro-copy>Para comprar y vender con desconocidos</p>
            <h1 id="home-title">
              <span className="hero-line"><span data-intro-line>Ni pagas a ciegas.</span></span>
              <span className="hero-line"><span data-intro-line>Ni entregas gratis<span className="hero-period">.</span></span></span>
            </h1>
            <p className="hero-description" data-intro-copy>
              ¿Vendes un celular por Marketplace o Yapo, o un beat por Instagram? Compartes un link, el comprador paga y la plata queda guardada aparte. Te llega cuando los dos aceptan: al juntarse y revisar el producto, o al entregar el archivo. Si no cierran el trato, se le devuelve.
            </p>
            <div className="hero-actions" data-intro-copy>
              <Link className="button button-primary" href="/vender">Vender algo <span aria-hidden="true">→</span></Link>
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
                <p>Lo que vendes en Marketplace o Yapo y entregas en persona: un celular, una bicicleta, una consola. Y también archivos de hasta 50 MB, como beats, fotos, diseños, videos o apuntes.</p>
              </details>
              <details>
                <summary>¿Cómo me compra la otra persona?</summary>
                <p>Le mandas el link por chat o le muestras el QR. Entra con su email y paga en pesos, sin instalar nada. Si es en persona, propone dónde y cuándo juntarse, y tú aceptas.</p>
              </details>
              <details>
                <summary>¿Cómo sabe el comprador que es lo que dices?</summary>
                <p>En persona, lo revisa en la junta antes de aceptar. Si es un archivo, antes de pagar ve una muestra y una nota de nuestro revisor con inteligencia artificial, que abrió el archivo completo y le dice si calza con tu descripción.</p>
              </details>
              <details>
                <summary>¿Cuándo me llega la plata?</summary>
                <p>Cuando los dos tocan Aceptar: uno acepta y el otro tiene 5 segundos para aceptar también. En persona lo hacen en la junta, con el producto en la mano. Si es un archivo, en ese momento se desbloquea la descarga.</p>
              </details>
              <details>
                <summary>¿Y si algo sale mal?</summary>
                <p>Mientras no cierren el trato, el comprador puede cancelar y le devolvemos todo. Si el vendedor no acepta la junta, o nunca cierran el trato, se le devuelve la plata al comprador.</p>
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
