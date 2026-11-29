// Public wallet API for screens. Login is Privy: email or Google, with a Solana embedded
// wallet created on first login (./privy-provider.tsx, decision 0003).
//
// There is one login, not two. The test wallet that used to stand in for Privy is gone
// (docs/decisions/0011-privy-is-the-only-login.md): a second way in meant a pair of
// environment variables that had to agree, and when they stopped agreeing the app asked
// for a name and then did nothing at all.
export { PrivyWalletProvider as WalletProvider } from './privy-provider';
export { useWallet } from './context';
export type { Wallet } from './types';
