import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WalletAlert } from '@/components/wallet-alert';
import { WalletProvider } from '@/lib/wallet';
import './globals.css';

export const metadata: Metadata = {
  title: 'Closeby',
  description: 'Compra y vende con desconocidos, en persona o por chat, sin que nadie se arriesgue: el comprador paga, la plata queda guardada aparte y le llega al vendedor cuando los dos aceptan.',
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
