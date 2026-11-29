// Who is calling? Server-only. Every route that depends on the user (downloads, the
// seller's own sales, closing a deal) must get the address from here, never from the
// request body: addresses are public on-chain, so anyone could claim one.
//
// Tokens are Privy access tokens, verified with Privy's server SDK; the address is the
// user's Solana embedded wallet as Privy reports it (./privy.ts). There is no second
// kind of token any more (docs/decisions/0011-privy-is-the-only-login.md).
import 'server-only';

import { verifyDemoToken } from './demo-token';
import { authenticatePrivy } from './privy';

/**
 * Whether this server offers the guest login used for demos (docs/decisions/0012-demo-login.md).
 *
 * One variable, read only here, with no `NEXT_PUBLIC_` twin: the browser asks the server
 * through a Server Action instead of carrying its own copy. A pair of variables that had
 * to agree, and silently stopped agreeing, is what broke the previous login (decision 0011).
 */
export function demoLoginEnabled(): boolean {
  return process.env.DEMO_LOGIN === '1';
}

/** Address of the authenticated user, or null if the request has no valid token. */
export async function authenticate(request: Request): Promise<string | null> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  return authenticateToken(token);
}

/** Same as `authenticate`, for Server Actions, which receive the token as an argument. */
export async function authenticateToken(token: string | null | undefined): Promise<string | null> {
  if (!token) return null;
  // A server running demos issues demo tokens and accepts nothing else, so a real Privy
  // token can never be mistaken for a guest or the other way round.
  if (demoLoginEnabled()) return verifyDemoToken(token);
  return authenticatePrivy(token);
}
