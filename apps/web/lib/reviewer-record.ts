// The AI reviewer's public record on Solana (docs/decisions/0005-reviewer-signs-on-chain.md).
//
// After the reviewer checks a file, it signs a Memo with its own key saying which deal,
// which file (the SHA-256 the escrow order holds), which verdict and which note (SHA-256
// of the summary). Anyone can read it on the explorer, recompute the note's hash from the
// deal page and check that neither the verdict nor the note changed afterwards, not even
// by us. The reviewer never signs anything that moves money.
import { sha256Hex, type FileCheck } from './file-check';

export const RECORD_PREFIX = 'closeby-review:v1 ';

/** The Memo text: short, stable key order, no personal data. */
export function reviewerMemo(dealId: string, check: FileCheck): string {
  return (
    RECORD_PREFIX +
    JSON.stringify({
      deal: dealId,
      file: check.content_hash,
      verdict: check.verdict,
      note: sha256Hex(new TextEncoder().encode(check.summary)),
      model: check.model,
    })
  );
}
