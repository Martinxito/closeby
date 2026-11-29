# 0012: A guest login for demos, with a real wallet behind it

- **Status:** Accepted, 28 Nov 2026. 138 web tests pass, and a guest was taken end to end on Devnet (see *Proof*).
- **Decided by:** Alex, for the Dev3pack stand.
- **Builds on:** [0011](0011-privy-is-the-only-login.md), which made Privy the only login. This adds a second one on purpose, with the mistake of the first not repeated.

## Context

The hackathon demo is people at a table trying the app for two minutes. Asking them for an
email address, waiting for a code to arrive and letting a stranger's inbox become part of
the demo is the wrong trade: most will decline, and the ones who do not will spend the
demo reading their phone instead of watching the deal close.

There is a second, harder reason. Closing a deal takes **two people holding their button at
the same time** ([0008](0008-every-deal-closes-together.md)). Showing that needs two logged-in
users within arm's reach. With email logins that is two inboxes; with guests it is two
browser tabs.

And Privy does not work on the deployed host at all right now: its allowed domains list
holds only `http://localhost:3000`, so every login from `closeby-zeta.vercel.app` is
refused before it starts.

## Decision

1. **A guest login**, on when the server sets `DEMO_LOGIN=1`. You type a name, the server
   adds a random four-digit number, and you are a user: `Valentina #5924`.
2. **The guest holds a real Devnet keypair**, generated per session and kept in that
   browser. Our fee payer pays for them, they hold test USDC, and the browser signs real
   Devnet transactions with it, exactly as a Privy embedded wallet does. Nothing downstream
   knows the difference.
3. **Their session token is signed by our server** (`lib/auth/demo-token.ts`), so identity
   still comes from something the server can verify, never from an address the browser
   claims. Every download and escrow check runs unchanged.
4. **One variable, with no `NEXT_PUBLIC_` twin.** The browser asks the server which login to
   show, through a Server Action.
5. **The number comes from `randomInt`, not `Math.random`**: it is what tells two guests
   apart on a shared screen.
6. Asking for the name is a dialog in the page. Never `window.prompt`, which blocks the
   whole tab, looks like a browser warning, and some browsers refuse outright.

## Why rule 4 matters more than it looks

This is the second time this repo has had two logins. The first time they were chosen by a
pair of variables that had to agree, `WALLET_MODE` and `NEXT_PUBLIC_WALLET_MODE`. They
stopped agreeing on the deployed site, and because the failure was also swallowed
([0011](0011-privy-is-the-only-login.md)), the app asked for a name and then did nothing at
all, for a day.

A single variable cannot disagree with itself. The browser pays one Server Action round
trip at startup to learn the answer, inside the `ready: false` window every screen already
draws as "Cargando…", which Privy occupies for seconds anyway.

## Proof

A guest was taken through the whole app on Devnet, not simulated:

- Guest created: `Valentina #5924`, address `14LSVvJF8g1BJrsT7A95VCxB5rik49EMckHonDuWvRe7`.
- Test funds: Devnet confirms that address owns token account
  `3HZ7Vr5tGVxa6CzPooRLyFTrASR8P7HQDSf1p6VekQqH` holding **500 test USDC**.
- Published an in-person sale, deal `12809383578265095068`. Transaction
  `PuKyG6updF1RH6eU5gDTfyKQitgNP9qBHEF4f6ox33vo5ZyQzp4ycAJvmstP16tXEwvCzvqMAi8i8pXHS63LyfD`
  calls the escrow program `4vaVcMbVh5czXPMw3w6FCp8AFjNNuVtaquppq6ZEzugT`, is signed by the
  fee payer **and by the guest**, and succeeds.

That last line is the one that matters: the guest's own key signed a real escrow
instruction. The demo exercises the app, not a model of it.

## Consequences

- **Never set `DEMO_LOGIN` where real money could move.** Anyone can mint themselves an
  identity by typing a name; on Devnet with test USDC that is the feature, anywhere else it
  is a hole. It is off unless the value is exactly `1`.
- While it is on, the server issues guest tokens and accepts nothing else, so a Privy token
  and a guest token can never be confused for one another.
- Two browser windows are two guests again, which is what the two-handed close needs. That
  cost, taken knowingly in [0011](0011-privy-is-the-only-login.md), is paid back.
- The deployed host still needs to be added to Privy's allowed domains before the real
  login works there. The guest login does not depend on it, which is also why it is the
  safer thing to stand in front of a crowd with.
