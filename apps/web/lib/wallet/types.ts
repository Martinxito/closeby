// The only wallet API screens may use (docs/decisions/0003-invisible-wallet.md).
// Screens import `useWallet` from '@/lib/wallet' and never the provider SDK directly,
// so swapping the mock for Privy (block 1, Diego) touches only this folder.

export type Wallet = {
  /** True once the provider has restored any existing session. Render nothing wallet-related before. */
  ready: boolean;
  /** Base58 Solana address of the logged-in user, or null when logged out. */
  address: string | null;
  /** Something to greet the user with (email or name). Never show the address on screen. */
  label: string | null;
  /**
   * Opens the provider's login (Google or email). Resolves when logged in.
   *
   * It never rejects. Screens call it from `onClick`, which throws the promise away, so a
   * rejection would have nobody listening and the button would look like it did nothing.
   * That is exactly how the old test login failed, in silence
   * ([decision 0011](../../../docs/decisions/0011-privy-is-the-only-login.md)). What goes
   * wrong lands in `error` instead, where something can show it.
   */
  login: () => Promise<void>;
  /** Same contract as `login`: never rejects, failures land in `error`. */
  logout: () => Promise<void>;
  /** Why the last login or logout failed, in Spanish, or null. Shown by <WalletAlert>. */
  error: string | null;
  /** Clears `error`. A new login attempt clears it too. */
  dismissError: () => void;
  /**
   * Signs a serialized Solana transaction (base64) in the background, with no pop-up,
   * and returns it signed (base64). Our server adds the fee payer signature.
   * Used only in chain mode; the mock escrow does not need it.
   */
  signTransaction: (transactionBase64: string) => Promise<string>;
  /**
   * Proof of who the user is, for our own server (sent as `Authorization: Bearer <token>`).
   * An address alone proves nothing: addresses are public on-chain. Privy: its access
   * token, verified in lib/auth/server.ts. Mock: a token signed by our server at login.
   * Null when logged out.
   */
  getAccessToken: () => Promise<string | null>;
};
