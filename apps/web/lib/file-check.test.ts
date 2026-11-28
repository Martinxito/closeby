import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_MODELS, MAX_CHECK_BYTES, buildRequest, checkFile, isCheckable, modelList, parseResponse, sha256Hex } from './file-check';

const file = {
  title: 'Guía de cálculo',
  description: 'PDF con 20 ejercicios resueltos',
  fileName: 'guia.pdf',
  fileType: 'application/pdf',
  bytes: new TextEncoder().encode('%PDF-1.7 fake'),
};

function geminiAnswer(json: unknown): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('isCheckable', () => {
  it('accepts supported types up to the inline limit', () => {
    expect(isCheckable('application/pdf', 1)).toBe(true);
    expect(isCheckable('audio/mpeg', MAX_CHECK_BYTES)).toBe(true);
    expect(isCheckable('text/plain; charset=utf-8', 10)).toBe(true);
  });

  it('skips unsupported, empty and large files', () => {
    expect(isCheckable('application/zip', 10)).toBe(false);
    expect(isCheckable('application/pdf', 0)).toBe(false);
    expect(isCheckable('application/pdf', MAX_CHECK_BYTES + 1)).toBe(false);
  });
});

describe('buildRequest', () => {
  it('sends the listing as JSON data and the file inline', () => {
    const body = buildRequest(file) as { contents: { parts: ({ text?: string; inlineData?: { mimeType: string; data: string } })[] }[] };
    const [listing, inline] = body.contents[0].parts;
    expect(listing.text).toContain(JSON.stringify({ title: file.title, description: file.description, fileName: file.fileName }));
    expect(inline.inlineData).toEqual({ mimeType: 'application/pdf', data: Buffer.from(file.bytes).toString('base64') });
  });
});

describe('parseResponse', () => {
  it('reads a valid verdict and tidies the summary', () => {
    expect(parseResponse({ candidates: [{ content: { parts: [{ text: '{"verdict":"matches","summary":"  Es un PDF\\n de 3 páginas. "}' }] } }] })).toEqual({
      verdict: 'matches',
      summary: 'Es un PDF de 3 páginas.',
    });
  });

  it('cuts long summaries', () => {
    const result = parseResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: 'partial', summary: 'a'.repeat(500) }) }] } }] });
    expect(result?.summary.length).toBe(300);
    expect(result?.summary.endsWith('…')).toBe(true);
  });

  it.each([
    null,
    {},
    { candidates: [] },
    { candidates: [{ content: { parts: [{ text: 'not json' }] } }] },
    { candidates: [{ content: { parts: [{ text: '{"verdict":"great","summary":"x"}' }] } }] },
    { candidates: [{ content: { parts: [{ text: '{"verdict":"matches","summary":"   "}' }] } }] },
  ])('returns null for an unusable answer (%#)', (body) => {
    expect(parseResponse(body)).toBeNull();
  });
});

describe('checkFile', () => {
  it('asks Gemini and ties the note to the file hash', async () => {
    const fetchImpl = vi.fn(async () => geminiAnswer({ verdict: 'mismatch', summary: 'Es una imagen, no un PDF.' }));
    const check = await checkFile(file, { apiKey: 'test-key', fetchImpl, now: () => new Date('2026-11-28T21:00:00Z') });

    expect(check).toEqual({
      verdict: 'mismatch',
      summary: 'Es una imagen, no un PDF.',
      content_hash: sha256Hex(file.bytes),
      model: 'gemini-flash-lite-latest',
      checked_at: '2026-11-28T21:00:00.000Z',
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
  });

  it('does not call Gemini for files it cannot check', async () => {
    const fetchImpl = vi.fn();
    expect(await checkFile({ ...file, fileType: 'application/zip' }, { apiKey: 'k', fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('falls back to the next model when one is overloaded or times out', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('high demand', { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))
      .mockResolvedValueOnce(geminiAnswer({ verdict: 'matches', summary: 'Es la guía prometida.' }));
    const check = await checkFile(file, { apiKey: 'k', model: 'a, b, c', fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(check?.model).toBe('c');
  });

  it('throws when every model failed, so the caller can log it', async () => {
    const fetchImpl = vi.fn(async () => new Response('quota', { status: 429 }));
    await expect(checkFile(file, { apiKey: 'k', fetchImpl })).rejects.toThrow('Every Gemini model failed');
    expect(fetchImpl).toHaveBeenCalledTimes(DEFAULT_MODELS.length);
  });

  it('stops at once on a non-transient error such as a bad key', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad key', { status: 400 }));
    await expect(checkFile(file, { apiKey: 'k', fetchImpl })).rejects.toThrow('Gemini answered 400');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('modelList', () => {
  it('reads a comma-separated setting or falls back to the defaults', () => {
    expect(modelList(' x ,y,, ')).toEqual(['x', 'y']);
    expect(modelList(undefined)).toEqual(DEFAULT_MODELS);
    expect(modelList('')).toEqual(DEFAULT_MODELS);
  });
});
