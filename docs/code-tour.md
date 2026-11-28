# Code tour for the evaluation

How to walk a judge through the code, by topic. Anyone on the team can present any topic: each one says what to open, what to point at, and the one-sentence answer. Paths are from the repository root.

Judges check that "the project is yours, you understand it, and you can demo and explain it" (Dev3pack FAQ). Open the files beforehand in an editor, one tab per topic, in this order.

## 1. The big picture (1 minute)

- **Open:** `README.md` (flow and architecture diagrams), then `docs/assets/architecture.svg`.
- **Say:** three layers.
  - **Solana program** (`solana/programs/closeby_escrow`): holds the money and enforces the rules.
  - **Next.js server** (`apps/web/app/api`, `apps/web/lib`): checks identity, builds transactions, pays fees, guards the private file. It never holds money.
  - **Supabase**: listings and files, only reachable from server code.
- **One line:** "Solana decides who gets the money; our server only decides who gets the file, and only after Solana says so."

## 2. The escrow program

- **Open:** `solana/programs/closeby_escrow/src/lib.rs` (every instruction in one list), then `instructions/fund.rs`, `instructions/release.rs`, `instructions/refund.rs`, `rules.rs`.
- **Point at:**
  - `create_order` stores the seller, the price and `content_hash` (SHA-256 of the file).
  - `fund` moves the buyer's USDC into a vault owned by the order PDA (seeds `[ORDER_SEED, seller, order_id]`).
  - `open_delivery` is the point of no return: the buyer unlocks the file.
  - `confirm_handover` / `release_after_deadline` pay the seller; `buyer_cancel` / `refund_after_deadline` refund the buyer.
  - `rules.rs` → `pay_out`: the only way money leaves the vault, signed by the order PDA.
- **One line:** "Every exit from the vault goes to the order's buyer or seller, checked by constraints like `seller_token.owner == order.seller`. There is no admin withdrawal."
- **Tests:** `solana/tests/closeby_escrow.ts` (digital), `in_person.ts`, `escrow_client.ts`; 48 tests on a local validator, including every case that must fail.

## 3. Deadlines: money is never stuck

- **Open:** `docs/flows/digital-sale.md` → "Rules", then `instructions/refund.rs` (`handle_refund_after_deadline`) and `instructions/release.rs` (`handle_release_after_deadline`).
- **Point at:** `require!(now()? > order.claim_deadline ...)` and `require!(now()? > order.release_deadline ...)`.
- **One line:** "If the buyer never unlocks, they get their money back; if they unlock and go silent, the seller gets paid. Anyone can trigger a deadline, but the money only goes to the buyer or the seller, never to whoever triggers it."

## 4. Invisible wallet and sponsored fees

- **Open:** `docs/decisions/0003-invisible-wallet.md`, `apps/web/lib/wallet/privy-provider.tsx`, `apps/web/lib/solana/relay.ts`, `apps/web/lib/solana/ticket.ts`.
- **Point at:**
  - Privy creates an embedded Solana wallet at login (email or Google) and signs with `showWalletUIs: false`: no pop-ups.
  - `app/api/escrow/prepare/route.ts`: the server builds the transaction for the logged-in user, with our fee payer as payer, and returns it with a **ticket** (`ticketFor` = HMAC of the message).
  - `app/api/escrow/submit/route.ts` → `submitSponsored`: `verifyUserSignedTransaction` checks the ticket, that our fee payer pays, and that the logged-in user signed. Only then does the fee payer sign.
- **One line:** "Our fee payer only signs transactions our own server built, byte for byte. Users never need SOL."

## 5. The private file

- **Open:** `apps/web/app/vender/actions.ts` (`publishSale`), `apps/web/lib/storage.ts`, `apps/web/app/api/deals/[dealId]/download/route.ts`.
- **Point at:**
  - The browser uploads straight to a private bucket with a one-time signed URL.
  - `publishSale` re-downloads the file, recomputes its SHA-256 and compares it with the order's `content_hash` on-chain before saving the deal. A preview identical to the file is deleted and the sale refused.
  - The download route gives a 5-minute link only if the order is `Delivered` or `Released` on-chain and the caller is the order's buyer.
- **One line:** "The server never trusts the browser: identity comes from a verified session token, and every check is against the chain."

