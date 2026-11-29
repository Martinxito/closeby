// Browser side of the two-signature close (docs/decisions/0009-release-takes-both-signatures.md).
//
// Chain mode only. Both phones run this once both sides accepted: each asks for the same
// transaction, signs it with its own embedded wallet, and hands it back. Whichever arrives
// second is the one that sends it.
//
// The two phones rarely sign at the same moment. The server rebuilds the transaction when
// it gets old (it carries a recent blockhash), which throws away a signature made on the
// previous one. So the side that signed first does not stop after a while: it keeps
// watching while the page is open, and signs again whenever its signature is missing
// (decision 0014). It stops when the deal is closed, or when the deal moved on.

import { EscrowError, type EscrowErrorCode } from '../escrow/types';
import type { Wallet } from '../wallet/types';

type ReleaseState = { signature: string | null; mine: boolean; theirs: boolean };
type ReleaseDraft = ReleaseState & { transaction: string; ticket: string };

const POLL_MS = 1500;

/**
 * Signs the release and returns the on-chain signature once the deal is closed. Resolves
 * null if `signal` aborts first (the page was left). Throws on a real failure, and on
 * `InvalidStatus` when the deal is no longer waiting for this (closed some other way or
 * refunded): the caller treats that as "look at the page again".
 */
export async function signRelease(dealId: string, wallet: Wallet, signal?: AbortSignal): Promise<string | null> {
  const url = `/api/deals/${dealId}/release`;
  const headers = async () => {
    const token = await wallet.getAccessToken();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` };
  };

  const sign = async (): Promise<string | null> => {
    const draft = await send<ReleaseDraft>(url, { headers: await headers() });
    if (draft.signature) return draft.signature; // the other side already closed it
    const signed = await wallet.signTransaction(draft.transaction);
    const state = await send<ReleaseState>(url, { method: 'POST', headers: await headers(), body: JSON.stringify({ transaction: signed }) });
    return state.signature;
  };

  let done = await sign();
  while (!done) {
    if (signal?.aborted) return null;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    if (signal?.aborted) return null;

    let state: ReleaseState | null;
    try {
      state = await send<ReleaseState>(`${url}?state`, { headers: await headers() });
    } catch (err) {
      if (err instanceof EscrowError) throw err; // the deal moved on: let the page show it
      continue; // a dropped poll: the next one is a moment away
    }
    if (state.signature) done = state.signature;
    // Ours is gone: the other side asked after the transaction got old and it was rebuilt.
    // Sign the new one, so the deal closes the moment their signature lands too.
    else if (!state.mine) done = await sign();
  }
  return done;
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
