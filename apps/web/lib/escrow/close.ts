// Closing a deal is one gesture, so it is one step here too
// (docs/decisions/0010-the-hold-is-the-delivery.md).
//
// A digital deal is unlocked and paid in the same breath: `open_delivery` and
// `confirm_handover` travel together. On chain that is literally one transaction, which
// either lands whole or not at all, so there is no instant where the file is unlocked and
// the seller unpaid. Before this they were two separate presses with the download in
// between, and the buyer could walk off with the file and never close, leaving the money in
// the vault for good.
//
// This file is the only place that knows what "closing" is made of. Both backends read it
// from here, so the mock and the program cannot drift apart on the one gesture that moves
// the money.
import 'server-only';

import type { TransactionInstruction } from '@solana/web3.js';
import { needsUnlock } from '../confirm/deal';
import { instructionsFor } from './chain-actions';
import { runMockAction } from './server';
import { EscrowError, type ActionResult, type Order, type SimpleActionType } from './types';

/** Everything closing this deal takes, in the order it has to happen. Never empty. */
export function closeActions(order: Order): SimpleActionType[] {
  return needsUnlock(order) ? ['open_delivery', 'confirm_handover'] : ['confirm_handover'];
}

/**
 * Chain mode: the instructions for the single transaction both sides sign. The buyer signs
 * both of them, the seller only `confirm_handover`; the program checks each one itself.
 */
export async function closeInstructions(dealId: string, order: Order): Promise<TransactionInstruction[]> {
  const buyer = order.buyer;
  if (!buyer) throw new EscrowError('InvalidStatus', 'Nobody has paid for this order.');

  const instructions: TransactionInstruction[] = [];
  for (const type of closeActions(order)) {
    instructions.push(...(await instructionsFor({ type, dealId, signer: buyer })));
  }
  return instructions;
}

/**
 * Mock mode: the same steps, one after the other. Nothing makes them atomic here, which is
 * fine — the mock has no money in it, and the handshake was already checked by the caller.
 */
export async function runMockClose(dealId: string, signer: string, order: Order): Promise<ActionResult> {
  let result: ActionResult | null = null;
  for (const type of closeActions(order)) result = await runMockAction({ type, dealId, signer });
  // closeActions is never empty, so the loop always ran at least once.
  return result as ActionResult;
}
