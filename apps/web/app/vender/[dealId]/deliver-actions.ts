'use server';

// The seller delivers an asset that was sold to order (docs/on-demand-proposal.md, step 3).
//
//   1. prepareDelivery  → a one-time upload URL, once we know this seller owns a funded
//                         deal that is still waiting for its asset
//   2. the browser uploads straight to Supabase and computes the file's SHA-256
//   3. completeDelivery → we rehash what is actually stored and save it on the deal
//
// Nothing the browser says is trusted in step 3: the hash is recomputed from the stored
// file, and who is asking comes from the session token, never from the request body.
//
// Still missing, and it is the half that matters: committing the hash on chain with
// `attach_content`. That instruction does not exist yet (see the proposal). Until it
// does, the order keeps whatever hash it was created with and the buyer's download stays
// gated by the chain (`canDownload`), not by this row, so saving here gives nothing away.

import { authenticateToken } from '@/lib/auth/server';
import { attachDealContent, getDeal, isDealId } from '@/lib/deals';
import { getOrder } from '@/lib/escrow/server';
import { FILES_BUCKET, MAX_FILE_BYTES, createSignedUpload, hashStoredFile, safeFileName, type SignedUpload } from '@/lib/storage';

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const NOT_YOURS = 'No encontramos un encargo tuyo esperando entrega.';

/** The deal and the on-chain order, only when this seller may still deliver. */
async function deliverable(dealId: string, accessToken: string | null) {
  if (!isDealId(dealId)) return null;

  const seller = await authenticateToken(accessToken);
  if (!seller) return null;

  const deal = await getDeal(dealId);
  if (!deal || deal.kind !== 'digital' || deal.seller !== seller) return null;
  // An asset already delivered is never replaced.
  if (deal.content_hash) return null;

  // The buyer's money must already be held: that is the whole point of delivering now.
  const order = await getOrder(dealId, deal.seller);
  if (!order || order.status !== 'Funded') return null;

  return { deal, order };
}

export async function prepareDelivery(input: {
  dealId: string;
  accessToken: string | null;
  file: { name: string; size: number };
}): Promise<Result<{ file: SignedUpload }>> {
  if (!input.file || input.file.size <= 0) return { ok: false, error: 'Elige el activo digital que vas a entregar.' };
  if (input.file.size > MAX_FILE_BYTES) return { ok: false, error: 'El activo digital puede pesar hasta 50 MB.' };

  try {
    const found = await deliverable(input.dealId, input.accessToken);
    if (!found) return { ok: false, error: NOT_YOURS };

    const file = await createSignedUpload(FILES_BUCKET, `${input.dealId}/${safeFileName(input.file.name)}`);
    return { ok: true, file };
  } catch (err) {
    console.error(err);
    return { ok: false, error: 'No pudimos preparar la subida. Intenta de nuevo.' };
  }
}

export async function completeDelivery(input: {
  dealId: string;
  accessToken: string | null;
  filePath: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  contentHash: string;
}): Promise<Result<{ dealId: string }>> {
  // The path must belong to this deal, so nobody can claim someone else's upload.
  if (!input.filePath.startsWith(`${input.dealId}/`)) return { ok: false, error: 'Activo digital no válido.' };

  try {
    const found = await deliverable(input.dealId, input.accessToken);
    if (!found) return { ok: false, error: NOT_YOURS };

    const storedHash = await hashStoredFile(FILES_BUCKET, input.filePath);
    if (!storedHash) return { ok: false, error: 'El activo digital no terminó de subir. Intenta de nuevo.' };
    if (storedHash !== input.contentHash) {
      return { ok: false, error: 'El activo digital cambió durante la subida. Intenta de nuevo.' };
    }

    const attached = await attachDealContent(input.dealId, {
      content_hash: storedHash,
      file_path: input.filePath,
      file_name: input.fileName.slice(0, 200),
      file_size: input.fileSize,
      file_type: (input.fileType || 'application/octet-stream').slice(0, 100),
    });
    if (!attached) return { ok: false, error: NOT_YOURS };

    return { ok: true, dealId: input.dealId };
  } catch (err) {
    console.error(err);
    return { ok: false, error: 'No pudimos entregar tu encargo. Intenta de nuevo.' };
  }
}
