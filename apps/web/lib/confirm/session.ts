// Server side of the two-handed confirmation: who is allowed to hold, and where the two
// phones' reports meet. The rule itself lives in ./hold.ts; this file only stores it.
import 'server-only';

import { getDeal } from '../deals';
import { escrowMode, getOrder } from '../escrow/server';
import { EscrowError } from '../escrow/types';
import { getSupabase } from '../supabase';
import { isConfirmable, roleFor } from './deal';
import { emptyState, tick, viewFor, type HoldEvent, type HoldState, type HoldStatus, type HoldView, type Role } from './hold';

export type PartyResult = { ok: true; role: Role } | { ok: false; status: number; code: string; message: string };

/**
 * No deal closes without both people (decision 0006). This is where that is enforced: the
 * program cannot see the other side's hold, so our routes refuse to build or run the release
 * until the handshake happened. In chain mode that bites, because we are the fee payer and
 * the buyer's embedded wallet has no SOL of its own to send a transaction without us.
 */
export async function requireHandshake(dealId: string): Promise<void> {
  const session = await readSession(dealId);
  if (session?.state.status !== 'confirmed') {
    throw new EscrowError('HandshakeMissing', 'El trato se cierra cuando los dos mantienen presionado el botón a la vez.');
  }
}

/**
 * Checking the order on every heartbeat would mean several database round trips six times a
 * second, per phone. Which side of the deal someone is on never changes once the order
 * exists, so we keep the answer for a few seconds. A stale entry cannot grant anything on
 * its own: the money still moves through the escrow, which checks the real state.
 */
const PARTY_TTL_MS = 3000;
const parties = new Map<string, { result: PartyResult; until: number }>();

export async function resolveParty(dealId: string, viewer: string): Promise<PartyResult> {
  const key = `${dealId}:${viewer}`;
  const cached = parties.get(key);
  const now = Date.now();
  if (cached && cached.until > now) return cached.result;

  const result = await lookUpParty(dealId, viewer);
  parties.set(key, { result, until: now + PARTY_TTL_MS });
  // The map would otherwise grow for as long as the process lives.
  if (parties.size > 500) for (const [k, v] of parties) if (v.until <= now) parties.delete(k);
  return result;
}

async function lookUpParty(dealId: string, viewer: string): Promise<PartyResult> {
  // In chain mode the order's address is derived from the seller, so we need the deal row.
  const seller = escrowMode() === 'chain' ? (await getDeal(dealId))?.seller ?? null : null;
  const order = await getOrder(dealId, seller);
  if (!isConfirmable(order)) {
    return { ok: false, status: 409, code: 'InvalidStatus', message: 'Este trato todavía no se puede cerrar así.' };
  }
  const role = roleFor(order, viewer);
  if (!role) return { ok: false, status: 403, code: 'Forbidden', message: 'Solo el comprador y el vendedor cierran el trato.' };
  return { ok: true, role };
}

/** Records one report and returns what that side should now see. */
export async function applyHold(dealId: string, event: HoldEvent): Promise<HoldView> {
  // Two phones write this row at the same time, so each attempt is read → decide → write
  // only if nobody else wrote in between. Whoever loses reads the newer state and tries
  // again, which is also what makes 'confirmed' happen exactly once.
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readSession(dealId);
    const now = Date.now();
    const next = tick(current?.state ?? emptyState(), event, now);
    if (await writeSession(dealId, next, current?.version ?? null)) return viewFor(next, event.role, now);
  }

  // Losing three times in a row should not happen with two writers. Rather than guess, say
  // what the database holds; the next report is 150 ms away and will record this press.
  const current = await readSession(dealId);
  return viewFor(current?.state ?? emptyState(), event.role, Date.now());
}

type Session = { state: HoldState; version: number };

type SessionRow = {
  buyer_pressed_at: string | null;
  buyer_seen_at: string | null;
  seller_pressed_at: string | null;
  seller_seen_at: string | null;
  status: HoldStatus;
  confirmed_at: string | null;
  version: number;
};

async function readSession(dealId: string): Promise<Session | null> {
  const { data, error } = await getSupabase()
    .from('confirm_sessions')
    .select('buyer_pressed_at, buyer_seen_at, seller_pressed_at, seller_seen_at, status, confirmed_at, version')
    .eq('deal_id', dealId)
    .maybeSingle<SessionRow>();
  if (error) throw new Error(`Could not load the confirmation for ${dealId}: ${error.message}`);
  if (!data) return null;
  return {
    version: Number(data.version),
    state: {
      buyer: { pressedAt: ms(data.buyer_pressed_at), seenAt: ms(data.buyer_seen_at) },
      seller: { pressedAt: ms(data.seller_pressed_at), seenAt: ms(data.seller_seen_at) },
      status: data.status,
      confirmedAt: ms(data.confirmed_at),
    },
  };
}

/** False means someone else wrote first: read again and redo the work on top of theirs. */
async function writeSession(dealId: string, state: HoldState, version: number | null): Promise<boolean> {
  const db = getSupabase().from('confirm_sessions');
  const row = {
    buyer_pressed_at: iso(state.buyer.pressedAt),
    buyer_seen_at: iso(state.buyer.seenAt),
    seller_pressed_at: iso(state.seller.pressedAt),
    seller_seen_at: iso(state.seller.seenAt),
    status: state.status,
    confirmed_at: iso(state.confirmedAt),
    updated_at: new Date().toISOString(),
  };

  if (version === null) {
    const { error } = await db.insert({ deal_id: dealId, ...row, version: 1 });
    if (!error) return true;
    if (error.code === '23505') return false; // the other phone created the row first
    throw new Error(`Could not start the confirmation for ${dealId}: ${error.message}`);
  }

  const { data, error } = await db
    .update({ ...row, version: version + 1 })
    .eq('deal_id', dealId)
    .eq('version', version)
    .select('deal_id');
  if (error) throw new Error(`Could not save the confirmation for ${dealId}: ${error.message}`);
  return Boolean(data?.length);
}

const ms = (value: string | null): number | null => (value === null ? null : Date.parse(value));
const iso = (value: number | null): string | null => (value === null ? null : new Date(value).toISOString());
