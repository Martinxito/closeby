// Session tokens for the demo login: "<address>.<hmac>", signed with a server secret.
//
// They make the demo behave like the real thing: our server learns who the user is from a
// token it signed and can verify, never from an address the browser claims. So downloads,
// escrow actions and the seller's own list run the same checks in demo and in Privy mode
// (docs/decisions/0012-demo-login.md).
//
// Only minted and accepted while DEMO_LOGIN is on (./server.ts).
import 'server-only';

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

function secret(): Buffer {
  // A dedicated secret if set; otherwise derived from the Supabase secret key, which is
  // already server-only and always present. Changing either one logs every demo user out.
  // Unlike the login this replaces, a missing secret is now reported on screen rather than
  // swallowed: the Server Action throws and the provider shows why.
  const base = process.env.DEMO_AUTH_SECRET ?? process.env.SUPABASE_SECRET_KEY;
  if (!base) throw new Error('Missing DEMO_AUTH_SECRET or SUPABASE_SECRET_KEY.');
  return createHash('sha256').update(`closeby-demo-auth:${base}`).digest();
}

function mac(address: string): string {
  return createHmac('sha256', secret()).update(address).digest('base64url');
}

export function signDemoToken(address: string): string {
  return `${address}.${mac(address)}`;
}

/** The address inside a valid token, or null. */
export function verifyDemoToken(token: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const address = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(mac(address));
  // Constant-time comparison, so the check does not leak how much of the MAC matched.
  return given.length === expected.length && timingSafeEqual(given, expected) ? address : null;
}
