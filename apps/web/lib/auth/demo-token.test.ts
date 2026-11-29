// A guest is a real user to the rest of the app: their token is what the server trusts for
// downloads, escrow actions and the seller's own list. So it has to be unforgeable from a
// browser, which is the whole reason it is signed rather than just carried.
import { beforeAll, describe, expect, it } from 'vitest';
import { signDemoToken, verifyDemoToken } from './demo-token';

const ADDRESS = 'B'.repeat(44);

beforeAll(() => {
  process.env.DEMO_AUTH_SECRET = 'test-secret';
});

describe('demo session tokens', () => {
  it('round-trips a signed token', () => {
    expect(verifyDemoToken(signDemoToken(ADDRESS))).toBe(ADDRESS);
  });

  it('rejects a bare address (addresses are public, they prove nothing)', () => {
    // Anyone can read a seller's address off the chain. Letting one in as proof of identity
    // would let anyone download what that person bought.
    expect(verifyDemoToken(ADDRESS)).toBeNull();
  });

  it('rejects a token whose address was swapped', () => {
    const [, mac] = signDemoToken(ADDRESS).split('.');
    expect(verifyDemoToken(`${'S'.repeat(44)}.${mac}`)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const token = signDemoToken(ADDRESS);
    process.env.DEMO_AUTH_SECRET = 'other-secret';
    expect(verifyDemoToken(token)).toBeNull();
    process.env.DEMO_AUTH_SECRET = 'test-secret';
  });

  it('rejects anything that is not a token at all', () => {
    expect(verifyDemoToken('')).toBeNull();
    expect(verifyDemoToken('.')).toBeNull();
    expect(verifyDemoToken(`.${'x'.repeat(43)}`)).toBeNull();
  });
});
