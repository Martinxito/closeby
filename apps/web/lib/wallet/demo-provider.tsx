'use client';

// Guest login for demos: you type a name, we add a number, and you are a full user
// (docs/decisions/0012-demo-login.md).
//
// The guest holds a real Devnet keypair, so everything downstream is the real thing: our
// fee payer pays for them, they hold test USDC, and this file signs actual Devnet
// transactions in the background with no pop-up, exactly as a Privy embedded wallet does.
// The escrow cannot tell the difference, which is the point: the demo exercises the app,
// not a simulation of it.
//
// Asking for the name is a dialog on the page, not `window.prompt`: a prompt blocks the
// whole tab, looks like a browser warning, and some browsers refuse to show it at all.

import { Keypair, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { Buffer } from 'buffer';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { UserError, friendlyMessage } from '../user-error';
import { WalletContext } from './context';
import { startDemoSession, type DemoSession } from './demo-session';
import type { Wallet } from './types';
import './demo-provider.css';

const STORAGE_KEY = 'closeby.demoWallet.v1';

export function DemoWalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<DemoSession | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismissError = useCallback(() => setError(null), []);

  // localStorage does not exist on the server, so the session is restored after mount.
  useEffect(() => {
    setUser(readStored());
    setReady(true);
  }, []);

  // Opening the dialog is all `login` does. It never rejects: screens call it from
  // `onClick` and throw the promise away (decision 0011).
  const login = useCallback(async () => {
    setError(null);
    setAsking(true);
  }, []);

  const logout = useCallback(async () => {
    writeStored(null);
    setUser(null);
  }, []);

  const enter = useCallback(async (name: string) => {
    try {
      const session = await startDemoSession(name);
      writeStored(session);
      setUser(session);
      setAsking(false);
    } catch (err) {
      // The Server Action's messages are written for the screen; anything else is generic.
      setError(friendlyMessage(err, 'No pudimos crear tu usuario de prueba. Intenta de nuevo.'));
      setAsking(false);
    }
  }, []);

  const secretKey = user?.secretKey ?? null;
  // Signs with the guest's own key, in the background. Only the user's signature is added;
  // our server adds the fee payer's (lib/solana/relay.ts).
  const signTransaction = useCallback(
    async (transactionBase64: string): Promise<string> => {
      if (!secretKey) throw new UserError('Entra para continuar.');
      const tx = VersionedTransaction.deserialize(Buffer.from(transactionBase64, 'base64'));
      tx.sign([Keypair.fromSecretKey(bs58.decode(secretKey))]);
      return Buffer.from(tx.serialize()).toString('base64');
    },
    [secretKey],
  );

  const token = user?.token ?? null;
  const getAccessToken = useCallback(async () => token, [token]);

  const wallet = useMemo<Wallet>(
    () => ({
      ready,
      address: user?.address ?? null,
      label: user?.label ?? null,
      login,
      logout,
      error,
      dismissError,
      signTransaction,
      getAccessToken,
    }),
    [ready, user, login, logout, error, dismissError, signTransaction, getAccessToken],
  );

  return (
    <WalletContext.Provider value={wallet}>
      {children}
      {asking && <NameDialog onCancel={() => setAsking(false)} onEnter={enter} />}
    </WalletContext.Provider>
  );
}

/** Asks for a name. The number that makes it unique is added by the server. */
function NameDialog({ onEnter, onCancel }: { onEnter: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    await onEnter(name);
    setBusy(false);
  }

  return (
    // Clicking the backdrop closes it; clicking the card must not, hence the stopped event.
    <div className="demo-backdrop" onClick={onCancel} role="presentation">
      <form
        className="demo-dialog"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
        aria-labelledby="demo-dialog-title"
      >
        <strong id="demo-dialog-title">¿Cómo te llamas?</strong>
        <p className="muted">
          Es una demostración: creamos un usuario de prueba al instante, sin correo ni contraseña. Le agregamos un número
          para que no se confunda con otro.
        </p>
        <input
          ref={input}
          className="demo-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Tu nombre"
          maxLength={24}
          autoComplete="off"
          aria-label="Tu nombre"
        />
        <button type="submit" className="button button-primary" disabled={busy || !name.trim()}>
          {busy ? 'Creando tu usuario…' : 'Entrar'}
        </button>
        <button type="button" className="link-button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </form>
    </div>
  );
}

function readStored(): DemoSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DemoSession) : null;
  } catch {
    return null; // private mode or blocked storage: start logged out
  }
}

function writeStored(user: DemoSession | null): void {
  try {
    if (user) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: the session lasts until the tab closes.
  }
}
