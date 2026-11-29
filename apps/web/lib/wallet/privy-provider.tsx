'use client';

// Privy: login with email or Google, and a Solana embedded wallet created on first login.
// The user never installs anything, never sees a seed phrase and never approves a pop-up:
// transactions are signed in the background (showWalletUIs: false) and our server adds
// the fee payer's signature (lib/solana/relay.ts). Screens use the same `Wallet` shape
// as the mock (./types.ts), so nothing else changes.

import { PrivyProvider, usePrivy } from '@privy-io/react-auth';
import { useSignTransaction, useWallets } from '@privy-io/react-auth/solana';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { UserError, friendlyMessage } from '../user-error';
import { WalletContext } from './context';
import type { Wallet } from './types';

export function PrivyWalletProvider({ children }: { children: ReactNode }) {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  // Without an app ID there is no login, but there is still a site. Throwing here took the
  // whole thing down, build included: `next build` renders every static page, so a missing
  // variable stopped the build itself (CI builds with no secrets on purpose). The pages
  // render, and pressing "Entrar" says what is wrong instead of doing nothing.
  if (!appId) return <UnconfiguredWallet>{children}</UnconfiguredWallet>;

  return (
    <PrivyProvider
      appId={appId}
      config={{
        // Email first: Google blocks its login inside Instagram/WhatsApp in-app browsers,
        // which is where shared deal links usually open.
        loginMethods: ['email', 'google'],
        appearance: { theme: 'light', accentColor: '#4d47a7', showWalletLoginFirst: false },
        embeddedWallets: {
          solana: { createOnLogin: 'users-without-wallets' },
          ethereum: { createOnLogin: 'off' },
          // No confirmation modals: the buttons in our screens are the confirmation.
          showWalletUIs: false,
        },
      }}
    >
      <PrivyWalletBridge>{children}</PrivyWalletBridge>
    </PrivyProvider>
  );
}

/** Adapts Privy's hooks to our `Wallet` interface. */
function PrivyWalletBridge({ children }: { children: ReactNode }) {
  const privy = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { signTransaction: privySign } = useSignTransaction();

  // The Solana embedded wallet Privy created for this user (the only wallet we enable).
  const embedded = wallets[0] ?? null;
  const address = privy.authenticated ? (embedded?.address ?? null) : null;
  const label = privy.user?.email?.address ?? privy.user?.google?.email ?? null;

  // Login and logout are called from `onClick`, which discards what they return. So they
  // must not reject: a rejection with nobody listening is a button that does nothing, and
  // that is how the old test login failed for a whole day (decision 0011). Whatever goes
  // wrong is kept here instead, and <WalletAlert> is what shows it.
  const [error, setError] = useState<string | null>(null);
  const dismissError = useCallback(() => setError(null), []);

  // `unknown`, not `Promise<unknown>`: Privy's logout is synchronous and its login is not.
  // Awaiting either is correct, and a throw from the synchronous one is caught just the same.
  const attempt = useCallback(async (action: () => unknown, fallback: string) => {
    setError(null);
    try {
      await action();
    } catch (err) {
      // Closing the modal is a decision, not a failure: it must not raise an alarm.
      if (isDismissal(err)) return;
      setError(friendlyMessage(err, fallback));
    }
  }, []);

  const login = useCallback(
    () => attempt(() => privy.login(), 'No pudimos abrir el ingreso. Intenta de nuevo.'),
    [attempt, privy],
  );
  const logout = useCallback(
    () => attempt(() => privy.logout(), 'No pudimos cerrar tu sesión. Intenta de nuevo.'),
    [attempt, privy],
  );

  const signTransaction = useCallback(
    async (transactionBase64: string): Promise<string> => {
      if (!embedded) throw new UserError('Entra para continuar.');
      const unsigned = Buffer.from(transactionBase64, 'base64');
      const { signedTransaction } = await privySign({
        transaction: new Uint8Array(unsigned),
        wallet: embedded,
        chain: 'solana:devnet',
        options: { uiOptions: { showWalletUIs: false } },
      });

      // Privy returns the whole signed transaction; some wallets return only the 64-byte
      // signature. Handle both: in that case, put the signature in the user's slot.
      if (signedTransaction.length === 64) {
        const tx = VersionedTransaction.deserialize(unsigned);
        const index = tx.message.staticAccountKeys.findIndex((k) => k.equals(new PublicKey(embedded.address)));
        if (index < 0) throw new Error('The user is not a signer of this transaction.');
        tx.signatures[index] = signedTransaction;
        return Buffer.from(tx.serialize()).toString('base64');
      }
      return Buffer.from(signedTransaction).toString('base64');
    },
    [embedded, privySign],
  );

  // Privy's access token (refreshed by the SDK). Our server verifies it and looks up
  // this user's embedded wallet (lib/auth/privy.ts).
  const getAccessToken = useCallback(async () => (privy.authenticated ? privy.getAccessToken() : null), [privy]);

  const wallet = useMemo<Wallet>(
    () => ({
      // Logged-out users are "ready" as soon as the SDK is; logged-in users once their wallet loads.
      ready: privy.ready && (!privy.authenticated || (walletsReady && address !== null)),
      address,
      label,
      login,
      logout,
      error,
      dismissError,
      signTransaction,
      getAccessToken,
    }),
    [privy.ready, privy.authenticated, walletsReady, address, label, login, logout, error, dismissError, signTransaction, getAccessToken],
  );

  return <WalletContext.Provider value={wallet}>{children}</WalletContext.Provider>;
}

/**
 * Stand-in for a deployment with no `NEXT_PUBLIC_PRIVY_APP_ID`. Nobody can log in, and the
 * screens say so the moment someone tries, rather than offering a button that goes nowhere.
 * It grants nothing: no address, no token, so every server check still refuses.
 */
function UnconfiguredWallet({ children }: { children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const dismissError = useCallback(() => setError(null), []);

  const login = useCallback(async () => {
    // For us, in the logs. The message above is for whoever pressed the button.
    console.error('Missing NEXT_PUBLIC_PRIVY_APP_ID. See apps/web/.env.example.');
    setError('El ingreso no está disponible en este momento. Vuelve a intentarlo más tarde.');
  }, []);

  const wallet = useMemo<Wallet>(
    () => ({
      ready: true,
      address: null,
      label: null,
      login,
      // Unreachable: nobody is ever logged in here, so no screen offers a way out.
      logout: async () => {},
      error,
      dismissError,
      signTransaction: async () => {
        throw new UserError('El ingreso no está disponible en este momento.');
      },
      getAccessToken: async () => null,
    }),
    [login, error, dismissError],
  );

  return <WalletContext.Provider value={wallet}>{children}</WalletContext.Provider>;
}

/** Whether the user simply closed Privy's modal, which is not something to report. */
function isDismissal(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /cancel|closed|dismiss|abort|user rejected|exited/i.test(message);
}
