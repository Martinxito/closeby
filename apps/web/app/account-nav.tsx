'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchBalance } from '@/lib/balance';
import { formatClp } from '@/lib/format';
import { useWallet } from '@/lib/wallet';

type Labels = { login: string; mine: string; yours: string; balance: string };
const ES: Labels = { login: 'Entrar', mine: 'Mi cuenta', yours: 'Tu cuenta', balance: 'Saldo' };

/**
 * The account slot in the header: the one place to enter an account and the one way
 * back to it. Screens keep their own "Entra para…" buttons, because logging in at the
 * moment you need it beats logging in up front.
 */
export function AccountNav({ labels = ES }: { labels?: Labels }) {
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
        {labels.login}
      </button>
    );
  }

  return (
    <Link
      href="/cuenta"
      className="nav-link nav-test account-slot"
      aria-label={wallet.label ? `${labels.yours}, ${wallet.label}` : labels.yours}
    >
      {balance === null ? (
        labels.mine
      ) : (
        // A bare amount in the nav reads as a price. Say whose money it is.
        <>
          <span className="account-slot-label">{labels.balance}</span>
          {formatClp(balance)}
        </>
      )}
    </Link>
  );
}
