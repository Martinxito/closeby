'use client';

import { Plus, SignIn, SignOut, Wallet } from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import { addTestFunds, fetchBalance, type Balance } from '@/lib/balance';
import { formatClp } from '@/lib/format';
import { friendlyMessage } from '@/lib/user-error';
import { useWallet } from '@/lib/wallet';

/** The account page's panel: balance, test funds and the way out. */
export function TestBalance() {
  const wallet = useWallet();
  const [balance, setBalance] = useState<Balance | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBalance(await fetchBalance(wallet));
      setError(null);
    } catch (err) {
      setError(friendlyMessage(err, 'No pudimos revisar tu saldo.'));
    }
  }, [wallet]);

  useEffect(() => {
    if (wallet.address) void refresh();
  }, [wallet.address, refresh]);

  // The login provider takes a few seconds to start (Privy): say so instead of a blank gap.
  if (!wallet.ready) return <p className="muted" aria-live="polite">Cargando…</p>;

  if (!wallet.address) {
    return (
      <section className="card stack">
        <small className="muted">Entra para ver tu saldo y comprar o vender.</small>
        <button type="button" className="button" onClick={() => wallet.login()}>
          Entrar
          <SignIn weight="bold" aria-hidden="true" />
        </button>
      </section>
    );
  }

  async function topUp() {
    setLoading(true);
    setError(null);
    try {
      setBalance(await addTestFunds(wallet));
    } catch (err) {
      setError(friendlyMessage(err, 'No pudimos cargar tu saldo.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card stack">
      <div className="balance-head">
        <span className="balance-icon" aria-hidden="true">
          <Wallet weight="bold" />
        </span>
        <div>
          <small className="muted">{wallet.label ? `Hola, ${wallet.label}. Tu saldo` : 'Tu saldo'}</small>
          <p className="balance-amount" aria-live="polite">
            {balance ? formatClp(balance.balanceClp) : '…'}
          </p>
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="button" onClick={topUp} disabled={loading}>
        {loading ? 'Cargando…' : 'Cargar saldo de prueba'}
        <Plus weight="bold" aria-hidden="true" />
      </button>
      <small className="muted">No es plata real.</small>
      <button type="button" className="link-button link-button-icon" onClick={() => wallet.logout()}>
        <SignOut weight="bold" aria-hidden="true" />
        <span>Salir</span>
      </button>
    </section>
  );
}
