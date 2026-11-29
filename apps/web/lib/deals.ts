import type { FileCheck } from './file-check';
import { getSupabase } from './supabase';

/** A row of public.deals (off-chain metadata). Escrow state lives on Solana. Server-only. */
export type Deal = {
  deal_id: string;
  seller: string;
  kind: 'digital' | 'physical';
  title: string;
  description: string;
  price_clp: number;
  // Digital deals
  content_hash: string | null;
  file_path: string | null; // private: never send to the browser
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;
  preview_url: string | null;
  /** AI note about the file for the buyer (lib/file-check.ts). Null until checked, or if it could not be. */
  file_check: FileCheck | null;
  // In-person deals
  photos: string[];
  communes: string[];
  time_slots: TimeSlot[];
  venue: string | null;
  created_at: string;
};

/** In-person: when the seller can meet, as they wrote it (e.g. "Sáb y dom, 10:00–18:00"). */
export type TimeSlot = { label: string };

/** What may be sent to the browser: everything except the private file path and the
 * exact meeting place (only buyer and seller can read it, via /api/deals/[dealId]/meeting). */
export type PublicDeal = Omit<Deal, 'file_path' | 'venue'>;

export function toPublicDeal(deal: Deal): PublicDeal {
  const { file_path: _file, venue: _venue, ...rest } = deal;
  return rest;
}

/** deal_id is the program's u64 order_id stored as a digit string. */
export function isDealId(value: string): boolean {
  return /^[0-9]{1,20}$/.test(value);
}

/** Returns the deal, or null when it does not exist. Throws on connection errors. */
export async function getDeal(dealId: string): Promise<Deal | null> {
  const { data, error } = await getSupabase()
    .from('deals')
    .select('*')
    .eq('deal_id', dealId)
    .maybeSingle<Deal>();

  if (error) throw new Error(`Could not load deal ${dealId}: ${error.message}`);
  return data;
}

/**
 * Everything this seller has published, newest first. Feeds "Lo que tienes en venta"
 * (app/cuenta). The cap is a safety net, not a feature: a demo account has a handful.
 */
export async function listDealsBySeller(seller: string): Promise<Deal[]> {
  const { data, error } = await getSupabase()
    .from('deals')
    .select('*')
    .eq('seller', seller)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) throw new Error(`Could not list the deals of ${seller}: ${error.message}`);
  return (data ?? []) as Deal[];
}

export type NewDigitalDeal = {
  deal_id: string;
  seller: string;
  title: string;
  description: string;
  price_clp: number;
  content_hash: string;
  file_path: string;
  file_name: string;
  file_size: number;
  file_type: string;
  preview_url: string | null;
};

export type NewPhysicalDeal = {
  deal_id: string;
  seller: string;
  title: string;
  description: string;
  price_clp: number;
  communes: string[];
  time_slots: TimeSlot[];
  photos: string[];
  preview_url: string | null;
};

export async function insertPhysicalDeal(deal: NewPhysicalDeal): Promise<void> {
  const { error } = await getSupabase()
    .from('deals')
    .insert({ ...deal, kind: 'physical' });
  if (error) throw new Error(`Could not save deal ${deal.deal_id}: ${error.message}`);
}

/** Saves the meeting place. Callers must check its hash against the on-chain order first. */
export async function saveVenue(dealId: string, venue: string): Promise<void> {
  const { error } = await getSupabase().from('deals').update({ venue }).eq('deal_id', dealId).eq('kind', 'physical');
  if (error) throw new Error(`Could not save the venue of ${dealId}: ${error.message}`);
}

/** The finished asset of an on-demand deal (docs/on-demand-proposal.md, step 3). */
export type DeliveredAsset = {
  content_hash: string;
  file_path: string;
  file_name: string;
  file_size: number;
  file_type: string;
};

/**
 * Fills in the asset of an on-demand deal. `is('content_hash', null)` means it only ever
 * fills an empty row: a delivered asset is never replaced, so the hash the buyer saw
 * cannot change under them. Returns false when there was nothing to fill.
 */
export async function attachDealContent(dealId: string, asset: DeliveredAsset): Promise<boolean> {
  const { data, error } = await getSupabase()
    .from('deals')
    .update(asset)
    .eq('deal_id', dealId)
    .eq('kind', 'digital')
    .is('content_hash', null)
    .select('deal_id');

  if (error) throw new Error(`Could not attach the asset of ${dealId}: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** Saves the AI note about a digital deal's file (needs migration 0005). */
export async function saveFileCheck(dealId: string, check: FileCheck): Promise<void> {
  const { error } = await getSupabase().from('deals').update({ file_check: check }).eq('deal_id', dealId).eq('kind', 'digital');
  if (error) throw new Error(`Could not save the file check of ${dealId}: ${error.message}`);
}

export async function insertDigitalDeal(deal: NewDigitalDeal): Promise<void> {
  const { error } = await getSupabase()
    .from('deals')
    .insert({ ...deal, kind: 'digital' });
  if (error) throw new Error(`Could not save deal ${deal.deal_id}: ${error.message}`);
}
