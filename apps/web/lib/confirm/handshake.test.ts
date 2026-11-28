// The one check that cannot be skipped from a browser: no release without the two-handed
// hold (docs/decisions/0006-every-deal-closes-together.md). Storage is faked here so the
// rule itself is what is under test, not Supabase.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EscrowError } from '../escrow/types';

const stored: { row: Record<string, unknown> | null; error: { message: string } | null } = { row: null, error: null };

vi.mock('../supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: stored.row, error: stored.error }) }),
      }),
    }),
  }),
}));

const { requireHandshake } = await import('./session');

function session(status: string) {
  return {
    buyer_pressed_at: null,
    buyer_seen_at: null,
    seller_pressed_at: null,
    seller_seen_at: null,
    status,
    confirmed_at: status === 'confirmed' ? new Date(1_700_000_000_000).toISOString() : null,
    version: 3,
  };
}

async function refusal(dealId = '1'): Promise<EscrowError> {
  try {
    await requireHandshake(dealId);
  } catch (err) {
    return err as EscrowError;
  }
  throw new Error('Expected the release to be refused');
}

beforeEach(() => {
  stored.row = null;
  stored.error = null;
});

describe('releasing the money', () => {
  it('is refused when the two never held the button', async () => {
    const err = await refusal();
    expect(err).toBeInstanceOf(EscrowError);
    expect(err.code).toBe('HandshakeMissing');
  });

  it('is refused while they are still holding', async () => {
    stored.row = session('holding');
    expect((await refusal()).code).toBe('HandshakeMissing');
  });

  it('is refused when they started and let go', async () => {
    stored.row = session('idle');
    expect((await refusal()).code).toBe('HandshakeMissing');
  });

  it('goes through once the three seconds happened', async () => {
    stored.row = session('confirmed');
    await expect(requireHandshake('1')).resolves.toBeUndefined();
  });

  it('is refused, not allowed, when the database cannot answer', async () => {
    // A missing table or a dropped connection must never read as "go ahead". This is also
    // what happens if migration 0005 was never run.
    stored.error = { message: 'relation "public.confirm_sessions" does not exist' };
    await expect(requireHandshake('1')).rejects.toThrow();
  });
});
