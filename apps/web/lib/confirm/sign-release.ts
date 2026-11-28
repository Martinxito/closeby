// Browser side of the two-signature close (docs/decisions/0009-release-takes-both-signatures.md).
//
// Chain mode only. Both phones run this the moment the hold completes: each asks for the
// same transaction, signs it with its own embedded wallet, and hands it back. Whichever one
// arrives second is the one that sends it, so one of the two gets the signature straight
// away and the other finds it by asking.

import { EscrowError, type EscrowErrorCode } from '../escrow/types';
import type { Wallet } from '../wallet/types';

type ReleaseState = { signature: string | null; mine: boolean; theirs: boolean };
type ReleaseDraft = ReleaseState & { transaction: string; ticket: string };

/** How long the side that signed first waits for the other before giving up on watching. */
const WAIT_MS = 30_000;
const POLL_MS = 1500;

/**
 * Signs the release and returns the on-chain signature, or null if the other side still
 * has not signed by the time we stop watching. Null is not a failure: their signature
 * finishes it whenever it arrives.
 */
export async function signRelease(dealId: string, wallet: Wallet): Promise<string | null> {
  const token = await wallet.getAccessToken();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` };
  const url = `/api/deals/${dealId}/release`;

  const draft = await send<ReleaseDraft>(url, { headers });
  if (draft.signature) return draft.signature; // the other side already closed it

  const signed = await wallet.signTransaction(draft.transaction);
  const state = await send<ReleaseState>(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ transaction: signed }),
  });
  if (state.signature) return state.signature;

  // We were first. Watch for the other signature, without asking for the transaction
  // again: that would rebuild it and throw ours away.
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const now = await send<ReleaseState>(`${url}?state`, { headers }).catch(() => null);
    if (now?.signature) return now.signature;
  }
  return null;
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = (await response.json().catch(() => ({ error: { code: 'Internal', message: 'Bad response' } }))) as
    | T
    | { error: { code: string; message: string } };
  if (body && typeof body === 'object' && 'error' in body) {
    throw new EscrowError(body.error.code as EscrowErrorCode, body.error.message);
  }
  return body as T;
}
