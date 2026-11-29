import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WalletAlert } from '@/components/wallet-alert';
import { WalletProvider } from '@/lib/wallet';
import './globals.css';

export const metadata: Metadata = {
  title: 'Closeby',
  description: 'Vende y compra activos digitales con pago protegido: el vendedor recibe la plata cuando el comprador confirma.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CL" data-scroll-behavior="smooth">
      <body>
        <WalletProvider>
          {children}
          {/* Inside the provider, and only once: a failed login belongs to no screen. */}
          <WalletAlert />
        </WalletProvider>
      </body>
    </html>
  );
}
