import { describe, expect, it } from 'vitest';
import { sha256Hex, type FileCheck } from './file-check';
import { RECORD_PREFIX, reviewerMemo } from './reviewer-record';

const check: FileCheck = {
  verdict: 'mismatch',
  summary: 'Es una receta, no la guía prometida.',
  content_hash: 'a'.repeat(64),
  model: 'gemini-flash-lite-latest',
  checked_at: '2026-11-28T22:00:00.000Z',
};

describe('reviewerMemo', () => {
  it('records deal, file, verdict, note hash and model, in a stable order', () => {
    const memo = reviewerMemo('123', check);
    expect(memo.startsWith(RECORD_PREFIX)).toBe(true);
    expect(memo.slice(RECORD_PREFIX.length)).toBe(
      JSON.stringify({ deal: '123', file: 'a'.repeat(64), verdict: 'mismatch', note: sha256Hex(new TextEncoder().encode(check.summary)), model: 'gemini-flash-lite-latest' }),
    );
  });

  it('changes when the note changes, so an edited note no longer matches the record', () => {
    expect(reviewerMemo('123', { ...check, summary: 'Calza perfecto.' })).not.toBe(reviewerMemo('123', check));
  });

  it('fits in one Memo instruction', () => {
    expect(Buffer.byteLength(reviewerMemo('18446744073709551615', check))).toBeLessThan(566);
  });
});
