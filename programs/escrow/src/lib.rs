//! Potted escrow.
//!
//! One `Challenge` account per challenge, with a USDC vault it controls.
//! Fans pledge into the vault. The verifier key reports the result once:
//! success pays the whole pot to the streamer, failure makes every pledge
//! refundable. If no result arrives by `settle_by`, anyone can trigger the
//! refunds, so fans never depend on our servers to get their money back.
//!
//! A challenge can also name shares for a collab guest or a cause, fixed
//! before anyone pledges. The program pays those shares itself, straight
//! from the vault, so no one has to be trusted to pass them on.
//!
//! Fan requests follow a different rule: the money is for taking the idea
//! on, so it pays when the attempt starts, whatever the result. Each request
//! has its own vault. Once the streamer takes it on, it is tied to the
//! challenge they opened for it and can only be paid once that challenge is
//! locked. A pass, or no answer by `expires_at`, returns every backer's money,
//! and after `expires_at` anyone can trigger those returns.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("2XGLRNEBZeU3zQ8aasikUti1j9B63JW1kxUcvG5MujbV");

/// Longest evidence reference stored on-chain (a game id or a short URL).
pub const MAX_EVIDENCE_LEN: usize = 96;
/// The verifier gets at most this long after the deadline to report.
pub const MAX_SETTLE_WINDOW_SECS: i64 = 7 * 24 * 60 * 60;
/// The most of a pot that can go to the streamer when the attempt starts.
/// The rest is paid only on success, and refunded on a miss.
pub const MAX_UPFRONT_PCT: u8 = 50;
/** At most this many shares besides the host's. */
pub const MAX_SHARES: usize = 4;
/** Shares can add up to this much at most, so the host always keeps some. */
pub const MAX_SHARES_PCT: u16 = 90;
/// A request can wait at most this long for the streamer's answer.
pub const MAX_REQUEST_SECS: i64 = 7 * 24 * 60 * 60;

#[program]
pub mod escrow {
    use super::*;

    /// Opens a challenge and its vault. `condition_hash` commits to the
    /// exact condition text so it cannot be changed after fans pledge.
    pub fn create_challenge(
        ctx: Context<CreateChallenge>,
        id: u64,
        verifier_kind: u8,
        condition_hash: [u8; 32],
        deadline: i64,
        settle_by: i64,
        pledge_cap: u64,
        upfront_pct: u8,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(deadline > now, EscrowError::DeadlineInPast);
        require!(
            settle_by >= deadline && settle_by - deadline <= MAX_SETTLE_WINDOW_SECS,
            EscrowError::BadSettleWindow
        );
        require!(pledge_cap > 0, EscrowError::ZeroAmount);
        require!(upfront_pct <= MAX_UPFRONT_PCT, EscrowError::UpfrontTooHigh);

        let challenge = &mut ctx.accounts.challenge;
        challenge.streamer = ctx.accounts.streamer.key();
        challenge.verifier = ctx.accounts.verifier.key();
        challenge.mint = ctx.accounts.mint.key();
        challenge.id = id;
        challenge.verifier_kind = verifier_kind;
        challenge.condition_hash = condition_hash;
        challenge.deadline = deadline;
        challenge.settle_by = settle_by;
        challenge.pledge_cap = pledge_cap;
        challenge.upfront_pct = upfront_pct;
        challenge.upfront_paid = 0;
        challenge.total_pledged = 0;
        challenge.total_refunded = 0;
        challenge.status = Status::Open;
        challenge.evidence_hash = [0; 32];
        challenge.evidence_ref = String::new();
        challenge.bump = ctx.bumps.challenge;
        challenge.vault_bump = ctx.bumps.vault;

        emit!(ChallengeCreated {
            challenge: challenge.key(),
            streamer: challenge.streamer,
            id,
            deadline,
            settle_by,
        });
        Ok(())
    }

