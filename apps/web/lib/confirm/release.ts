// Collecting the two signatures that pay the seller
// (docs/decisions/0009-release-takes-both-signatures.md).
//
// `confirm_handover` takes the buyer's signature and the seller's, on one transaction, and
// the two people are holding two different phones. So the server builds that transaction
// once, both sides sign that exact one, and the server sends it with the fee payer's
// signature added once both are in.
//
// Nothing stored here is a secret. A signature is only good for the one message it signs,
// and every signature is checked against the message our own server built before it is kept
// (lib/solana/ticket.ts), so a tampered transaction never gets past this file.
import 'server-only';

import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { closeInstructions } from '../escrow/close';
import { escrowMode, getOrder } from '../escrow/server';
import { EscrowError, type Order } from '../escrow/types';
import { getDeal } from '../deals';
import { prepareSponsored, submitCosigned } from '../solana/relay';
import { getFeePayer } from '../solana/config';
import { signatureOf, verifyUserSignedTransaction } from '../solana/ticket';
import { getSupabase } from '../supabase';
import { isConfirmable, roleFor } from './deal';
import type { Role } from './hold';

/**
 * A blockhash lasts about a minute and a half. Both phones sign within a second or two of
 * the hold ending, so this only matters when one of them stalls: past this we build a fresh
 * transaction and ask for both signatures again, rather than send one that would bounce.
 */
const DRAFT_TTL_MS = 45_000;

export type ReleaseDraft = { transaction: string; ticket: string };

/** What a side is waiting for, after handing in its signature. */
export type ReleaseState = { signature: string | null; mine: boolean; theirs: boolean };

type ReleaseRow = {
  release_tx: string | null;
  release_ticket: string | null;
  release_built_at: string | null;
  buyer_signature: string | null;
  seller_signature: string | null;
  release_signature: string | null;
  status: string;
  version: number;
};

const COLUMNS = 'release_tx, release_ticket, release_built_at, buyer_signature, seller_signature, release_signature, status, version';

/**
 * The transaction both sides must sign. Built once and kept, so the two signatures land on
 * the same message: two different transactions would be two signatures of nothing.
 */
export async function releaseDraft(dealId: string): Promise<ReleaseDraft> {
  if (escrowMode() !== 'chain') throw new Error('Signatures are only collected in chain mode.');

  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await read(dealId);
    requireHeld(row);
    if (row.release_signature) throw new EscrowError('InvalidStatus', 'Este trato ya se cerró.');

    if (row.release_tx && row.release_ticket && fresh(row.release_built_at)) {
      return { transaction: row.release_tx, ticket: row.release_ticket };
    }

    // For a digital deal this is `open_delivery` *and* `confirm_handover` in one
    // transaction: the file is unlocked and the seller paid together, or neither (0010).
    const order = await confirmableOrder(dealId);
    const draft = await prepareSponsored(await closeInstructions(dealId, order), new PublicKey(order.buyer!));

    // Whoever loses this race reads the winner's draft on the next turn of the loop, so the
    // two of them always end up signing the same bytes. Signatures start empty again: any
    // that existed were for the message we just replaced.
    const saved = await write(
      dealId,
      {
        release_tx: draft.transaction,
        release_ticket: draft.ticket,
        release_built_at: new Date().toISOString(),
        buyer_signature: null,
        seller_signature: null,
      },
      row.version,
    );
    if (saved) return draft;
  }
  throw new EscrowError('InvalidStatus', 'No pudimos preparar el cierre. Intenten de nuevo.');
}

/**
 * Keeps one side's signature, and sends the transaction once both are in. Returns the
 * on-chain signature when it went out, or null while the other side is still signing.
 */
export async function addReleaseSignature(dealId: string, viewer: string, signedBase64: string): Promise<ReleaseState> {
  if (escrowMode() !== 'chain') throw new Error('Signatures are only collected in chain mode.');

  const order = await confirmableOrder(dealId);
  const role = roleFor(order, viewer);
  if (!role) throw new EscrowError('NotBuyer', 'Solo el comprador y el vendedor cierran el trato.');

  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await read(dealId);
    requireHeld(row);
    if (row.release_signature) return { signature: row.release_signature, mine: true, theirs: true };
    if (!row.release_tx || !row.release_ticket) throw new EscrowError('InvalidStatus', 'Pide el cierre antes de firmarlo.');

    const signature = extract(signedBase64, row.release_ticket, viewer);
    const mine: Partial<ReleaseRow> = role === 'buyer' ? { buyer_signature: signature } : { seller_signature: signature };
    const buyer = role === 'buyer' ? signature : row.buyer_signature;
    const seller = role === 'seller' ? signature : row.seller_signature;

    if (!(await write(dealId, mine, row.version))) continue; // the other side wrote first
    if (!buyer || !seller) return { signature: null, mine: true, theirs: Boolean(buyer && seller) };

    // Both are in. Only one request gets here with both halves, and the compare-and-set on
    // the signature below is what keeps it from being sent twice even if two do.
    const sent = await submitCosigned(row.release_tx, [
      { signer: new PublicKey(order.buyer!), signature: decode(buyer) },
      { signer: new PublicKey(order.seller), signature: decode(seller) },
    ]);
    await claim(dealId, sent);
    return { signature: sent, mine: true, theirs: true };
  }
  throw new EscrowError('InvalidStatus', 'No pudimos guardar tu firma. Intenten de nuevo.');
}

