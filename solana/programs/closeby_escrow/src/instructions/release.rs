//! Money to the seller. One way in: `confirm_handover`, signed by both sides at once
//! (docs/decisions/0007-release-takes-both-signatures.md).
//!
//! The program cannot see two thumbs on two screens. The two signatures on one
//! transaction are that gesture, and they are the only thing that moves the vault to the
//! seller. There is no deadline that pays them instead: if one side never signs, the money
//! stays in the vault. That was decided knowingly; the cost is written down in the decision.
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::ORDER_SEED;
use crate::errors::EscrowError;
use crate::events::OrderReleased;
use crate::rules::{pay_out, require_buyer, require_seller, require_status};
use crate::state::{Order, OrderKind, OrderStatus};

#[derive(Accounts)]
pub struct ConfirmHandover<'info> {
    /// Both sides sign the same transaction. Neither can close the deal without the other,
    /// and no server stands between them: this is checked here, on-chain.
    pub buyer: Signer<'info>,
    pub seller: Signer<'info>,

    #[account(
        mut,
        seeds = [ORDER_SEED, order.seller.as_ref(), &order.order_id.to_le_bytes()],
        bump = order.bump
    )]
    pub order: Account<'info, Order>,

    #[account(address = order.mint @ EscrowError::WrongMint)]
    pub mint: Account<'info, Mint>,

    #[account(mut, associated_token::mint = mint, associated_token::authority = order)]
    pub vault: Account<'info, TokenAccount>,

    /// Must belong to the recorded seller: a signature cannot redirect the payment.
    #[account(
        mut,
        constraint = seller_token.owner == order.seller @ EscrowError::WrongTokenAccount,
        constraint = seller_token.mint == mint.key() @ EscrowError::WrongTokenAccount
    )]
    pub seller_token: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_confirm_handover(ctx: Context<ConfirmHandover>) -> Result<()> {
    let accounts = ctx.accounts;
    let order = &accounts.order;

    // Digital: after unlocking the file. In-person: once the seller accepted the meeting.
    let expected = match order.kind {
        OrderKind::Digital => OrderStatus::Delivered,
        OrderKind::Physical => OrderStatus::Scheduled,
    };
    require_status(order, expected)?;
    // Same order as apps/web/lib/escrow/rules.ts, so both report the same mistake first.
    require_buyer(order, &accounts.buyer.key())?;
    require_seller(order, &accounts.seller.key())?;

    pay_out(&accounts.order, &accounts.vault, &accounts.seller_token, &accounts.mint)?;

    let order = &mut accounts.order;
    order.status = OrderStatus::Released;
    emit!(OrderReleased { order: order.key(), seller: order.seller, amount: order.amount });
    Ok(())
}