    /// Fixes who else is paid, and what whole percent each gets, before any
    /// fan pledges. Only the streamer can set them, and only once.
    pub fn set_splits(ctx: Context<SetSplits>, shares: Vec<Share>) -> Result<()> {
        let challenge = &ctx.accounts.challenge;
        require!(challenge.status == Status::Open, EscrowError::NotOpen);
        require!(challenge.total_pledged == 0, EscrowError::SplitsAfterPledges);
        require!(!shares.is_empty() && shares.len() <= MAX_SHARES, EscrowError::BadSplits);
        let mut total: u16 = 0;
        for share in &shares {
            require!(share.pct >= 1 && share.pct <= 99, EscrowError::BadSplits);
            require!(share.wallet != challenge.streamer, EscrowError::BadSplits);
            total += share.pct as u16;
        }
        require!(total <= MAX_SHARES_PCT, EscrowError::BadSplits);

        let splits = &mut ctx.accounts.splits;
        splits.challenge = challenge.key();
        splits.shares = shares.clone();
        splits.bump = ctx.bumps.splits;
        emit!(SplitsSet { challenge: challenge.key(), shares });
        Ok(())
    }

    /// Moves `amount` from the fan into the vault. A fan can pledge more
    /// than once, up to the per-fan cap.
    pub fn pledge(ctx: Context<PledgeFunds>, amount: u64) -> Result<()> {
        require!(amount > 0, EscrowError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let challenge = &mut ctx.accounts.challenge;
        require!(challenge.status == Status::Open, EscrowError::NotOpen);
        require!(now < challenge.deadline, EscrowError::DeadlinePassed);

        let pledge = &mut ctx.accounts.pledge;
        let new_amount = pledge
            .amount
            .checked_add(amount)
            .ok_or(EscrowError::Overflow)?;
        require!(new_amount <= challenge.pledge_cap, EscrowError::OverPledgeCap);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.fan_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.fan.to_account_info(),
                },
            ),
            amount,
        )?;

        pledge.challenge = challenge.key();
        pledge.fan = ctx.accounts.fan.key();
        pledge.amount = new_amount;
        pledge.refunded = false;
        pledge.bump = ctx.bumps.pledge;
        challenge.total_pledged = challenge
            .total_pledged
            .checked_add(amount)
            .ok_or(EscrowError::Overflow)?;

        emit!(Pledged {
            challenge: challenge.key(),
            fan: pledge.fan,
            amount,
            total_pledged: challenge.total_pledged,
        });
        Ok(())
    }

    /// Closes pledging when the attempt starts. The streamer or the
    /// verifier can call it.
    pub fn lock<'info>(ctx: Context<'_, '_, '_, 'info, LockChallenge<'info>>) -> Result<()> {
        let authority = ctx.accounts.authority.key();
        let (upfront, streamer, id, bump) = {
            let challenge = &mut ctx.accounts.challenge;
            require!(
                authority == challenge.streamer || authority == challenge.verifier,
                EscrowError::Unauthorized
            );
            require!(challenge.status == Status::Open, EscrowError::NotOpen);
            challenge.status = Status::Locked;
            // Starting the attempt releases the up-front share, rounded down.
            let upfront = ((challenge.total_pledged as u128)
                .checked_mul(challenge.upfront_pct as u128)
                .ok_or(EscrowError::Overflow)?
                / 100) as u64;
            challenge.upfront_paid = upfront;
            (upfront, challenge.streamer, challenge.id, challenge.bump)
        };

        if upfront > 0 {
            let id_bytes = id.to_le_bytes();
            let seeds: &[&[u8]] = &[b"challenge", streamer.as_ref(), &id_bytes, &[bump]];
            pay_out(
                upfront,
                &ctx.accounts.splits,
                ctx.remaining_accounts,
                &ctx.accounts.challenge,
                &ctx.accounts.vault,
                &ctx.accounts.streamer_token,
                &ctx.accounts.token_program,
                seeds,
            )?;
        }

        let challenge = &ctx.accounts.challenge;
        emit!(Locked {
            challenge: challenge.key(),
            total_pledged: challenge.total_pledged,
            upfront_paid: upfront,
        });
        Ok(())
    }

    pub fn cancel(ctx: Context<CancelChallenge>) -> Result<()> {
        let challenge = &mut ctx.accounts.challenge;
        require!(
            challenge.status == Status::Open || challenge.status == Status::Locked,
            EscrowError::AlreadySettled
        );
        challenge.status = Status::Failed;
        emit!(Cancelled {
            challenge: challenge.key(),
            total_pledged: challenge.total_pledged,
        });
        Ok(())
    }

    pub fn settle<'info>(
        ctx: Context<'_, '_, '_, 'info, Settle<'info>>,
        success: bool,
        evidence_ref: String,
        evidence_hash: [u8; 32],
    ) -> Result<()> {
        require!(
            evidence_ref.len() <= MAX_EVIDENCE_LEN,
            EscrowError::EvidenceTooLong
        );
        let now = Clock::get()?.unix_timestamp;
        let challenge = &ctx.accounts.challenge;
        require!(
            challenge.status == Status::Open || challenge.status == Status::Locked,
            EscrowError::AlreadySettled
        );
        require!(now <= challenge.settle_by, EscrowError::SettleWindowClosed);

        let paid_out = if success {
            let amount = ctx.accounts.vault.amount;
            let id_bytes = challenge.id.to_le_bytes();
            let seeds: &[&[u8]] = &[
                b"challenge",
                challenge.streamer.as_ref(),
                &id_bytes,
                &[challenge.bump],
            ];
            pay_out(
                amount,
                &ctx.accounts.splits,
                ctx.remaining_accounts,
                &ctx.accounts.challenge,
                &ctx.accounts.vault,
                &ctx.accounts.streamer_token,
                &ctx.accounts.token_program,
                seeds,
            )?;
            amount
        } else {
            0
        };

        let challenge = &mut ctx.accounts.challenge;
        challenge.status = if success { Status::Paid } else { Status::Failed };
        challenge.evidence_ref = evidence_ref.clone();
        challenge.evidence_hash = evidence_hash;

        emit!(Settled {
            challenge: challenge.key(),
            success,
            paid_out,
            evidence_ref,
        });
        Ok(())
    }

    /// Returns one fan's pledge. Anyone can call this once the challenge
    /// has failed, or once `settle_by` has passed with no result.
    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let challenge = &ctx.accounts.challenge;
        let timed_out = challenge.status != Status::Paid && now > challenge.settle_by;
        require!(
            challenge.status == Status::Failed || timed_out,
            EscrowError::NotRefundable
        );
        let pledge = &ctx.accounts.pledge;
        require!(!pledge.refunded, EscrowError::AlreadyRefunded);
        require!(pledge.amount > 0, EscrowError::ZeroAmount);
        // If the up-front share went out, each fan keeps that share of their
        // pledge with the streamer, rounded up, so refunds can never ask the
        // vault for more than the rounded-down share left in it.
        let kept = if challenge.upfront_paid > 0 {
            ((pledge.amount as u128) * (challenge.upfront_pct as u128)).div_ceil(100) as u64
        } else {
            0
        };
        let amount = pledge.amount - kept;

        let id_bytes = challenge.id.to_le_bytes();
        let seeds: &[&[u8]] = &[
            b"challenge",
            challenge.streamer.as_ref(),
            &id_bytes,
            &[challenge.bump],
        ];
        if amount > 0 {
            token::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.vault.to_account_info(),
                        to: ctx.accounts.fan_token.to_account_info(),
                        authority: ctx.accounts.challenge.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
            )?;
        }

        let pledge = &mut ctx.accounts.pledge;
        pledge.refunded = true;
        let challenge = &mut ctx.accounts.challenge;
        challenge.total_refunded = challenge
            .total_refunded
            .checked_add(amount)
            .ok_or(EscrowError::Overflow)?;

        emit!(Refunded {
            challenge: challenge.key(),
            fan: pledge.fan,
            amount,
        });
        Ok(())
    }

    // --- Fan requests ------------------------------------------------------

    /// Opens a fan request for a streamer and its vault. Anyone can open
    /// one (the fan who posts it, through the app); it moves no money.
    pub fn create_request(ctx: Context<CreateRequest>, id: u64, expires_at: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            expires_at > now && expires_at - now <= MAX_REQUEST_SECS,
            EscrowError::BadRequestWindow
        );
        let request = &mut ctx.accounts.request;
        request.streamer = ctx.accounts.streamer.key();
        request.verifier = ctx.accounts.verifier.key();
        request.mint = ctx.accounts.mint.key();
        request.id = id;
        request.expires_at = expires_at;
        request.total = 0;
        request.status = RequestStatus::Open;
        request.challenge = Pubkey::default();
        request.bump = ctx.bumps.request;
        request.vault_bump = ctx.bumps.vault;
        emit!(RequestCreated {
            request: request.key(),
            streamer: request.streamer,
            id,
            expires_at,
        });
        Ok(())
    }

    /// Moves `amount` from a fan into the request's vault while the
    /// streamer has not answered yet.
    pub fn back_request(ctx: Context<BackRequest>, amount: u64) -> Result<()> {
        require!(amount > 0, EscrowError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let request = &mut ctx.accounts.request;
        require!(request.status == RequestStatus::Open, EscrowError::RequestClosed);
        require!(now < request.expires_at, EscrowError::RequestExpired);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.fan_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.fan.to_account_info(),
                },
            ),
            amount,
        )?;

        let backer = &mut ctx.accounts.backer;
        backer.request = request.key();
        backer.fan = ctx.accounts.fan.key();
        backer.amount = backer.amount.checked_add(amount).ok_or(EscrowError::Overflow)?;
        backer.refunded = false;
        backer.bump = ctx.bumps.backer;
        request.total = request.total.checked_add(amount).ok_or(EscrowError::Overflow)?;

        emit!(RequestBacked {
            request: request.key(),
            fan: backer.fan,
            amount,
            total: request.total,
        });
        Ok(())
    }

    /// The streamer takes the request on: it is tied to the challenge they
    /// opened for it, still taking pledges, and now waits until that
    /// challenge's `settle_by` for the attempt to start.
    pub fn accept_request(ctx: Context<AcceptRequest>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let authority = ctx.accounts.authority.key();
        let challenge = &ctx.accounts.challenge;
        let request = &mut ctx.accounts.request;
        require!(
            authority == request.streamer || authority == request.verifier,
            EscrowError::Unauthorized
        );
        require!(request.status == RequestStatus::Open, EscrowError::RequestClosed);
        require!(now <= request.expires_at, EscrowError::RequestExpired);
        require_keys_eq!(challenge.streamer, request.streamer, EscrowError::WrongChallenge);
        require_keys_eq!(challenge.mint, request.mint, EscrowError::WrongChallenge);
        require!(challenge.status == Status::Open, EscrowError::WrongChallenge);

        request.status = RequestStatus::Accepted;
        request.challenge = challenge.key();
        request.expires_at = challenge.settle_by;
        emit!(RequestAccepted {
            request: request.key(),
            challenge: challenge.key(),
            expires_at: request.expires_at,
        });
        Ok(())
    }

    /// Pays the whole request to the streamer once the attempt has started
    /// (its challenge is locked, or already paid out).
    pub fn pay_request(ctx: Context<PayRequest>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let authority = ctx.accounts.authority.key();
        let request = &ctx.accounts.request;
        require!(
            authority == request.streamer || authority == request.verifier,
            EscrowError::Unauthorized
        );
        require!(request.status == RequestStatus::Accepted, EscrowError::RequestClosed);
        require!(now <= request.expires_at, EscrowError::RequestExpired);
        let started = ctx.accounts.challenge.status;
        require!(
            started == Status::Locked || started == Status::Paid,
            EscrowError::NotStarted
        );

        let amount = ctx.accounts.vault.amount;
        let id_bytes = request.id.to_le_bytes();
        let seeds: &[&[u8]] = &[
            b"request",
            request.streamer.as_ref(),
            &id_bytes,
            &[request.bump],
        ];
        if amount > 0 {
            token::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.vault.to_account_info(),
                        to: ctx.accounts.streamer_token.to_account_info(),
                        authority: ctx.accounts.request.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
            )?;
        }

        let request = &mut ctx.accounts.request;
        request.status = RequestStatus::Paid;
        emit!(RequestPaid {
            request: request.key(),
            challenge: request.challenge,
            amount,
        });
        Ok(())
    }

    /// The streamer passes, or a taken-on request is never started: every
    /// backer's money becomes returnable. It can never pay the streamer.
    pub fn return_request(ctx: Context<ReturnRequest>) -> Result<()> {
        let authority = ctx.accounts.authority.key();
        let request = &mut ctx.accounts.request;
        require!(
            authority == request.streamer || authority == request.verifier,
            EscrowError::Unauthorized
        );
        require!(
            request.status == RequestStatus::Open || request.status == RequestStatus::Accepted,
            EscrowError::RequestClosed
        );
        request.status = RequestStatus::Returned;
        emit!(RequestReturned {
            request: request.key(),
            total: request.total,
        });
        Ok(())
    }

    /// Returns one backer's money. Anyone can call this once the request
    /// was returned, or once `expires_at` has passed without it being paid.
    pub fn refund_backing(ctx: Context<RefundBacking>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let request = &ctx.accounts.request;
        let timed_out = request.status != RequestStatus::Paid && now > request.expires_at;
        require!(
            request.status == RequestStatus::Returned || timed_out,
            EscrowError::NotRefundable
        );
        let backer = &ctx.accounts.backer;
        require!(!backer.refunded, EscrowError::AlreadyRefunded);
        require!(backer.amount > 0, EscrowError::ZeroAmount);
        let amount = backer.amount;

        let id_bytes = request.id.to_le_bytes();
        let seeds: &[&[u8]] = &[
            b"request",
            request.streamer.as_ref(),
            &id_bytes,
            &[request.bump],
        ];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.fan_token.to_account_info(),
                    authority: ctx.accounts.request.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;

        let backer = &mut ctx.accounts.backer;
        backer.refunded = true;
        emit!(BackingRefunded {
            request: ctx.accounts.request.key(),
            fan: backer.fan,
            amount,
        });
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Status {
    /// Taking pledges.
    Open,
    /// Attempt in progress; no new pledges.
    Locked,
    /// Verified; the pot went to the streamer.
    Paid,
    /// Not achieved; every pledge is refundable.
    Failed,
}

/// One share of a successful pot, besides the host's.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct Share {
    pub wallet: Pubkey,
    /// Whole percent, 1 to 99.
    pub pct: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Splits {
    pub challenge: Pubkey,
    #[max_len(4)]
    pub shares: Vec<Share>,
    pub bump: u8,
}

/// Pays `amount` out of the vault: each share rounded down, straight to
/// that wallet's token account, and the rest to the streamer. The splits
/// account is always at its fixed address, so a caller cannot skip it; when
/// it holds nothing, the streamer gets everything. Share token accounts come
/// in `remaining` in the same order as the shares.
#[allow(clippy::too_many_arguments)]
fn pay_out<'info>(
    amount: u64,
    splits_info: &UncheckedAccount<'info>,
    remaining: &[AccountInfo<'info>],
    challenge: &Account<'info, Challenge>,
    vault: &Account<'info, TokenAccount>,
    streamer_token: &Account<'info, TokenAccount>,
    token_program: &Program<'info, Token>,
    seeds: &[&[u8]],
) -> Result<()> {
    let mut host = amount;
    if splits_info.owner == &crate::ID && !splits_info.data_is_empty() {
        let data = splits_info.try_borrow_data()?;
        let splits = Splits::try_deserialize(&mut &data[..])?;
        require_keys_eq!(splits.challenge, challenge.key(), EscrowError::BadSplits);
        require!(remaining.len() >= splits.shares.len(), EscrowError::MissingShareAccount);
        for (share, account) in splits.shares.iter().zip(remaining.iter()) {
            require_keys_eq!(*account.owner, token_program.key(), EscrowError::WrongShareAccount);
            let token = TokenAccount::try_deserialize(&mut &account.try_borrow_data()?[..])?;
            require_keys_eq!(token.owner, share.wallet, EscrowError::WrongShareAccount);
            require_keys_eq!(token.mint, challenge.mint, EscrowError::WrongShareAccount);
            let part = ((amount as u128) * (share.pct as u128) / 100) as u64;
            if part == 0 {
                continue;
            }
            host = host.checked_sub(part).ok_or(EscrowError::Overflow)?;
            token::transfer(
                CpiContext::new_with_signer(
                    token_program.to_account_info(),
                    Transfer { from: vault.to_account_info(), to: account.clone(), authority: challenge.to_account_info() },
                    &[seeds],
                ),
                part,
            )?;
            emit!(SharePaid { challenge: challenge.key(), wallet: share.wallet, amount: part });
        }
    }
    if host > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                token_program.to_account_info(),
                Transfer { from: vault.to_account_info(), to: streamer_token.to_account_info(), authority: challenge.to_account_info() },
                &[seeds],
            ),
            host,
        )?;
    }
    Ok(())
}

