'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchBalance } from '@/lib/balance';
import { formatClp } from '@/lib/format';
import { useWallet } from '@/lib/wallet';

/**
 * The account slot in the header: the one place to enter an account and the one way
 * back to it. Screens keep their own "Entra para…" buttons, because logging in at the
 * moment you need it beats logging in up front.
 */
export function AccountNav() {
  const wallet = useWallet();
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!wallet.address) {
      setBalance(null);
      return;
    }
    let cancelled = false;
    // A failed read must not break the header: the link still works without an amount.
    void fetchBalance(wallet)
      .then((current) => {
        if (!cancelled) setBalance(current.balanceClp);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [wallet]);

  // Privy takes a few seconds to start. Hold the slot's width so the header does not jump.
  if (!wallet.ready) return <span className="account-slot" aria-hidden="true" />;

  if (!wallet.address) {
    return (
      <button type="button" className="nav-link nav-test account-slot" onClick={() => wallet.login()}>
        Entrar
      </button>
    );
  }

  return (
    <Link
      href="/cuenta"
      className="nav-link nav-test account-slot"
      aria-label={wallet.label ? `Tu cuenta, ${wallet.label}` : 'Tu cuenta'}
    >
      {balance === null ? (
        'Mi cuenta'
      ) : (
        // A bare amount in the nav reads as a price. Say whose money it is.
        <>
          <span className="account-slot-label">Saldo</span>
          {formatClp(balance)}
        </>
      )}
    </Link>
  );
}
