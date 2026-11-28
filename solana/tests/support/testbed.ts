// Shared setup and helpers for the escrow tests.
//
// Like in production, users hold no SOL: a separate fee payer (our server) pays every
// fee and rent, and the seller and buyer only sign as themselves. Windows are a few
// seconds so the deadline cases run quickly.

import * as anchor from '@anchor-lang/core';
import { BN, Program } from '@anchor-lang/core';
import {
  createAssociatedTokenAccount,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  mintTo,
} from '@solana/spl-token';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  sendAndConfirmTransaction,
  Transaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import { randomBytes } from 'node:crypto';
import { assert } from 'chai';
import type { ClosebyEscrow } from '../../target/types/closeby_escrow';

export const CLAIM_SECS = 5;
export const REVIEW_SECS = 5;
/** In-person: refund opens this long after the meeting (Devnet uses 3600). */
export const GRACE_SECS = 5;
/** In-person: the seller has this long to accept (capped at the meeting time). */
export const ACCEPT_SECS = 3600;
export const WAIT_PAST_WINDOW_MS = (CLAIM_SECS + 3) * 1000;
export const PRICE = new BN(315_789); // ≈ $300.000 CLP at 950 CLP per USDC, 6 decimals
export const FILE_HASH = Array.from(randomBytes(32));
export const ZERO_HASH = new Array<number>(32).fill(0);
/** SHA-256 of the meeting place; the place itself stays off-chain. */
export const PLACE_HASH = Array.from(randomBytes(32));
const BPF_UPGRADEABLE_LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');

export type OrderRef = { order: PublicKey; vault: PublicKey };
type Builder = { transaction(): Promise<Transaction> };

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const randomOrderId = () => new BN(randomBytes(8), 'le');

/** Expects the promise to fail for any reason (where the runtime, not our code, rejects it). */
export async function expectFailure(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    return;
  }
  assert.fail('expected the transaction to fail');
}

function confirmedProvider(): anchor.AnchorProvider {
  const env = anchor.AnchorProvider.env();
  const connection = new Connection(env.connection.rpcEndpoint, 'confirmed');
  return new anchor.AnchorProvider(connection, env.wallet, { commitment: 'confirmed', preflightCommitment: 'confirmed' });
}

/**
 * One shared testbed for every test file: they run on the same local validator, and the
 * program has a single config (one mint), so they must share mint and accounts.
 */
export class Testbed {
  // Everything at "confirmed": "processed" blockhashes can be rejected by a young validator.
  readonly provider = confirmedProvider();
  readonly program: Program<ClosebyEscrow>;
  readonly connection = this.provider.connection;
  readonly admin = (this.provider.wallet as anchor.Wallet).payer;

  readonly feePayer = Keypair.generate();
  readonly seller = Keypair.generate();
  readonly buyer = Keypair.generate();
  readonly stranger = Keypair.generate();

  // Set by setup().
  mint!: PublicKey;
  otherMint!: PublicKey;
  buyerToken!: PublicKey;
  sellerToken!: PublicKey;
  strangerToken!: PublicKey;

  readonly configPda: PublicKey;
  readonly programData: PublicKey;

  constructor() {
    anchor.setProvider(this.provider);
    this.program = anchor.workspace.ClosebyEscrow as Program<ClosebyEscrow>;
    [this.configPda] = PublicKey.findProgramAddressSync([Buffer.from('config')], this.program.programId);
    [this.programData] = PublicKey.findProgramAddressSync([this.program.programId.toBuffer()], BPF_UPGRADEABLE_LOADER);
  }

  private ready: Promise<void> | null = null;

  /** Only the admin and our fee payer get SOL. Seller, buyer and stranger have none. Runs once. */
  setup = () => (this.ready ??= this.prepare());

  private async prepare(): Promise<void> {
    // A fresh local validator rejects early transactions with "Blockhash not found".
    // Wait until it has some history, like Anchor's own test runner does.
    while ((await this.connection.getBlockHeight('confirmed')) < 25) await sleep(400);

    const sig = await this.connection.requestAirdrop(this.feePayer.publicKey, 10 * LAMPORTS_PER_SOL);
    await this.connection.confirmTransaction(sig, 'confirmed');

    this.mint = await createMint(this.connection, this.admin, this.admin.publicKey, null, 6);
    this.otherMint = await createMint(this.connection, this.admin, this.admin.publicKey, null, 6);

    // The web creates these with the idempotent ATA instruction, paid by our fee payer.
    this.buyerToken = await createAssociatedTokenAccount(this.connection, this.feePayer, this.mint, this.buyer.publicKey);
    this.sellerToken = await createAssociatedTokenAccount(this.connection, this.feePayer, this.mint, this.seller.publicKey);
    this.strangerToken = await createAssociatedTokenAccount(this.connection, this.feePayer, this.mint, this.stranger.publicKey);
    await mintTo(this.connection, this.admin, this.mint, this.buyerToken, this.admin, 100_000_000_000); // 100.000 test USDC
  }