#[account]
#[derive(InitSpace)]
pub struct Challenge {
    pub streamer: Pubkey,
    /// The only key allowed to settle.
    pub verifier: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    /// Which off-chain adapter decides this challenge (informational).
    pub verifier_kind: u8,
    /// SHA-256 of the canonical condition JSON.
    pub condition_hash: [u8; 32],
    pub deadline: i64,
    pub settle_by: i64,
    pub pledge_cap: u64,
    pub total_pledged: u64,
    pub total_refunded: u64,
    pub status: Status,
    /// SHA-256 of the full evidence record kept off-chain.
    pub evidence_hash: [u8; 32],
    #[max_len(MAX_EVIDENCE_LEN)]
    pub evidence_ref: String,
    pub bump: u8,
    pub vault_bump: u8,
    /// Share of the pot, 0 to MAX_UPFRONT_PCT, paid to the streamer at lock.
    pub upfront_pct: u8,
    /// What lock actually paid out up front.
    pub upfront_paid: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Pledge {
    pub challenge: Pubkey,
    pub fan: Pubkey,
    pub amount: u64,
    pub refunded: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum RequestStatus {
    /// Taking backers; waiting for the streamer's answer.
    Open,
    /// Taken on; tied to a challenge and paid when its attempt starts.
    Accepted,
    /// The attempt started; the money went to the streamer.
    Paid,
    /// Passed on or never started; every backer can be refunded.
    Returned,
}

/// A fan request: money for an idea, paid when the streamer starts it.
#[account]
#[derive(InitSpace)]
pub struct Request {
    pub streamer: Pubkey,
    /// May pay or return it, like the streamer.
    pub verifier: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    /// After this, with no payment, anyone can refund the backers.
    pub expires_at: i64,
    pub total: u64,
    pub status: RequestStatus,
    /// The challenge it was taken on as; the default key until then.
    pub challenge: Pubkey,
    pub bump: u8,
    pub vault_bump: u8,
}

/// One fan's money on a request.
#[account]
#[derive(InitSpace)]
pub struct Backer {
    pub request: Pubkey,
    pub fan: Pubkey,
    pub amount: u64,
    pub refunded: bool,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateChallenge<'info> {
    /// Pays rent. Separate from the streamer so the app can sponsor fees.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub streamer: Signer<'info>,
    /// CHECK: Only stored. This key must sign `settle`.
    pub verifier: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = payer,
        space = 8 + Challenge::INIT_SPACE,
        seeds = [b"challenge", streamer.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub challenge: Account<'info, Challenge>,
    #[account(
        init,
        payer = payer,
        seeds = [b"vault", challenge.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = challenge
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetSplits<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub streamer: Signer<'info>,
    #[account(has_one = streamer @ EscrowError::Unauthorized)]
    pub challenge: Account<'info, Challenge>,
    #[account(
        init,
        payer = payer,
        space = 8 + Splits::INIT_SPACE,
        seeds = [b"splits", challenge.key().as_ref()],
        bump
    )]
    pub splits: Account<'info, Splits>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PledgeFunds<'info> {
    /// Pays rent for the pledge record, so fans need no SOL.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub fan: Signer<'info>,
    #[account(mut)]
    pub challenge: Account<'info, Challenge>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + Pledge::INIT_SPACE,
        seeds = [b"pledge", challenge.key().as_ref(), fan.key().as_ref()],
        bump
    )]
    pub pledge: Account<'info, Pledge>,
    #[account(mut, token::mint = challenge.mint, token::authority = fan)]
    pub fan_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"vault", challenge.key().as_ref()], bump = challenge.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct LockChallenge<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub challenge: Account<'info, Challenge>,
    #[account(mut, seeds = [b"vault", challenge.key().as_ref()], bump = challenge.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    /// The streamer's own token account; the up-front share can go nowhere else.
    #[account(mut, token::mint = challenge.mint, token::authority = challenge.streamer)]
    pub streamer_token: Account<'info, TokenAccount>,
    /// CHECK: The challenge's splits, at their fixed address. Empty when it has none.
    #[account(seeds = [b"splits", challenge.key().as_ref()], bump)]
    pub splits: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CancelChallenge<'info> {
    pub streamer: Signer<'info>,
    #[account(mut, has_one = streamer @ EscrowError::Unauthorized)]
    pub challenge: Account<'info, Challenge>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    pub verifier: Signer<'info>,
    #[account(mut, has_one = verifier @ EscrowError::Unauthorized)]
    pub challenge: Account<'info, Challenge>,
    #[account(mut, seeds = [b"vault", challenge.key().as_ref()], bump = challenge.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    /// The streamer's own token account; the host's part can go nowhere else.
    #[account(mut, token::mint = challenge.mint, token::authority = challenge.streamer)]
    pub streamer_token: Account<'info, TokenAccount>,
    /// CHECK: The challenge's splits, at their fixed address. Empty when it has none.
    #[account(seeds = [b"splits", challenge.key().as_ref()], bump)]
    pub splits: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

/// No signer is required: refunds are a public crank.
#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub challenge: Account<'info, Challenge>,
    #[account(
        mut,
        seeds = [b"pledge", challenge.key().as_ref(), pledge.fan.as_ref()],
        bump = pledge.bump,
        has_one = challenge
    )]
    pub pledge: Account<'info, Pledge>,
    /// The fan's own token account; a refund can go nowhere else.
    #[account(mut, token::mint = challenge.mint, token::authority = pledge.fan)]
    pub fan_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"vault", challenge.key().as_ref()], bump = challenge.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateRequest<'info> {
    /// Pays rent, so neither the fan nor the streamer needs SOL.
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: Only stored. The request can only ever pay this key's token account.
    pub streamer: UncheckedAccount<'info>,
    /// CHECK: Only stored. This key may pay or return the request.
    pub verifier: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = payer,
        space = 8 + Request::INIT_SPACE,
        seeds = [b"request", streamer.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub request: Account<'info, Request>,
    #[account(
        init,
        payer = payer,
        seeds = [b"request_vault", request.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = request
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BackRequest<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub fan: Signer<'info>,
    #[account(mut)]
    pub request: Account<'info, Request>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + Backer::INIT_SPACE,
        seeds = [b"backer", request.key().as_ref(), fan.key().as_ref()],
        bump
    )]
    pub backer: Account<'info, Backer>,
    #[account(mut, token::mint = request.mint, token::authority = fan)]
    pub fan_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"request_vault", request.key().as_ref()], bump = request.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AcceptRequest<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub request: Account<'info, Request>,
    pub challenge: Account<'info, Challenge>,
}

