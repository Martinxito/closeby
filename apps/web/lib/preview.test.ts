import { describe, expect, it } from 'vitest';
import { MARK_EVERY_SECS, PREVIEW_SECONDS, encodeWav, markTimes, previewKind } from './preview';

async function bytes(blob: Blob): Promise<DataView> {
  return new DataView(await blob.arrayBuffer());
}

const text = (view: DataView, at: number, length: number) =>
  Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(at + i))).join('');

describe('the wav header', () => {
  it('describes exactly the samples that follow', async () => {
    const frames = 1000;
    const view = await bytes(encodeWav([new Float32Array(frames), new Float32Array(frames)], 44100));

    expect(text(view, 0, 4)).toBe('RIFF');
    expect(text(view, 8, 4)).toBe('WAVE');
    expect(text(view, 12, 4)).toBe('fmt ');
    expect(text(view, 36, 4)).toBe('data');

    expect(view.getUint16(22, true)).toBe(2); // channels
    expect(view.getUint32(24, true)).toBe(44100); // sample rate
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(view.getUint32(28, true)).toBe(44100 * 2 * 2); // bytes per second
    expect(view.getUint16(32, true)).toBe(4); // bytes per frame

    // The two sizes in the header are the ones a player trusts to find the end.
    expect(view.getUint32(40, true)).toBe(frames * 2 * 2);
    expect(view.getUint32(4, true)).toBe(36 + frames * 2 * 2);
    expect(view.byteLength).toBe(44 + frames * 2 * 2);
  });

  it('writes the channels interleaved, left first', async () => {
    const view = await bytes(encodeWav([Float32Array.from([1, 0]), Float32Array.from([-1, 0])], 44100));
    expect(view.getInt16(44, true)).toBe(0x7fff); // left, full scale
    expect(view.getInt16(46, true)).toBe(-0x7fff); // right, full scale
  });

  it('clips instead of wrapping when the mark pushes a loud passage over', async () => {
    // Without clamping, 1.5 would wrap around to a loud crack in the opposite direction.
    const view = await bytes(encodeWav([Float32Array.from([1.5, -1.5])], 44100));
    expect(view.getInt16(44, true)).toBe(0x7fff);
    expect(view.getInt16(46, true)).toBe(-0x7fff);
  });

  it('handles mono and an empty clip without lying about the size', async () => {
    const mono = await bytes(encodeWav([Float32Array.from([0.5])], 22050));
    expect(mono.getUint16(22, true)).toBe(1);
    expect(mono.getUint32(24, true)).toBe(22050);
    expect(mono.getUint32(40, true)).toBe(2);

    const empty = await bytes(encodeWav([new Float32Array(0)], 44100));
    expect(empty.getUint32(40, true)).toBe(0);
    expect(empty.byteLength).toBe(44);
  });
});

describe('where the mark lands', () => {
  it('starts early and repeats, so no clean stretch is worth stealing', () => {
    const times = markTimes(PREVIEW_SECONDS);
    expect(times[0]).toBeLessThan(2);
    expect(times.length).toBeGreaterThan(1);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBe(MARK_EVERY_SECS);
    expect(Math.max(...times)).toBeLessThan(PREVIEW_SECONDS);
  });

  it('still marks a clip too short for the usual spacing', () => {
    expect(markTimes(0.5)).toEqual([0]);
  });
});

describe('what can have a preview', () => {
  it('covers the three kinds we can build from, and nothing else', () => {
    expect(previewKind('image/png')).toBe('image');
    expect(previewKind('audio/mpeg')).toBe('audio');
    expect(previewKind('video/quicktime')).toBe('video');
    expect(previewKind('application/pdf')).toBeNull();
    expect(previewKind('application/zip')).toBeNull();
  });
});