  // --- Sending and checking -------------------------------------------------

  /** Sends a transaction paid by our fee payer, signed by the given users. */
  send = async (builder: Builder, signers: Keypair[]): Promise<string> => {
    const tx = await builder.transaction();
    return this.sendTransaction(tx, signers);
  };

  /** Same as `send`, for instructions built by the client in solana/client/. */
  sendInstructions = async (instructions: TransactionInstruction[], signers: Keypair[]): Promise<string> =>
    this.sendTransaction(new Transaction().add(...instructions), signers);

  private async sendTransaction(tx: Transaction, signers: Keypair[]): Promise<string> {
    tx.feePayer = this.feePayer.publicKey;
    return sendAndConfirmTransaction(this.connection, tx, [this.feePayer, ...signers], { commitment: 'confirmed' });
  }

  /** Expects the transaction to fail with this program error code (or log text). */
  expectError = async (promise: Promise<unknown>, code: string): Promise<void> => {
    try {
      await promise;
    } catch (err: any) {
      const logs: string[] = err.logs ?? (typeof err.getLogs === 'function' ? await err.getLogs(this.connection) : []);
      const text = `${err.message ?? err}\n${(logs ?? []).join('\n')}`;
      assert.include(text, code, `expected ${code}, got:\n${text}`);
      return;
    }
    assert.fail(`expected the transaction to fail with ${code}`);
  };

  balance = async (account: PublicKey) => Number((await getAccount(this.connection, account, 'confirmed')).amount);
  fetchOrder = (order: PublicKey) => this.program.account.order.fetch(order, 'confirmed');
  fetchConfig = () => this.program.account.config.fetch(this.configPda, 'confirmed');

  orderAddresses = (sellerKey: PublicKey, orderId: BN, orderMint = this.mint): OrderRef => {
    const [order] = PublicKey.findProgramAddressSync(
      [Buffer.from('order'), sellerKey.toBuffer(), orderId.toArrayLike(Buffer, 'le', 8)],
      this.program.programId,
    );
    return { order, vault: getAssociatedTokenAddressSync(orderMint, order, true) };
  };

  // --- Instruction builders -------------------------------------------------

  initConfigTx = (who: Keypair) =>
    this.program.methods
      .initConfig(new BN(ACCEPT_SECS), new BN(GRACE_SECS), new BN(CLAIM_SECS), new BN(REVIEW_SECS))
      .accountsPartial({
        admin: who.publicKey,
        config: this.configPda,
        usdcMint: this.mint,
        program: this.program.programId,
        programData: this.programData,
      });

  createOrderTx = (orderId: BN, opts: { amount?: BN; kind?: 'digital' | 'physical'; hash?: number[]; mint?: PublicKey } = {}) => {
    const mint = opts.mint ?? this.mint;
    const { order, vault } = this.orderAddresses(this.seller.publicKey, orderId, mint);
    const kind = opts.kind === 'physical' ? { physical: {} } : { digital: {} };
    return this.program.methods
      .createOrder(orderId, opts.amount ?? PRICE, kind, opts.hash ?? FILE_HASH)
      .accountsPartial({ payer: this.feePayer.publicKey, seller: this.seller.publicKey, config: this.configPda, mint, order, vault });
  };

  fundTx = (o: OrderRef, who = this.buyer, from = this.buyerToken) =>
    this.program.methods
      .fund()
      .accountsPartial({ buyer: who.publicKey, config: this.configPda, order: o.order, mint: this.mint, buyerToken: from, vault: o.vault });

  openTx = (o: OrderRef, who = this.buyer) =>
    this.program.methods.openDelivery().accountsPartial({ buyer: who.publicKey, config: this.configPda, order: o.order });