#[derive(Accounts)]
pub struct PayRequest<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub request: Account<'info, Request>,
    #[account(mut, seeds = [b"request_vault", request.key().as_ref()], bump = request.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    /// The challenge the request was taken on as; it must have started.
    #[account(address = request.challenge @ EscrowError::WrongChallenge)]
    pub challenge: Account<'info, Challenge>,
    /// The streamer's own token account; the request can go nowhere else.
    #[account(mut, token::mint = request.mint, token::authority = request.streamer)]
    pub streamer_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ReturnRequest<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub request: Account<'info, Request>,
}

/// No signer is required: returns are a public crank.
#[derive(Accounts)]
pub struct RefundBacking<'info> {
    pub request: Account<'info, Request>,
    #[account(
        mut,
        seeds = [b"backer", request.key().as_ref(), backer.fan.as_ref()],
        bump = backer.bump,
        has_one = request
    )]
    pub backer: Account<'info, Backer>,
    /// The fan's own token account; a return can go nowhere else.
    #[account(mut, token::mint = request.mint, token::authority = backer.fan)]
    pub fan_token: Account<'info, TokenAccount>,
    #[account(mut, seeds = [b"request_vault", request.key().as_ref()], bump = request.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct ChallengeCreated {
    pub challenge: Pubkey,
    pub streamer: Pubkey,
    pub id: u64,
    pub deadline: i64,
    pub settle_by: i64,
}

