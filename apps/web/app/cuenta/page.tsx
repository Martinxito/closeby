import type { Metadata } from 'next';
import Link from 'next/link';
// The /ssr entry is the server-safe build: the default one is a client component.
import { FileArrowUp, Handshake } from '@phosphor-icons/react/ssr';
import { TestBalance } from '@/components/test-balance';
import SiteHeader from '../site-header';
import { SellingList } from './selling-list';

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
            <FileArrowUp className="sell-tile-icon" weight="bold" aria-hidden="true" />
            <strong>Activo digital</strong>
            <span>Audio, video, imágenes o informes.</span>
          </Link>
          <Link className="sell-tile" href="/vender?tipo=presencial">
            <Handshake className="sell-tile-icon" weight="bold" aria-hidden="true" />
            <strong>Junta presencial</strong>
            <span>Se lo entregas a alguien en persona.</span>
          </Link>
        </div>

        {/* Below the two ways in: what is already out there, and where each one stands. */}
        <SellingList />
      </main>
    </>
  );
}