  cancelTx = (o: OrderRef, who = this.buyer, to = this.buyerToken) =>
    this.program.methods.buyerCancel().accountsPartial(this.vaultAccounts(o, who, { buyerToken: to }));

  refundTx = (o: OrderRef, who = this.stranger, to = this.buyerToken) =>
    this.program.methods.refundAfterDeadline().accountsPartial(this.vaultAccounts(o, who, { buyerToken: to }));

  /**
   * Closing the deal takes both signatures (decision 0009), so this one names the two
   * sides instead of a single caller. Send it with `[buyer, seller]`.
   */
  confirmTx = (o: OrderRef, buyer = this.buyer, seller = this.seller, to = this.sellerToken) =>
    this.program.methods
      .confirmHandover()
      .accountsPartial({ buyer: buyer.publicKey, seller: seller.publicKey, order: o.order, mint: this.mint, vault: o.vault, sellerToken: to });

  // In-person -----------------------------------------------------------------

  scheduleTx = (o: OrderRef, meetingTime: number, placeHash = PLACE_HASH, who = this.buyer, from = this.buyerToken) =>
    this.program.methods
      .fundAndSchedule(new BN(meetingTime), placeHash)
      .accountsPartial({ buyer: who.publicKey, config: this.configPda, order: o.order, mint: this.mint, buyerToken: from, vault: o.vault });

  acceptTx = (o: OrderRef, who = this.seller) =>
    this.program.methods.acceptMeeting().accountsPartial({ seller: who.publicKey, config: this.configPda, order: o.order });

  declineTx = (o: OrderRef, who = this.seller, to = this.buyerToken) =>
    this.program.methods.declineMeeting().accountsPartial(this.vaultAccounts(o, who, { buyerToken: to }));

  refundUnacceptedTx = (o: OrderRef, who = this.stranger, to = this.buyerToken) =>
    this.program.methods.refundUnaccepted().accountsPartial(this.vaultAccounts(o, who, { buyerToken: to }));

  rejectTx = (o: OrderRef, who = this.buyer, to = this.buyerToken) =>
    this.program.methods.rejectAtMeeting().accountsPartial(this.vaultAccounts(o, who, { buyerToken: to }));

  sellerCancelTx = (o: OrderRef, who = this.seller, to = this.buyerToken) =>
    this.program.methods.sellerCancel().accountsPartial(this.vaultAccounts(o, who, { buyerToken: to }));

  private vaultAccounts<T extends object>(o: OrderRef, who: Keypair, destination: T) {
    return { caller: who.publicKey, order: o.order, mint: this.mint, vault: o.vault, ...destination };
  }

  // --- Orders in a given state ----------------------------------------------

  createOrder = async (): Promise<OrderRef> => {
    const orderId = randomOrderId();
    await this.send(this.createOrderTx(orderId), [this.seller]);
    return this.orderAddresses(this.seller.publicKey, orderId);
  };

  funded = async (): Promise<OrderRef> => {
    const o = await this.createOrder();
    await this.send(this.fundTx(o), [this.buyer]);
    return o;
  };

  /** An in-person order (no file hash). */
  createPhysical = async (): Promise<OrderRef> => {
    const orderId = randomOrderId();
    await this.send(this.createOrderTx(orderId, { kind: 'physical', hash: ZERO_HASH }), [this.seller]);
    return this.orderAddresses(this.seller.publicKey, orderId);
  };

  /** In-person: paid, meeting proposed `inSecs` from now (default: in one hour). */
  proposed = async (inSecs = 3600): Promise<OrderRef & { meetingTime: number }> => {
    const o = await this.createPhysical();
    const meetingTime = (await this.chainNow()) + inSecs;
    await this.send(this.scheduleTx(o, meetingTime), [this.buyer]);
    return { ...o, meetingTime };
  };

  /** In-person: meeting accepted by the seller. */
  scheduled = async (inSecs = 3600): Promise<OrderRef & { meetingTime: number }> => {
    const o = await this.proposed(inSecs);
    await this.send(this.acceptTx(o), [this.seller]);
    return o;
  };

  /** The validator's clock (unix seconds), which the program compares deadlines against. */
  chainNow = async (): Promise<number> => {
    const slot = await this.connection.getSlot('confirmed');
    return (await this.connection.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
  };

  delivered = async (): Promise<OrderRef> => {
    const o = await this.funded();
    await this.send(this.openTx(o), [this.buyer]);
    return o;
  };
}

export const testbed = new Testbed();
