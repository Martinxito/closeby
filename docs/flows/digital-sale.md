# Flow: digital sale (primary demo)

The seller sells a file. The buyer pays into escrow, and then the two of them close the deal together: that one gesture unlocks the file and pays the seller at the same time ([decision 0010](../decisions/0010-the-hold-is-the-delivery.md)). Rules decide every other outcome.

## Steps

| # | Who | Screen and button (UI text) | What happens |
| --- | --- | --- | --- |
| 1 | Seller | `/vender`: title, description, price in CLP, file → **"Publicar"** | The browser builds the preview from the file itself ([decision 0007](../decisions/0007-generated-previews.md)): two thirds of the detail by nearest neighbour, the Closeby mark burned in, and the first 15 seconds of a sound or a video. Server stores the file in **private** storage, computes its SHA-256, and stores metadata in `deals`. Seller's invisible wallet signs `create_order(kind = Digital, amount, content_hash)`. Server only saves the deal after it sees the order on-chain with that seller and hash. |
| 2 | Seller | Share screen → **"Copiar link"** / QR | Link: `/deals/[dealId]`. |
| 3 | Buyer | `/deals/[dealId]`: preview, price, seller → **"Comprar con pago protegido"** | Login (Google/email) if needed. Buyer signs `fund`. USDC moves into the order vault. Status `Funded`. Copy: "Tu plata está reservada. El vendedor recibe el pago solo cuando confirmes." |
| 4 | **Both** | One taps **Aceptar**; the other accepts within five seconds (countdown) | The two-sided close ([decision 0013](../decisions/0013-accept-within-five-seconds.md), replacing the hold of [0008](../decisions/0008-every-deal-closes-together.md)). Our server times the window and refuses to build or run the release until it happened (`HandshakeMissing`). Then both sign **one transaction carrying `open_delivery` and `confirm_handover`** — the program takes the buyer's signature for the unlock, and the buyer's **and** the seller's for the payment. The file is unlocked and the vault pays the seller together, or neither happens ([decision 0010](../decisions/0010-the-hold-is-the-delivery.md)). Status `Released`. Screen: "✅ Trato hecho". |
| 5 | Buyer | **"Descargar activo digital"** | Only now. Server checks the on-chain status is `Released` and that the caller is its buyer, then returns a short-lived signed download URL. Until the deal is closed the money can still come back, so the file does not leave. |

## Rules (agreed 27 Nov)

| Situation | Outcome | Instruction |
| --- | --- | --- |
| Buyer paid and cancels before the deal is closed | Full refund to the buyer | `buyer_cancel` |
| Buyer paid, the deal is never closed, and the claim window expires | Full refund to the buyer (anyone can trigger) | `refund_after_deadline` |
| The two close it together | Seller is paid **and** the file is unlocked, in one transaction | `open_delivery` + `confirm_handover`, signed by both ([0009](../decisions/0009-release-takes-both-signatures.md), [0010](../decisions/0010-the-hold-is-the-delivery.md)) |
| One of them never accepts | Nothing happens until the claim window ends, then the buyer is refunded | `refund_after_deadline` |
| Buyer downloaded the file and is unhappy | No refund in this version (disputes are out of scope) | — |

Why: once the file is downloaded it cannot be "returned", so the download comes last, after the money has moved. The point of no return is the hold itself, made by both at once, and the preview and the AI note exist so the buyer can judge before reaching it ([0007](../decisions/0007-generated-previews.md), [0004](../decisions/0004-ai-file-check.md)).

## Status shown to users

| On-chain status | Buyer sees | Seller sees |
| --- | --- | --- |
| `Created` | "Comprar con pago protegido" | "Esperando comprador" + link |
| `Funded` | "Plata reservada" + the hold button + "Cancelar compra" | "Alguien ya reservó el pago. Cierren el trato juntos." + the same hold button |
| `Delivered` | Only orders the old flow unlocked: "Falta cerrar el trato" + the hold button. No download yet. | The same |
| `Released` | "✅ Trato hecho" + "Descargar activo digital" | "✅ Te pagaron $X" |
| `Refunded` | "Te devolvimos tu plata" | "La compra se canceló" |

Show pending, confirmed and failed states distinctly. Never show "paid" from a wallet callback alone: re-read the order on-chain.

## Server checks (Next.js, never trust the browser)

- **Who is calling** comes from a session token verified on the server (`apps/web/lib/auth/server.ts`): Privy's access token, or a server-signed token in mock mode. Never from an address in the request body: addresses are public on-chain.

- Save a deal only if the on-chain order exists, `seller` matches and `content_hash` equals the SHA-256 of the stored file.
- Hand out a download URL (`POST /api/deals/[dealId]/download`) only if the on-chain order is `Released` — closed by both — and the logged-in user's wallet is the order's `buyer`. Having paid is not enough: a `Funded` order can still be refunded. URLs expire in minutes.
- The file is never in a public bucket and never in the client bundle.
- The preview **is** public (anyone can see and save it before paying). It is made from the asset and never is the asset: the detail is thrown away, the Closeby mark is burned in, and a sound or a video is cut to 15 seconds ([decision 0007](../decisions/0007-generated-previews.md)). A preview identical to the file (same SHA-256) is still deleted and the sale refused, because that check runs on the server and does not depend on the browser having behaved. Audio/video players hide the download button; that is only a deterrent.
- After publishing, an AI reviews the private file against the title and description and saves a short note for the buyer, tied to the file's SHA-256; the deal page shows it only when that hash equals the deal's `content_hash`. It is advice: it never blocks a sale or moves money ([decision 0004](../decisions/0004-ai-file-check.md)).
