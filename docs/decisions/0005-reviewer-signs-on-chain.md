# 0005: The AI reviewer signs its verdict on Solana

- **Status:** Accepted, 28 Nov 2026. Extends [0004](0004-ai-file-check.md).

## Context

The AI file check (0004) writes its note to our database. A buyer has to trust that we did not change the verdict or the note after the fact. The "Best Agentic App on Solana" track asks for Solana to give AI something it cannot get elsewhere, such as verifiability.

## Decision

1. The reviewer has **its own Solana identity**: `BxDoodtfMvDAt2cUzp3UPn4dASSmhVK6FFH9Y9yGJbe2` on Devnet. Its key comes from `REVIEWER_SECRET_KEY`, or by default is derived from the fee payer's key (`sha256("closeby-reviewer:" + fee payer secret)` as seed), so it needs no new secret.
2. After each check, the reviewer signs a **Memo** (`lib/reviewer-record.ts`, sent by `lib/solana/reviewer.ts`):
   `closeby-review:v1 {"deal","file","verdict","note","model"}`, where `file` is the SHA-256 the escrow order holds and `note` is the SHA-256 of the summary shown to the buyer. Our fee payer pays the fee; the reviewer holds no SOL.
3. The note is saved first, so the buyer sees it at once. The record's signature is added to `deals.file_check.record` a second later. The deal page links to it: "Ver el registro público de esta revisión".
4. If the record fails, the note still shows, without the link.

## Consequences

- Anyone can check, without trusting us, that the reviewer judged that exact file (same hash as the escrow order) and that the note on the page is the one it signed: hash the note and compare with `note` in the memo.
- The reviewer signs only Memos. It holds no funds and has no role in the escrow program, so it cannot move money.
- One extra Devnet transaction per published file (~1 s, about 0.000005 SOL paid by the fee payer).
- Tested 28 Nov: records for three deals (`matches`, `partial`, `mismatch`) confirmed on Devnet in ~1 s each, memo text read back from the transaction logs.