#[event]
pub struct Pledged {
    pub challenge: Pubkey,
    pub fan: Pubkey,
    pub amount: u64,
    pub total_pledged: u64,
}

#[event]
pub struct Locked {
    pub challenge: Pubkey,
    pub total_pledged: u64,
    pub upfront_paid: u64,
}

#[event]
pub struct Cancelled {
    pub challenge: Pubkey,
    pub total_pledged: u64,
}

#[event]
pub struct Settled {
    pub challenge: Pubkey,
    pub success: bool,
    pub paid_out: u64,
    pub evidence_ref: String,
}

#[event]
pub struct SplitsSet {
    pub challenge: Pubkey,
    pub shares: Vec<Share>,
}

/// A guest's or a cause's share, paid straight from the vault.
#[event]
pub struct SharePaid {
    pub challenge: Pubkey,
    pub wallet: Pubkey,
    pub amount: u64,
}

#[event]
pub struct Refunded {
    pub challenge: Pubkey,
    pub fan: Pubkey,
    pub amount: u64,
}

#[event]
pub struct RequestCreated {
    pub request: Pubkey,
    pub streamer: Pubkey,
    pub id: u64,
    pub expires_at: i64,
}

#[event]
pub struct RequestBacked {
    pub request: Pubkey,
    pub fan: Pubkey,
    pub amount: u64,
    pub total: u64,
}

