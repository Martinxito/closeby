import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WalletAlert } from '@/components/wallet-alert';
import { HOME } from '@/lib/i18n';
import { getLang } from '@/lib/lang-server';
import { WalletProvider } from '@/lib/wallet';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Closeby', description: HOME[await getLang()].description };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Only the home page is translated; everything else is Chilean Spanish whatever the choice.
  const lang = await getLang();
  return (
    <html lang={lang === 'en' ? 'en' : 'es-CL'} data-scroll-behavior="smooth">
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
