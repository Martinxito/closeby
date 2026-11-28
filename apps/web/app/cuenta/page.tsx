import type { Metadata } from 'next';
import Link from 'next/link';
import { TestBalance } from '@/components/test-balance';
import SiteHeader from '../site-header';

export const metadata: Metadata = { title: 'Tu cuenta | Closeby' };

export default function AccountPage() {
  return (
    <>
      <SiteHeader deal account={false} />
      <main className="app-page stack">
        <h1>Tu cuenta</h1>
        <TestBalance />

        <h2 className="section-title">Vender</h2>
        <div className="sell-tiles">
          <Link className="sell-tile" href="/vender?tipo=digital">
            <span className="sell-tile-arrow" aria-hidden="true">↗</span>
            <strong>Activo digital</strong>
            <span>Audio, video, imágenes o informes.</span>
          </Link>
          <Link className="sell-tile" href="/vender?tipo=presencial">
            <span className="sell-tile-arrow" aria-hidden="true">↗</span>
            <strong>Junta presencial</strong>
            <span>Se lo entregas a alguien en persona.</span>
          </Link>
        </div>
      </main>
    </>
  );
}
