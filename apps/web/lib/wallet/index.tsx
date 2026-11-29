'use client';

// Public wallet API for screens. Screens import `useWallet` from here and never a provider
// SDK directly, so which login is in use is invisible to them.
//
// Two logins, and the server picks:
//   - Privy (./privy-provider.tsx): email or Google with a Solana embedded wallet. The real
//     one (decision 0003).
//   - Guest (./demo-provider.tsx): a name and a number, for demos where nobody should have
//     to hand over an email (decision 0012). Off unless the server says otherwise.
//
// The browser *asks* which one, through a Server Action, instead of reading a
// `NEXT_PUBLIC_` copy of the answer. That is deliberate: the login this replaces was
// chosen by a pair of variables that had to agree, and when they stopped agreeing nothing
// said so (decision 0011). One variable cannot disagree with itself.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { WalletContext } from './context';
import { DemoWalletProvider } from './demo-provider';
import { isDemoLoginEnabled } from './demo-session';
import { PrivyWalletProvider } from './privy-provider';
import type { Wallet } from './types';

/** Asked once per page load, not once per mount. A failed ask means the real login. */
let asked: Promise<boolean> | null = null;
const demoOffered = () => (asked ??= isDemoLoginEnabled().catch(() => false));

export function WalletProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void demoOffered().then((on) => {
      if (alive) setDemo(on);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (demo === null) return <StartingWallet>{children}</StartingWallet>;
  return demo ? <DemoWalletProvider>{children}</DemoWalletProvider> : <PrivyWalletProvider>{children}</PrivyWalletProvider>;
}

/**
 * While we are asking. `ready: false` is the state every screen already draws as "Cargando…",
 * the same one Privy sits in for its first seconds, so this adds no new case to handle.
 */
function StartingWallet({ children }: { children: ReactNode }) {
  const wallet = useMemo<Wallet>(
    () => ({
      ready: false,
      address: null,
      label: null,
      login: async () => {},
      logout: async () => {},
      error: null,
      dismissError: () => {},
      signTransaction: async () => {
        throw new Error('The wallet is still starting.');
      },
      getAccessToken: async () => null,
    }),
    [],
  );
  return <WalletContext.Provider value={wallet}>{children}</WalletContext.Provider>;
}

export { useWallet } from './context';
export type { Wallet } from './types';