#[event]
pub struct RequestAccepted {
    pub request: Pubkey,
    pub challenge: Pubkey,
    pub expires_at: i64,
}

#[event]
pub struct RequestPaid {
    pub request: Pubkey,
    pub challenge: Pubkey,
    pub amount: u64,
}

#[event]
pub struct RequestReturned {
    pub request: Pubkey,
    pub total: u64,
}

#[event]
pub struct BackingRefunded {
    pub request: Pubkey,
    pub fan: Pubkey,
    pub amount: u64,
}

#[error_code]
pub enum EscrowError {
    #[msg("The deadline must be in the future")]
    DeadlineInPast,
    #[msg("settle_by must be at or after the deadline, within the allowed window")]
    BadSettleWindow,
    #[msg("Amount must be above zero")]
    ZeroAmount,
    #[msg("This challenge is not taking pledges")]
    NotOpen,
    #[msg("The deadline has passed")]
    DeadlinePassed,
    #[msg("That goes over the per-fan pledge cap")]
    OverPledgeCap,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Only the verifier or streamer may do this")]
    Unauthorized,
    #[msg("This challenge was already settled")]
    AlreadySettled,
    #[msg("The settlement window has closed; refunds are open")]
    SettleWindowClosed,
    #[msg("Evidence reference is too long")]
    EvidenceTooLong,
    #[msg("This challenge is not refundable yet")]
    NotRefundable,
    #[msg("This pledge was already refunded")]
    AlreadyRefunded,
    #[msg("At most half the pot can be paid up front")]
    UpfrontTooHigh,
    #[msg("Splits must be set before anyone pledges")]
    SplitsAfterPledges,
    #[msg("Up to 4 shares, each a whole percent from 1 to 99, adding up to 90% at most, none to the streamer")]
    BadSplits,
    #[msg("Pass a token account for every share")]
    MissingShareAccount,
    #[msg("A share's token account belongs to someone else or holds another token")]
    WrongShareAccount,
    #[msg("A request can stay open for up to 7 days")]
    BadRequestWindow,
    #[msg("This request has already been answered")]
    RequestClosed,
    #[msg("This request has expired")]
    RequestExpired,
    #[msg("That is not this request's challenge, or it is no longer open")]
    WrongChallenge,
    #[msg("The attempt has not started yet")]
    NotStarted,
}