## 6. Supabase, server-only

- **Open:** `docs/decisions/0001-supabase-server-only.md`, `supabase/migrations/0002_server_only_access.sql`, `apps/web/lib/supabase.ts`.
- **Point at:** RLS on and every privilege revoked from `anon` and `authenticated`; `import 'server-only'` in every module that touches Supabase.
- **One line:** "The browser cannot read or write anything in the database; only server code with the secret key can."

## 7. The AI reviewer (agentic track)

- **Open:** `docs/decisions/0004-ai-file-check.md` and `0005-reviewer-signs-on-chain.md`, then `apps/web/lib/file-check.ts`, `lib/file-check-runner.ts`, `lib/reviewer-record.ts`, `lib/solana/reviewer.ts`.
- **Point at:**
  - `publishSale` calls `runFileCheck` inside `after()`: the seller does not wait.
  - `file-check.ts` → `INSTRUCTIONS`: compare the file with the title and description, describe without reproducing, treat the file as data (prompt injection). `checkFile` falls back to the next Gemini model when one is overloaded.
  - The note is saved with the file's SHA-256 and shown only if it equals the order's `content_hash`.
  - `reviewer-record.ts` → `reviewerMemo`, then `publishReviewerRecord`: the reviewer signs a Memo with its own key (`BxDoodtfMvDAt2cUzp3UPn4dASSmhVK6FFH9Y9yGJbe2`) recording deal, file hash, verdict and the hash of the note.
- **One line:** "The AI sees what the buyer cannot, and Solana makes its verdict verifiable: anyone can check that the note on the page is the one the reviewer signed, for the exact file the buyer will receive."
- **Live proof:** open a deal with a note → "Ver el registro público de esta revisión" → the memo in the explorer.

## Likely questions

**Why can't your server steal the money?**
The money sits in a vault owned by the order PDA, and `pay_out` (`rules.rs`) can only send it to the order's buyer or seller, enforced by account constraints in `release.rs` and `refund.rs`. The fee payer signs only transactions our server built (`ticket.ts`), and no instruction sends funds to it. Caveat to say honestly: on Devnet the program is still upgradeable by the team; before real money the upgrade authority moves to a multisig or is revoked (README, "Solana: DeFi").

**What if the buyer lies and says the file never arrived?**
Unlocking (`open_delivery`) is a signed buyer action, and the app warns that it is the point of no return. After that, the buyer can confirm or stay silent, and the seller is paid either way after the review window. Before paying, the buyer has the preview and the AI note to judge. Disputes are out of scope for this version (`docs/flows/digital-sale.md`).

**What if the seller lies about the file?**
The file is fixed at publishing: its SHA-256 is on-chain, and the server re-hashes the stored file before saving the deal. The AI reviewer checks that exact file against the listing and warns the buyer before paying, and its verdict is signed on-chain.

**Why Privy and not Pollar?**
Pollar's managed Solana wallets are co-signed by Pollar, and its co-signer only approves transfers, swaps and a few known shapes, so our escrow instructions would be refused. Signing arbitrary transactions in Pollar needs an external wallet with its own pop-up. Privy signs any transaction with no UI and lets us set our own fee payer (`docs/decisions/0003-invisible-wallet.md`).

**Why are prices in pesos if the money is USDC?**
Users think in CLP; the program holds a USDC-like token (our own 6-decimal test token on Devnet). The conversion is in `apps/web/lib/format.ts` (`clpToUsdcUnits`).

**What is agentic about it? Isn't it one model call?**
Be honest: it is an independent reviewer, not an autonomous agent. What makes it more than a model call is that it has its own on-chain identity and signs a public, verifiable record of every verdict, tied to the escrow order's file hash. It never moves money. Next step: let buyers ask the reviewer questions about the file before paying.

**Is the file sent to Google?**
Yes, to Gemini, which is why decision 0004 limits this to the Devnet demo with test files and lists moving to a paid tier (no training on data) and telling sellers before real users.

**What did you build before the hackathon?**
The git history starts on 27 Nov at 14:30, the first day of the hackathon, with the project context and `AGENTS.md`; the program, the web and the docs were all committed during the event. If anyone reused code or designs from before, say so: the Dev3pack rules ask teams to be transparent in the README about what was built before vs. during, and the README does not say it yet.
