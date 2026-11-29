'use client';

// The one place a failed login or logout is shown.
//
// Logging in is a whole-app action: it is offered from seven different buttons and it opens
// a modal that belongs to no screen in particular. So its failures are reported here, once,
// instead of in each screen that happens to have a way in. Any button added later is
// covered without anyone remembering to cover it, which is the point: the bug this fixes
// was not a missing `catch`, it was that forgetting one was possible
// (docs/decisions/0011-privy-is-the-only-login.md).

import { X } from '@phosphor-icons/react';
import { useWallet } from '@/lib/wallet';
import './wallet-alert.css';

export function WalletAlert() {
  const wallet = useWallet();
  if (!wallet.error) return null;

  return (
    <div className="wallet-alert error" role="alert">
      <span>{wallet.error}</span>
      <button type="button" className="wallet-alert-close" onClick={wallet.dismissError} aria-label="Cerrar aviso">
        <X weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}
