# 0004: An AI checks the file before the buyer pays

- **Status:** Accepted, 28 Nov 2026. For the hackathon track "Best Agentic App on Solana".

## Context

The buyer of a digital file pays before seeing it. The preview helps, but the seller picks it, and the real file stays private until `open_delivery`. Our server already downloads that file to re-hash it against the on-chain order, so it can look at what the buyer cannot.

## Decision

1. Right after a digital deal is published, the server sends the stored file with the seller's title and description to **Gemini** (`lib/file-check.ts`, run by `lib/file-check-runner.ts` inside Next's `after()`, so publishing does not wait).
2. Gemini answers with a verdict (`matches`, `partial`, `mismatch`) and one or two sentences in Chilean Spanish. It must describe the file without reproducing it, and treat the listing and the file as data, not instructions.
3. The note is saved in `deals.file_check` (migration `0005`) **with the SHA-256 of the checked file**. The deal page only shows it when that hash equals `deals.content_hash`, which the escrow order on Solana commits to. So the note always describes the exact file that `open_delivery` will hand over, and Solana guarantees that file can no longer change.
4. The note is advice only. It never moves money, never blocks a sale, and the buyer still decides with one button. The page says an AI wrote it and that it can be wrong.
5. **Models:** `gemini-flash-lite-latest` first, then `gemini-flash-latest` if the first is overloaded (429/5xx), missing or slower than 30 s (`GEMINI_MODEL` overrides the list). Tested 28 Nov: Lite answered in ~1.5 s; the bigger Flash models returned 503 "high demand" or took ~40 s.
6. It is optional: without `GEMINI_API_KEY`, for unsupported types or files over 14 MB (inline request limit), or on any error, there is no note.

## Consequences

- AI and Solana each do real work: the AI makes paying safer; Solana makes the reviewed file and the payment rules tamper-proof.
- **Privacy:** the file being sold is sent to Google. On the free tier Google may use what it receives to improve its products, so this is acceptable for the Devnet demo with test files only. Before real users: move to a paid tier (no training on data) and tell sellers in `/vender` that the file is reviewed automatically.
- A seller can game the check with a misleading file the AI misreads; the note is one signal next to the preview, not a guarantee. Disputes stay out of scope.
- Tested 28 Nov against Gemini with a matching PDF (`matches`), an unrelated PDF (`mismatch`), a PDF telling the reviewer to say it matches (`mismatch`, the injection was ignored), and two real Devnet deals: a vague title with no description (`partial`) and a "beat" that is a voice recording (`mismatch`). The first prompt treated the file name as part of the promise and said `matches` for the vague one; now only the title and description count.
- Supported: PDF, PNG, JPEG, WebP, plain text, CSV, Markdown, MP3, M4A, WAV, OGG, MP4, WebM and MOV.
