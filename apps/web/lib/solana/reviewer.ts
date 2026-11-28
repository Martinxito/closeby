// Signs and sends the AI reviewer's record (../reviewer-record.ts). Server-only.
//
// The reviewer has its own Solana identity, separate from the fee payer, so its records
// are easy to find and cannot be confused with payments. Our fee payer only pays the fee.
// REVIEWER_SECRET_KEY is optional: by default the key is derived from the fee payer's, so
// it stays the same across deploys without one more secret.
import 'server-only';

import { createHash } from 'node:crypto';
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { getConnection, getFeePayer, isSolanaConfigured } from './config';

const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

let reviewer: Keypair | undefined;

export function getReviewer(): Keypair {
  if (!reviewer) {
    const secret = process.env.REVIEWER_SECRET_KEY?.trim();
    reviewer = secret
      ? Keypair.fromSecretKey(bs58.decode(secret))
      : Keypair.fromSeed(createHash('sha256').update('closeby-reviewer:').update(getFeePayer().secretKey).digest());
  }
  return reviewer;
}

/** Signs the memo as the reviewer, pays with the fee payer, waits for confirmation. */
export async function publishReviewerRecord(memo: string): Promise<{ signature: string; reviewer: string } | null> {
  if (!isSolanaConfigured()) return null;
  const feePayer = getFeePayer();
  const signer = getReviewer();
  const connection = getConnection();

  const instruction = new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, 'utf8'),
  });
  const latest = await connection.getLatestBlockhash('confirmed');
  const message = new TransactionMessage({ payerKey: feePayer.publicKey, recentBlockhash: latest.blockhash, instructions: [instruction] }).compileToV0Message();
  const tx = new VersionedTransaction(message);
  tx.sign([feePayer, signer]);

  const signature = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
  const result = await connection.confirmTransaction({ signature, ...latest }, 'confirmed');
  if (result.value.err) throw new Error(`Reviewer record failed: ${JSON.stringify(result.value.err)}`);
  return { signature, reviewer: signer.publicKey.toBase58() };
}
