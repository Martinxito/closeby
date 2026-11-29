'use server';

// Server half of the demo login: makes a throwaway guest with a real Devnet keypair and a
// signed session token (docs/decisions/0012-demo-login.md).
//
// The keypair is real, so a guest is a full user: our server's fee payer pays for them,
// they hold test USDC, and the browser signs real Devnet transactions with it, exactly as
// a Privy embedded wallet would. Nothing about the escrow knows the difference.
//
// It lives only in that browser. It is a Devnet test key and never touches real money.

import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { randomInt } from 'node:crypto';
import { signDemoToken } from '../auth/demo-token';
import { demoLoginEnabled } from '../auth/server';

export type DemoSession = { address: string; secretKey: string; token: string; label: string };

/**
 * Whether this server offers the demo login. The browser asks instead of reading its own
 * `NEXT_PUBLIC_` copy, so there is only one variable and no pair that can fall out of step.
 * A pair that silently disagreed is what broke the login this one replaces (decision 0011).
 */
export async function isDemoLoginEnabled(): Promise<boolean> {
  return demoLoginEnabled();
}

/**
 * Creates a guest called `name`, with a number after it so two people called Diego at the
 * same table are still two different users. Throws with a message written for the screen:
 * the provider catches it and shows it (nothing here may fail in silence).
 */
export async function startDemoSession(name: string): Promise<DemoSession> {
  if (!demoLoginEnabled()) {
    throw new Error('El ingreso de invitados no está activo en este servidor.');
  }

  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!clean) throw new Error('Escribe un nombre para entrar.');

  const keypair = Keypair.generate();
  return {
    address: keypair.publicKey.toBase58(),
    secretKey: bs58.encode(keypair.secretKey),
    token: signDemoToken(keypair.publicKey.toBase58()),
    // randomInt, not Math.random: the number is what tells two guests apart on a shared
    // screen, so it should not be guessable from the one before it.
    label: `${clean} #${randomInt(1000, 10000)}`,
  };
}
