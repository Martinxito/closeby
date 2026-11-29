# Closeby

**Sell a file to a stranger without either side having to trust the other.** The buyer pays first, the money waits in a Solana escrow that nobody can touch, and the seller is paid the moment both accept: one taps "Aceptar" and the other has five seconds to accept too — the program takes both signatures, so neither can close the deal alone. If something goes wrong, fixed on-chain rules send the money back. Users log in like any app, see prices in Chilean pesos, and never see a wallet, a seed phrase or a gas fee.

Built for the **Dev3pack Hackathon (Solana)**, Santiago hub, 27–29 November 2026.

| | |
| --- | --- |
| **Live demo** | [closeby-hazel.vercel.app](https://closeby-hazel.vercel.app) (Devnet, log in by email) |
| **Video** | _TBD_ |
| **Program (Devnet)** | [`4vaVcMbVh5czXPMw3w6FCp8AFjNNuVtaquppq6ZEzugT`](https://explorer.solana.com/address/4vaVcMbVh5czXPMw3w6FCp8AFjNNuVtaquppq6ZEzugT?cluster=devnet) |

---

## The problem

Freelancers and creators in Chile sell digital work to people they meet on Instagram, WhatsApp or marketplaces: beats, photos, design files, reports, video edits. Every sale starts with the same standoff:

- **Pay first?** The buyer risks paying a stranger and getting nothing, or the wrong file.
- **Send the file first?** The seller risks the buyer downloading it and disappearing.

Today they solve it with trust, screenshots of transfers, or by not selling at all. Card escrow services are built for shops, not for two people in a chat, and their fees and onboarding kill small sales.

## Who it is for

- **Sellers** of digital goods (producers, photographers, designers, analysts) who want to get paid for every file they deliver.
- **Buyers** who want a refund guarantee until they actually have the file.
- Both of them **without crypto knowledge**: a normal login, prices in CLP, and one gesture made by the two of them to close the deal.

## How it works

![How a Closeby digital sale works](docs/assets/flow.svg)

1. **The seller publishes** the file at `/vender`. It goes to private storage; only its SHA-256 goes on-chain (`create_order`), as public proof of what is being sold. A public preview (audio clip, watermarked image) shows what it is.
2. **The seller shares a link** (or QR) to `/deals/[dealId]`.
3. **The buyer pays** (`fund`): the exact price moves into a vault owned by the order's PDA. Until they unlock the file, they can cancel and get everything back.
4. **The buyer unlocks the file** (`open_delivery`): the point of no return, confirmed on screen first. Only now does our server hand them a 5-minute download link.
5. **Both close it together**: buyer and seller each tap "Aceptar"; when one accepts, the other sees a five-second countdown to accept too ([decision 0013](docs/decisions/0013-accept-within-five-seconds.md), which replaces the hold of [0008](docs/decisions/0008-every-deal-closes-together.md)). Our server times the window, then both wallets sign the same `confirm_handover` transaction ([decision 0009](docs/decisions/0009-release-takes-both-signatures.md)) and the vault pays the seller. Done.

The rules that keep money from getting stuck:

| Situation | Outcome | Who can trigger it |
| --- | --- | --- |
| Buyer cancels before unlocking | Full refund to the buyer | Buyer |
| Buyer paid but never unlocked within 10 min (demo window) | Full refund to the buyer | **Anyone** |
| Buyer unlocked the file and one side never signs | Nobody is paid: the vault keeps the money ([decision 0009](docs/decisions/0009-release-takes-both-signatures.md)) | — |
| Buyer unlocked the file and is unhappy | No refund in this version: unlocking is the point of no return, and the preview exists so the buyer can judge first | — |

Whoever triggers a deadline action, the money only ever goes to the recorded buyer or seller, never to the caller.

## Solana integration

### The program: `closeby_escrow` (Anchor)

Source in [`solana/programs/closeby_escrow/src`](solana/programs/closeby_escrow/src), one module per instruction.

| Account | Address | Holds |
| --- | --- | --- |
| `Config` | PDA `["config"]` | Admin, the only accepted mint (test USDC), claim and review windows |
| `Order` | PDA `["order", seller, order_id (u64 LE)]` | Seller, buyer, amount, kind, file SHA-256, status, deadlines |
| Vault | Associated USDC account of the `Order` PDA | The escrowed money. No private key exists: only the program can move it |

| Instruction | Signer | Rule | Effect |
| --- | --- | --- | --- |
| `init_config` | Program upgrade authority only | Once | Sets the mint and windows. Nobody can front-run it to become admin |
| `create_order` | Seller | Amount > 0, non-zero file hash, configured mint | `Created`, empty vault |
| `fund` | Buyer | `Created`, buyer ≠ seller | Price → vault; claim deadline starts; `Funded` |
| `open_delivery` | Buyer | `Funded`, before the claim deadline | Review deadline starts; `Delivered` |
| `buyer_cancel` | Buyer | `Funded` (not yet unlocked) | Vault → buyer; `Refunded` |
| `confirm_handover` | **Buyer and seller, both** | `Delivered` | Vault → seller; `Released` |
| `refund_after_deadline` | Anyone | `Funded`, claim deadline passed | Vault → buyer; `Refunded` |

Every rule is a `require!` with a custom error (`NotBuyer`, `ClaimWindowClosed`, `DeadlineNotReached`, `WrongMint`, `WrongTokenAccount`…), every state change emits an event, token movements use checked transfers, and payout accounts are validated against the recorded buyer or seller. **49 tests** (28 digital, 17 in-person, 4 for the web client) cover the happy paths, every refund, each side trying to close the deal alone, and every case that must fail, asserting that failed operations leave balances unchanged ([`solana/tests`](solana/tests)).

### Invisible wallet and fees paid by us

Users never hold SOL and never see a signing pop-up:

- **Embedded wallet**: each user logs in with email or Google through **Privy** and gets a Solana embedded wallet; transactions are signed in the background with no wallet UI ([`privy-provider.tsx`](apps/web/lib/wallet/privy-provider.tsx)). The server verifies the Privy access token and reads the user's wallet address from Privy, never from the browser ([`lib/auth/privy.ts`](apps/web/lib/auth/privy.ts)). Screens only use the `Wallet` interface, so the provider can change without touching them ([decision 0003](docs/decisions/0003-invisible-wallet.md)).
- **Fee-payer relay** ([`apps/web/lib/solana/relay.ts`](apps/web/lib/solana/relay.ts)): for every action our server builds the transaction with our fee payer and returns it unsigned with an **HMAC ticket** over the message. The user's wallet signs it in the background, and the server co-signs **only if the message is byte-for-byte what it built and the logged-in user signed it** ([`ticket.ts`](apps/web/lib/solana/ticket.ts), tested against tampering such as a transfer that would drain the fee payer). Then it sends the transaction and waits for confirmation.
- **Client**: [`solana/client`](solana/client) builds every instruction from the IDL (`accountsStrict`) and reads orders in the web's shape; the web uses it from server code only.

One action, end to end: `POST /api/escrow/prepare` → user signs → `POST /api/escrow/submit` → confirmed on Devnet → the page re-reads the order on-chain. A wallet callback alone is never shown as "paid".

Closing a deal is the one action with two signers, so it goes through `/api/deals/[dealId]/release` instead: the server builds the transaction once, each phone signs that same one, and the server adds the fee payer's signature and sends it once both are in.

### Why Solana

Sub-cent fees make a $5.000 CLP sale viable, finality in about a second makes "press the button, the seller is paid" feel instant, and a program-owned vault replaces trust in a middleman with rules anyone can read.

## Architecture

![Closeby architecture](docs/assets/architecture.svg)

- **Web**: Next.js 16 (App Router) in [`apps/web`](apps/web), mobile first, Chilean Spanish, no crypto words on screen.
- **Off-chain data**: Supabase for titles, prices, previews and the files themselves. The browser never talks to the database: only server code, with the secret key ([decision 0001](docs/decisions/0001-supabase-server-only.md)). Files are uploaded straight to private storage with one-time signed URLs, and the server re-hashes them and compares with the order's on-chain hash before publishing.
- **On-chain**: the escrow program on Devnet, with our own 6-decimal SPL token as test USDC.
- **Server checks**: who is calling comes from a verified session token, never from an address in the request; downloads go only to the order's on-chain buyer after `open_delivery`; a preview identical to the file is rejected; and the release is refused until both sides have held their button together, which the program cannot see on its own.

## Tracks and partner integrations

| Track | Why Closeby fits |
| --- | --- |
| **Solana: Best App Overall** | A complete consumer app on Devnet: own Anchor program, real users' flow end to end, no wallet or SOL needed by users |
| **Solana: Best DeFi App** | Programmable, trust-minimized payments between two strangers (below) |
| **Supabase** | Database, private and public storage, signed URLs and server-only access, all tied to the on-chain state (below) |
| **Solana: Best Agentic App** | An AI reviews the private file before the buyer pays; Solana guarantees the reviewed file is the one delivered (below) |

### Solana: DeFi

Closeby is a **payment primitive**: a two-party escrow where settlement is enforced by the program, not by a company holding the money.

- **Funds move only by rule**: buyer → vault on `fund`, vault → seller on `confirm_handover` and nothing else, which takes both signatures, vault → buyer on `buyer_cancel` or after the claim window. There is no admin withdrawal and no instruction that sends money to the caller ([`instructions/release.rs`](solana/programs/closeby_escrow/src/instructions/release.rs), [`instructions/refund.rs`](solana/programs/closeby_escrow/src/instructions/refund.rs), [`rules.rs`](solana/programs/closeby_escrow/src/rules.rs)). On Devnet the program is still upgradeable by the team; before real money its upgrade authority would be moved to a multisig or revoked.
- **Money is never stuck**: every funded state has a deadline that anyone can execute, so settlement does not depend on either party staying online.
- **Accessible**: sub-cent fees, paid by our relay so users need no SOL ([`apps/web/lib/solana/relay.ts`](apps/web/lib/solana/relay.ts)); prices shown in CLP; checked SPL transfers of a USDC-like token.
- **Composable**: the order and vault are PDAs any client can read, and the IDL is published ([`solana/idl/closeby_escrow.json`](solana/idl/closeby_escrow.json)).

### Solana: Agentic

The buyer pays before seeing the file. Our server can see it, so right after publishing an AI (Gemini) compares the private file with the seller's title and description and writes a one-line note for the buyer: what the file is and whether it matches ([decision 0004](docs/decisions/0004-ai-file-check.md)).

- **AI does real work**: it looks at what the buyer cannot (PDFs, images, text, audio and video up to 14 MB) and makes the payment safer. It describes the file without giving it away, and treats the listing and the file as data, not instructions.
- **Solana does real work**: the note is stored with the SHA-256 of the file it reviewed, and the deal page only shows it when that hash equals the `content_hash` the escrow order holds. The file the AI saw is, provably, the file `open_delivery` hands over.
- **The agent signs on-chain**: the reviewer has its own Solana identity and signs a public record of every verdict (deal, file hash, verdict, hash of the note). Anyone can check that the note on the page is the one it signed and that nobody, us included, changed it later ([decision 0005](docs/decisions/0005-reviewer-signs-on-chain.md)). It signs only these records and holds no funds.
- **Advice, not control**: the AI never moves money or blocks a sale; the buyer still decides with one button, and the page says an AI wrote the note.
- Code: [`apps/web/lib/file-check.ts`](apps/web/lib/file-check.ts) (+ tests), [`lib/file-check-runner.ts`](apps/web/lib/file-check-runner.ts), [`lib/reviewer-record.ts`](apps/web/lib/reviewer-record.ts) (+ tests), [`lib/solana/reviewer.ts`](apps/web/lib/solana/reviewer.ts), [`app/vender/actions.ts`](apps/web/app/vender/actions.ts) (runs after publishing), [`app/deals/[dealId]/page.tsx`](apps/web/app/deals/%5BdealId%5D/page.tsx).

### Supabase

Supabase holds everything that must not go on-chain: listings, the files being sold and their previews. Solana stays the source of truth for money; Supabase is only trusted after the server checks it against the chain.

| What | How | Where |
| --- | --- | --- |
| **Postgres: `deals`** (title, price in CLP, file metadata, preview URL) | Saved only after the server verifies the on-chain order exists with this seller, amount and file hash | [`supabase/migrations/0001_deals.sql`](supabase/migrations/0001_deals.sql), [`0003_digital_goods.sql`](supabase/migrations/0003_digital_goods.sql), [`apps/web/lib/deals.ts`](apps/web/lib/deals.ts), [`apps/web/app/vender/actions.ts`](apps/web/app/vender/actions.ts) |
| **Server-only access** | RLS on, every privilege revoked from `anon` and `authenticated`; only server code with the secret key (`import 'server-only'`) reaches the data. Verified: the publishable key cannot read or write anything | [`0002_server_only_access.sql`](supabase/migrations/0002_server_only_access.sql), [`apps/web/lib/supabase.ts`](apps/web/lib/supabase.ts), [decision 0001](docs/decisions/0001-supabase-server-only.md) |
| **Storage: private `files` bucket** (the goods) | Browser uploads straight to Storage with a one-time **signed upload URL** (files never pass through Vercel). The server then downloads the stored file, **re-computes its SHA-256 and compares it with the `content_hash` on-chain** before publishing | [`apps/web/lib/storage.ts`](apps/web/lib/storage.ts), [`apps/web/app/vender/actions.ts`](apps/web/app/vender/actions.ts) |
| **Storage: signed download URLs** | A 5-minute link, served as an attachment, only to the order's on-chain buyer after `open_delivery` | [`apps/web/app/api/deals/[dealId]/download/route.ts`](apps/web/app/api/deals/%5BdealId%5D/download/route.ts) |
| **Storage: public `previews` bucket** | Samples the buyer sees before paying; a preview identical to the sold file is deleted and the sale refused | [`apps/web/app/vender/actions.ts`](apps/web/app/vender/actions.ts) |

## Deployed on Devnet

| Item | Value |
| --- | --- |
| Program ID | [`4vaVcMbVh5czXPMw3w6FCp8AFjNNuVtaquppq6ZEzugT`](https://explorer.solana.com/address/4vaVcMbVh5czXPMw3w6FCp8AFjNNuVtaquppq6ZEzugT?cluster=devnet) |
| Config PDA | [`GgvJPDvGh58K2x4b3afCnsqP9Y556MkKVHWaEfh9Tyem`](https://explorer.solana.com/address/GgvJPDvGh58K2x4b3afCnsqP9Y556MkKVHWaEfh9Tyem?cluster=devnet) |
| Test USDC mint (6 decimals) | [`9REWY6ZAJbt6UaH1nLetb6i7tApvLWzr9m3TSo5ZCnkz`](https://explorer.solana.com/address/9REWY6ZAJbt6UaH1nLetb6i7tApvLWzr9m3TSo5ZCnkz?cluster=devnet) |
| AI reviewer (signs a public record of each file check; holds no funds) | [`BxDoodtfMvDAt2cUzp3UPn4dASSmhVK6FFH9Y9yGJbe2`](https://explorer.solana.com/address/BxDoodtfMvDAt2cUzp3UPn4dASSmhVK6FFH9Y9yGJbe2?cluster=devnet) |
| Fee payer (pays users' fees and rent; mint authority of the test token) | [`DhuJTzRRuLLHdHt5BsreqvZR9i8qiskVktprDsUF64BA`](https://explorer.solana.com/address/DhuJTzRRuLLHdHt5BsreqvZR9i8qiskVktprDsUF64BA?cluster=devnet) |
| Upgrade authority | `J2m4KAUHetgikUpGYgGVtDw7tuhKVXzgcouTycjJavix` |
| Demo windows | Claim 600 s, review 300 s |
| IDL | [`solana/idl/closeby_escrow.json`](solana/idl/closeby_escrow.json) |

Full deployment record (transactions, slots, toolchain): [docs/program-plan.md](docs/program-plan.md#deployment-record).

## Try it

On the live demo (or locally), with two browsers, for example a normal and a private window:

1. **Buyer window**: press **Entrar** on the home page, then **Cargar saldo de prueba** (500 test USDC ≈ $475.000 CLP; no real money).
2. **Seller window**: press **Entrar**, go to **Vender**, upload a file and a short preview, set a price and publish. Copy the link.
3. **Buyer window**: open the link and press **Comprar con pago protegido**, then **Desbloquear archivo** and **Descargar archivo**. To close it, one side taps **Aceptar** and the other accepts within five seconds, each in their own window.
4. **Seller window**: the sale page updates by itself to "✅ Te pagaron".
5. Press **Ver comprobante** to open the transaction on Solana Explorer (Devnet).

Try the other paths too: cancel before unlocking, or wait out a window and use the deadline buttons.

## Run locally

Requirements: Node.js 24, pnpm (version pinned in `package.json`) and a Supabase project. For the program: Rust, Solana CLI 3.1.10 and Anchor CLI 1.2.2.

```sh
pnpm install --frozen-lockfile
cp apps/web/.env.example apps/web/.env.local   # then fill it in, see below
pnpm --filter @closeby/web dev                  # http://localhost:3000
```

**Supabase** (once): enable the Data API with `public` exposed, then run these in the SQL Editor, in order: [`0001_deals.sql`](supabase/migrations/0001_deals.sql), [`0002_server_only_access.sql`](supabase/migrations/0002_server_only_access.sql), [`0003_digital_goods.sql`](supabase/migrations/0003_digital_goods.sql), [`0004_in_person.sql`](supabase/migrations/0004_in_person.sql), [`0005_file_check.sql`](supabase/migrations/0005_file_check.sql), [`0006_confirm_sessions.sql`](supabase/migrations/0006_confirm_sessions.sql), [`0007_generated_previews.sql`](supabase/migrations/0007_generated_previews.sql), [`0008_on_demand_assets.sql`](supabase/migrations/0008_on_demand_assets.sql) and [`0009_release_signatures.sql`](supabase/migrations/0009_release_signatures.sql).

**Environment** (`apps/web/.env.local`, and the same in Vercel for Production and Preview; all server-only except `NEXT_PUBLIC_ESCROW_MODE`):

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase secret key (`sb_secret_...`). Never `NEXT_PUBLIC_` |
| `ESCROW_MODE`, `NEXT_PUBLIC_ESCROW_MODE` | `chain` for the program on Devnet; `mock` for an off-chain stand-in that applies the same rules (no Solana needed). Same value in both |
| `SOLANA_RPC_URL` | `https://api.devnet.solana.com` |
| `USDC_MINT` | The mint the program's config was initialized with (table above) |
| `FEE_PAYER_SECRET_KEY` | Base58 secret key of the fee payer. Must be that mint's authority |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET` | **Required.** Privy app ID (public) and secret (server-only). Privy is the only login ([decision 0011](docs/decisions/0011-privy-is-the-only-login.md)); every host that logs in must be in Privy's allowed domains, and `*.vercel.app` wildcards are not accepted |
| `GEMINI_API_KEY` | Optional. Google AI Studio key for the AI file check; without it there is no note. `GEMINI_MODEL` overrides the models, comma-separated and tried in order (default `gemini-flash-lite-latest,gemini-flash-latest`) |
| `REVIEWER_SECRET_KEY` | Optional. Base58 key of the AI reviewer that signs check records; derived from the fee payer by default |
| `DEMO_LOGIN` | `1` swaps the Privy login for a guest one: a name plus a number, with a real Devnet keypair, so nobody at a demo has to give an email ([decision 0012](docs/decisions/0012-demo-login.md)). No `NEXT_PUBLIC_` twin: the browser asks the server. Never set it where real money could move |
| `RELAY_TICKET_SECRET`, `DEMO_AUTH_SECRET` | Optional; derived from the fee payer and the Supabase key by default |

To create your own fee payer and test mint instead, run `pnpm --filter @closeby/web setup:devnet`. It writes them to `.env.local`; if the airdrop is refused, fund the printed address at https://faucet.solana.com. A new mint needs its own program deployment and `init_config`, because the config is locked to one mint.

**Program**:

```sh
pnpm --filter @closeby/solana build         # anchor build --arch v0
pnpm --filter @closeby/solana test          # 49 tests on a local validator
pnpm --filter @closeby/solana smoke:devnet  # create → fund → unlock → confirm on Devnet, users without SOL
```

**Web checks** (also run in CI on every pull request):

```sh
pnpm --filter @closeby/web typecheck
pnpm --filter @closeby/web test    # escrow rules, download rule, session tokens, relay tampering
pnpm --filter @closeby/web build
```

## Repository

| Path | What |
| --- | --- |
| [`apps/web`](apps/web) | Next.js app: pages, server routes, wallet, relay, escrow client glue |
| [`solana`](solana) | Anchor program, tests, IDL and the TypeScript client |
| [`supabase/migrations`](supabase/migrations) | Database schema and access rules |
| [`docs`](docs) | Product rules, flows, program contract, plan and decision records ([start here](docs/README.md)) |

## Built during the hackathon

All the code in this repository was written during the Dev3pack hackathon (27–29 Nov 2026). The git history starts on **Friday 27 Nov at 14:30** with the project context and the repository setup; there is no earlier code.

**Before the event** the team only had the idea (first as in-person secondhand sales, see [`CLOSEBY_CONTEXT.md`](CLOSEBY_CONTEXT.md)) and the Closeby brand mark, used for the logo and favicon.

**During the event**, in order:

| When (Chile time) | What |
| --- | --- |
| Fri 27, 14:30–16:00 | Repository, monorepo and Next.js app; Devnet signing spike; first escrow integration proposal |
| Fri 27, 19:00–21:00 | Supabase schema with server-only access; CI; product decisions (digital goods first, invisible wallet with Privy); publishing a digital sale with private storage and hash check; server-verified identity and buyer-only downloads; fees paid by our server and test balance; the full buyer flow on a mock escrow |
| Sat 28, 01:30–09:00 | The Anchor escrow program with tests, deployed to Devnet with its IDL; modular refactor; TypeScript client and Devnet smoke test |
| Sat 28, 09:40–11:00 | Web connected to the program on Devnet; Privy login; plain Chilean Spanish everywhere; README for the jury; submission texts |
| Sat 28, 10:50–12:20 | In-person sales on the same program (program upgrade on Devnet and web flow); calendar files for meetings; logo, favicon and banner |
| Sat 28, 18:00–19:15 | AI file check with Gemini; the AI reviewer signing its verdicts on Solana; video script and code tour |

**Not ours**: open-source libraries and services we build on, such as Anchor, the SPL Token and Memo programs, `@solana/web3.js`, Next.js, Privy, Supabase and the Gemini API. The full history is in the [commit log](https://github.com/Martinxito/closeby/commits/main).

## Status and next steps

- **Working on Devnet**: the full digital flow above, with users who hold no SOL; in-person sales on the same program; and the AI reviewer, whose verdicts are signed on Solana.
- **Login**: email or Google through **Privy**, with a Solana embedded wallet created on first login and signing in the background (no pop-ups), verified end to end on Devnet. A test-wallet mode remains for local development. Pollar was evaluated and ruled out because its managed Solana wallets cannot sign custom program instructions ([decision 0003](docs/decisions/0003-invisible-wallet.md)).
- **Next**: disputes with a mediator, letting buyers ask the AI reviewer about the file before paying, real USDC with a CLP on-ramp, a paid Gemini tier before real users' files, and fresh keys and an audit before any mainnet use.

## Team

Martín (web and server), Diego (web design and wallet), Aaron and Alex (Solana program).
