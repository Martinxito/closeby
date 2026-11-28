// When a deal is waiting to be closed, and whose button is whose
// (docs/decisions/0008-every-deal-closes-together.md).
//
// Pure and shared on purpose: the two screens use it to decide which button to draw, and the
// server uses it to decide what to accept. If they disagreed, one of them would be lying.

import type { Order } from '../escrow/types';
import type { Role } from './hold';

/**
 * The moment a deal is waiting for both people. In person that is once the meeting is
 * agreed; for a digital sale it is once the buyer has unlocked the file, which is the point
 * where they can finally judge what they bought.
 */
// Plain boolean rather than a type guard on purpose: as a guard, TypeScript narrows the
// *negative* branch to null, and a caller that still wants to ask about the order it has
// gets told the value is `never`.
export function isConfirmable(order: Order | null): boolean {
  if (!order?.buyer) return false;
  return order.kind === 'physical' ? order.status === 'Scheduled' : order.status === 'Delivered';
}

/** Which side of the deal someone is on, or null for anyone else looking at the link. */
export function roleFor(order: Order | null, viewer: string | null): Role | null {
  if (!order || !viewer) return null;
  if (order.buyer && viewer === order.buyer) return 'buyer';
  if (viewer === order.seller) return 'seller';
  return null;
}

/** The button this person should see, or null when the hold is not theirs to press. */
export function holdRoleFor(order: Order | null, viewer: string | null): Role | null {
  return isConfirmable(order) ? roleFor(order, viewer) : null;
}
