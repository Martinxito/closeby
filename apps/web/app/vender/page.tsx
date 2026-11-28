import type { Metadata } from 'next';
import SiteHeader from '../site-header';
import { SaleKindChooser } from './sale-kind-chooser';

export const metadata: Metadata = { title: 'Vender | Closeby' };

export default async function SellPage({ searchParams }: PageProps<'/vender'>) {
  // `?tipo=presencial` opens the chooser on the in-person tab, so the shortcuts in
  // Tu cuenta land on the right form. Anything else falls back to the digital tab.
  const { tipo } = await searchParams;
  const initialKind = tipo === 'presencial' ? 'physical' : 'digital';

  return (
    <>
      <SiteHeader deal />
      <main className="app-page stack">
        <p className="eyebrow">Vender</p>
        <h1>Vende con pago protegido</h1>
        <p className="muted">Un activo digital (audio, video, imágenes, informes) o una junta presencial.</p>
        <SaleKindChooser initialKind={initialKind} />
      </main>
    </>
  );
}
