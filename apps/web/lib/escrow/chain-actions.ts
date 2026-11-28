// Chain mode: turns an escrow action into the program instructions for one transaction.
// Server-only. The signer always comes from the session (lib/auth/server.ts); every other
// party (seller, buyer) comes from our deal row or from the on-chain order, never from
// the request body. The program enforces the rules; this only builds the accounts.
import 'server-only';

import type { TransactionInstruction } from '@solana/web3.js';
import { getDeal } from '../deals';
import { getEscrow } from './chain';
import { EscrowError, type EscrowAction } from './types';

export async function instructionsFor(action: EscrowAction): Promise<TransactionInstruction[]> {
  const build = getEscrow().build;
  const { dealId, signer } = action;

  if (action.type === 'create_order') {
    if (action.kind === 'digital' && !action.contentHash) {
      throw new EscrowError('InvalidContentHash', 'A digital order needs the SHA-256 of its file.');
    }
    // The deal row does not exist yet: the seller is whoever signs.
    return build.createOrder({ seller: signer, dealId, amount: action.amount, kind: action.kind, contentHash: action.contentHash });
  }

  const deal = await getDeal(dealId);
  if (!deal) throw new EscrowError('OrderNotFound', 'No order for this deal.');
  const ref = { seller: deal.seller, dealId };

  switch (action.type) {
    case 'fund':
      return build.fund({ ...ref, buyer: signer });
    case 'open_delivery':
      return build.openDelivery({ ...ref, buyer: signer });
    case 'buyer_cancel':
      return build.buyerCancel({ ...ref, buyer: signer });
    case 'confirm_handover':
      // Both sides sign this one, so neither of them is "the signer". The buyer comes from
      // the order on-chain, the way a refund's destination does (decision 0009).
      return build.confirmHandover({ ...ref, buyer: await onChainBuyer(deal.seller, dealId) });
    case 'refund_after_deadline':
      return build.refundAfterDeadline({ ...ref, buyer: await onChainBuyer(deal.seller, dealId), caller: signer });

    // In-person
    case 'fund_and_schedule':
      return build.fundAndSchedule({ ...ref, buyer: signer, meetingTime: action.meetingTime, placeHash: action.placeHash });
    case 'accept_meeting':
      return build.acceptMeeting(ref);
    case 'decline_meeting':
      return build.declineMeeting({ ...ref, buyer: await onChainBuyer(deal.seller, dealId) });
    case 'refund_unaccepted':
      return build.refundUnaccepted({ ...ref, buyer: await onChainBuyer(deal.seller, dealId), caller: signer });
    case 'reject_at_meeting':
      return build.rejectAtMeeting({ ...ref, buyer: signer });
    case 'seller_cancel':
      return build.sellerCancel({ ...ref, buyer: await onChainBuyer(deal.seller, dealId) });
  }
}

/** Refunds go to the order's buyer as recorded on-chain, never to whoever calls. */
async function onChainBuyer(seller: string, dealId: string): Promise<string> {
  const order = await getEscrow().fetchOrder(seller, dealId);
  if (!order?.buyer) throw new EscrowError('InvalidStatus', 'Nobody has paid for this order.');
  return order.buyer;
}
