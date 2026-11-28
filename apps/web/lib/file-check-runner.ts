// Runs the AI file check for a freshly published deal and saves the note. Server-only.
// Kept out of app/vender/actions.ts: every export of a 'use server' file is callable from
// the browser, and this must only run after the server itself verified the deal.
import 'server-only';

import { saveFileCheck } from './deals';
import { checkFile, isCheckable, sha256Hex } from './file-check';
import { reviewerMemo } from './reviewer-record';
import { publishReviewerRecord } from './solana/reviewer';
import { FILES_BUCKET, downloadStoredFile } from './storage';

export type FileCheckJob = {
  dealId: string;
  title: string;
  description: string;
  fileName: string;
  fileType: string;
  filePath: string;
  /** The hash already checked against the escrow order. */
  contentHash: string;
};

/** Never throws: a failed check only means the buyer sees no note. */
export async function runFileCheck(job: FileCheckJob): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return;
  try {
    const bytes = await downloadStoredFile(FILES_BUCKET, job.filePath);
    if (!bytes || !isCheckable(job.fileType, bytes.length)) return;
    // Only review the exact file the escrow order commits to.
    if (sha256Hex(bytes) !== job.contentHash) return;

    const check = await checkFile(
      { title: job.title, description: job.description, fileName: job.fileName, fileType: job.fileType, bytes },
      { apiKey, model: process.env.GEMINI_MODEL },
    );
    if (!check) return;
    // Show the note right away; the on-chain record follows a second or two later.
    await saveFileCheck(job.dealId, check);
    try {
      const record = await publishReviewerRecord(reviewerMemo(job.dealId, check));
      if (record) await saveFileCheck(job.dealId, { ...check, record });
    } catch (err) {
      console.error(`Reviewer record failed for deal ${job.dealId}:`, err);
    }
  } catch (err) {
    console.error(`File check failed for deal ${job.dealId}:`, err);
  }
}
