// Creates a digital sale that is paid for but not delivered yet, so the seller's
// delivery screen (app/vender/[dealId]/deliver-form.tsx) can be exercised on real data.
//
//   pnpm --filter @closeby/solana fixture:on-demand [path/to/.env]
//
// Reads FEE_PAYER_SECRET_KEY, USDC_MINT, SOLANA_RPC_URL, SUPABASE_URL and
// SUPABASE_SECRET_KEY from apps/web/.env.local. Never prints a secret.
//
// It creates a throwaway seller and buyer with no SOL, gives the buyer test USDC, and
// runs create_order → fund. Then it writes the deal row with no asset, which needs
// migration 0008. Costs about 0.01 Devnet SOL.
//
// One honest caveat: the program still demands a content hash at create_order, so the
// on-chain order carries a placeholder while the deal row carries none. The screen keys
// off the row, so this reproduces the state faithfully for the web. Once the program
// takes `attach_content` (docs/on-demand-proposal.md) the on-chain hash starts at zero
// and the placeholder here goes away.

import { utils } from '@anchor-lang/core';
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction } from '@solana/spl-token';
import { Connection, Keypair, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from '@solana/web3.js';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEscrowClient, userTokenAddress } from '../client';

const PRICE_CLP = 25_000;
const CLP_PER_USDC = 950; // apps/web/lib/format.ts
const PRICE_UNITS = Math.round((PRICE_CLP / CLP_PER_USDC) * 1_000_000);

const envPath = process.argv[2] ?? resolve(__dirname, '../../apps/web/.env.local');
const env = readEnv(envPath);
const rpc = env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com';
if (!rpc.includes('devnet')) fail(`Refusing to run against a non-Devnet RPC: ${rpc}`);
if (!env.FEE_PAYER_SECRET_KEY || !env.USDC_MINT) fail(`Missing FEE_PAYER_SECRET_KEY or USDC_MINT in ${envPath}`);
if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) fail(`Missing SUPABASE_URL or SUPABASE_SECRET_KEY in ${envPath}`);

const connection = new Connection(rpc, 'confirmed');
const feePayer = Keypair.fromSecretKey(utils.bytes.bs58.decode(env.FEE_PAYER_SECRET_KEY));
const escrow = createEscrowClient({ connection, usdcMint: env.USDC_MINT, feePayer: feePayer.publicKey });

const seller = Keypair.generate();
const buyer = Keypair.generate();
const dealId = BigInt(`0x${randomBytes(8).toString('hex')}`).toString(10);
const ref = { seller: seller.publicKey, dealId, buyer: buyer.publicKey };
const placeholderHash = createHash('sha256').update(`closeby on-demand fixture ${dealId}`).digest('hex');

async function main(): Promise<void> {
  console.log(`Program:   ${escrow.program.programId.toBase58()}`);
  console.log(`Deal ID:   ${dealId}`);
  console.log(`Seller:    ${seller.publicKey.toBase58()} (throwaway)\n`);

  const buyerToken = userTokenAddress(buyer.publicKey, escrow.mint);
  await step('Test USDC for the buyer', [
    createAssociatedTokenAccountIdempotentInstruction(feePayer.publicKey, buyerToken, buyer.publicKey, escrow.mint),
    createMintToInstruction(escrow.mint, buyerToken, feePayer.publicKey, PRICE_UNITS),
  ], []);

  await step('create_order', await escrow.build.createOrder({ ...ref, amount: PRICE_UNITS, contentHash: placeholderHash }), [seller]);
  await step('fund', await escrow.build.fund(ref), [buyer]);

  const order = await escrow.fetchOrder(seller.publicKey, dealId);
  if (order?.status !== 'Funded') fail(`Expected a Funded order, got ${order?.status}`);

  // No content_hash and no file_path: the asset does not exist yet. Needs migration 0008.
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/deals`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      deal_id: dealId,
      seller: seller.publicKey.toBase58(),
      kind: 'digital',
      title: 'Beat trap a pedido, 140 BPM',
      description: 'Encargo de prueba: el comprador ya pagó y el beat todavía no existe.',
      price_clp: PRICE_CLP,
      content_hash: null,
      file_path: null,
    }),
  });
  if (!response.ok) fail(`Could not write the deal row (${response.status}): ${await response.text()}`);

  console.log(`\nOK. Paid for and waiting for its asset:`);
  console.log(`  seller  /vender/${dealId}`);
  console.log(`  buyer   /deals/${dealId}`);
  console.log(`\nThe seller is a throwaway key, so the delivery form renders but only its`);
  console.log(`owner could submit it. To drive it end to end, publish from the app instead.`);
}

// --- helpers ---------------------------------------------------------------

async function step(label: string, instructions: TransactionInstruction[], signers: Keypair[]): Promise<void> {
  const tx = new Transaction().add(...instructions);
  tx.feePayer = feePayer.publicKey;
  const signature = await sendAndConfirmTransaction(connection, tx, [feePayer, ...signers], { commitment: 'confirmed' });
  const status = (await escrow.fetchOrder(seller.publicKey, dealId))?.status ?? '-';
  console.log(`${label.padEnd(24)} ${status.padEnd(10)} https://explorer.solana.com/tx/${signature}?cluster=devnet`);
}

function readEnv(path: string): Record<string, string> {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    fail(`Could not read ${path}. Copy apps/web/.env.example and fill it in.`);
  }
  const env: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
