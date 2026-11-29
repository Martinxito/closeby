// What the escrow endpoints accept from a browser. The signer is the part that matters:
// it comes from the session, never from the body, so a screen cannot act as someone else.
import { describe, expect, it } from 'vitest';
import { parseAction } from './parse';

const SIGNER = 'S'.repeat(44);

describe('parsing an escrow action', () => {
  it('takes the signer from the session and ignores the one in the body', () => {
    const action = parseAction({ type: 'fund', dealId: '7', signer: 'X'.repeat(44) }, SIGNER);
    expect(action).toEqual({ type: 'fund', dealId: '7', signer: SIGNER });
  });

  it('refuses unlocking a file on its own (decision 0010)', () => {
    // Unlocking only ever happens as part of closing the deal, which is built server-side
    // and does not come through here. A hand-crafted request must not be able to do it.
    expect(parseAction({ type: 'open_delivery', dealId: '7' }, SIGNER)).toBeNull();
  });

  it('still accepts the actions that do stand alone', () => {
    for (const type of ['fund', 'buyer_cancel', 'confirm_handover', 'refund_after_deadline']) {
      expect(parseAction({ type, dealId: '7' }, SIGNER)).not.toBeNull();
    }
  });

  it('refuses anything that is not an action, or a deal ID that is not one', () => {
    expect(parseAction({ type: 'drain_vault', dealId: '7' }, SIGNER)).toBeNull();
    expect(parseAction({ type: 'fund', dealId: 'abc' }, SIGNER)).toBeNull();
    expect(parseAction({ type: 'fund', dealId: '18446744073709551616' }, SIGNER)).toBeNull(); // 2^64
    expect(parseAction(null, SIGNER)).toBeNull();
  });
});