/** Where the close stands for this person, without signing anything. */
/**
 * The release's on-chain signature once it was sent, or null. The side that arrives after
 * the other already closed the deal must hear "done", not "this deal cannot be closed".
 */
export async function closedSignature(dealId: string): Promise<string | null> {
  const { data, error } = await getSupabase().from('confirm_sessions').select('release_signature').eq('deal_id', dealId).maybeSingle<{ release_signature: string | null }>();
  if (error) throw new Error(`Could not load the confirmation for ${dealId}: ${error.message}`);
  return data?.release_signature ?? null;
}

export async function releaseState(dealId: string, viewer: string): Promise<ReleaseState> {
  const order = await confirmableOrder(dealId);
  const role = roleFor(order, viewer);
  const row = await read(dealId);
  const buyer = Boolean(row.buyer_signature);
  const seller = Boolean(row.seller_signature);
  return {
    signature: row.release_signature,
    mine: role === 'seller' ? seller : buyer,
    theirs: role === 'seller' ? buyer : seller,
  };
}

/** The signature itself, once it is proven to be over the message we built. */
function extract(signedBase64: string, ticket: string, viewer: string): string {
  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(Buffer.from(signedBase64, 'base64'));
  } catch {
    throw new EscrowError('InvalidStatus', 'La firma no corresponde a este cierre.');
  }

  const signer = new PublicKey(viewer);
  const check = verifyUserSignedTransaction(tx, ticket, getFeePayer().publicKey, signer);
  if (!check.ok) throw new EscrowError('InvalidStatus', 'La firma no corresponde a este cierre.');

  const signature = signatureOf(tx, signer);
  if (!signature) throw new EscrowError('InvalidStatus', 'Falta tu firma.');
  return Buffer.from(signature).toString('base64');
}

const decode = (value: string) => new Uint8Array(Buffer.from(value, 'base64'));

async function confirmableOrder(dealId: string): Promise<Order> {
  const deal = await getDeal(dealId);
  const order = await getOrder(dealId, deal?.seller ?? null);
  if (!isConfirmable(order) || !order?.buyer) throw new EscrowError('InvalidStatus', 'Este trato todavía no se puede cerrar.');
  return order;
}

function requireHeld(row: ReleaseRow): void {
  if (row.status !== 'confirmed') {
    throw new EscrowError('HandshakeMissing', 'El trato se cierra cuando los dos aceptan.');
  }
}

const fresh = (builtAt: string | null) => builtAt !== null && Date.now() - Date.parse(builtAt) < DRAFT_TTL_MS;

async function read(dealId: string): Promise<ReleaseRow> {
  const { data, error } = await getSupabase().from('confirm_sessions').select(COLUMNS).eq('deal_id', dealId).maybeSingle<ReleaseRow>();
  if (error) throw new Error(`Could not load the confirmation for ${dealId}: ${error.message}`);
  if (!data) throw new EscrowError('HandshakeMissing', 'El trato se cierra cuando los dos aceptan.');
  return data;
}

/** False means the other phone wrote first: read again and redo this on top of theirs. */
async function write(dealId: string, patch: Partial<ReleaseRow>, version: number): Promise<boolean> {
  const { data, error } = await getSupabase()
    .from('confirm_sessions')
    .update({ ...patch, version: version + 1, updated_at: new Date().toISOString() })
    .eq('deal_id', dealId)
    .eq('version', version)
    .select('deal_id');
  if (error) throw new Error(`Could not save the confirmation for ${dealId}: ${error.message}`);
  return Boolean(data?.length);
}

/** Records the sent transaction, once. */
async function claim(dealId: string, signature: string): Promise<void> {
  const { error } = await getSupabase()
    .from('confirm_sessions')
    .update({ release_signature: signature, updated_at: new Date().toISOString() })
    .eq('deal_id', dealId)
    .is('release_signature', null);
  if (error) console.error(`Could not record the release of ${dealId}: ${error.message}`);
}

export type { Role };
