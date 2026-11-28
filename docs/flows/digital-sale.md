# Flow: digital sale (primary demo)

The seller sells a file. The buyer pays into escrow, unlocks the file, and confirms with one button. Rules decide every other outcome.

## Steps

| # | Who | Screen and button (UI text) | What happens |
| --- | --- | --- | --- |
| 1 | Seller | `/vender`: title, description, price in CLP, file → **"Publicar"** | The browser builds the preview from the file itself ([decision 0007](../decisions/0007-generated-previews.md)): two thirds of the detail by nearest neighbour, the Closeby mark burned in, and the first 15 seconds of a sound or a video. Server stores the file in **private** storage, computes its SHA-256, and stores metadata in `deals`. Seller's invisible wallet signs `create_order(kind = Digital, amount, content_hash)`. Server only saves the deal after it sees the order on-chain with that seller and hash. |
| 2 | Seller | Share screen → **"Copiar link"** / QR | Link: `/deals/[dealId]`. |
| 3 | Buyer | `/deals/[dealId]`: preview, price, seller → **"Comprar con pago protegido"** | Login (Google/email) if needed. Buyer signs `fund`. USDC moves into the order vault. Status `Funded`. Copy: "Tu plata está reservada. El vendedor recibe el pago solo cuando confirmes." |
| 4 | Buyer | **"Desbloquear archivo"** | Buyer signs `open_delivery`. Status `Delivered`, review deadline starts. Server checks the on-chain status and buyer, then returns a short-lived signed download URL. Copy before pressing: "Al desbloquear el archivo ya no podrás cancelar." |
| 5 | **Both** | Each holds their own button for three seconds, at the same time | The two-handed close ([decision 0008](../decisions/0008-every-deal-closes-together.md)). Our server times the overlap and refuses to build or run the release until it happened (`HandshakeMissing`). Then both sign `confirm_handover` — the program takes the buyer's signature **and** the seller's, on that one transaction. Vault pays the seller. Status `Released`. Screen: "✅ Trato hecho". |

## Rules (agreed 27 Nov)

| Situation | Outcome | Instruction |
| --- | --- | --- |
| Buyer paid but has **not** unlocked the file, and cancels | Full refund to the buyer | `buyer_cancel` |
| Buyer paid, never unlocked, and the claim window expires | Full refund to the buyer (anyone can trigger) | `refund_after_deadline` |
| Buyer **unlocked** the file and the two close it together | Seller is paid | `confirm_handover`, signed by both ([0009](../decisions/0009-release-takes-both-signatures.md)) |
| Buyer **unlocked** the file and one of them never signs | **Nobody is paid.** The vault keeps the money and no instruction can move it | — (deliberate, see [0009](../decisions/0009-release-takes-both-signatures.md)) |
| Buyer unlocked the file and is unhappy | No refund in this version (disputes are out of scope). The UI says so before unlocking. | — |

Why: once the file is downloaded it cannot be "returned". Unlocking is the point of no return, so it is an explicit, signed buyer action, and the preview exists so the buyer can judge before paying.

## Status shown to users

| On-chain status | Buyer sees | Seller sees |
| --- | --- | --- |
| `Created` | "Comprar con pago protegido" | "Esperando comprador" + link |
| `Funded` | "Plata reservada" + "Desbloquear archivo" + "Cancelar compra" | "Un comprador reservó $X. Se te paga cuando confirme." |
| `Delivered` | Download + the hold button: "Mantén presionado junto a la otra persona" | "El comprador ya tiene el archivo. Cierren el trato juntos: los dos mantienen presionado el botón." + the same hold button |
| `Released` | "✅ Trato hecho" | "✅ Te pagaron $X" |
| `Refunded` | "Te devolvimos tu plata" | "La compra se canceló" |

Show pending, confirmed and failed states distinctly. Never show "paid" from a wallet callback alone: re-read the order on-chain.

## Server checks (Next.js, never trust the browser)

- **Who is calling** comes from a session token verified on the server (`apps/web/lib/auth/server.ts`): Privy's access token, or a server-signed token in mock mode. Never from an address in the request body: addresses are public on-chain.

- Save a deal only if the on-chain order exists, `seller` matches and `content_hash` equals the SHA-256 of the stored file.
- Hand out a download URL (`POST /api/deals/[dealId]/download`) only if the on-chain order is `Delivered` or `Released` and the logged-in user's wallet is the order's `buyer`. URLs expire in minutes.
- The file is never in a public bucket and never in the client bundle.
- The preview **is** public (anyone can see and save it before paying). It is made from the asset and never is the asset: the detail is thrown away, the Closeby mark is burned in, and a sound or a video is cut to 15 seconds ([decision 0007](../decisions/0007-generated-previews.md)). A preview identical to the file (same SHA-256) is still deleted and the sale refused, because that check runs on the server and does not depend on the browser having behaved. Audio/video players hide the download button; that is only a deterrent.
- After publishing, an AI reviews the private file against the title and description and saves a short note for the buyer, tied to the file's SHA-256; the deal page shows it only when that hash equals the deal's `content_hash`. It is advice: it never blocks a sale or moves money ([decision 0004](../decisions/0004-ai-file-check.md)).
