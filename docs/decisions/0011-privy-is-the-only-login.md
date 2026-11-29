# 0011: Privy is the only login, and the test wallet is gone

- **Status:** Accepted, 28 Nov 2026. 133 web tests pass.
- **Decided by:** Alex, after the deployed site asked for a name and then did nothing.
- **Builds on:** [0003](0003-invisible-wallet.md), which chose Privy and the invisible wallet. This removes the stand-in that existed until Privy was wired in.

## Context

There were two ways to log in, picked by a pair of environment variables that had to
agree: `WALLET_MODE` on the server and `NEXT_PUBLIC_WALLET_MODE` in the browser. `privy`
was the real one; anything else gave a test wallet that asked `window.prompt("Modo de
prueba: ¿cómo te llamas?")` and kept a throwaway Devnet keypair in the browser.

It stopped working on the deployed site, and the way it failed is the point:

1. The browser was in test mode, so it asked for a name.
2. Its Server Action, `startMockSession`, returned **500**, because the secret that signs
   test tokens is derived from `SUPABASE_SECRET_KEY` and that variable is absent from the
   deployment.
3. Every button calls `onClick={() => wallet.login()}`, a floating promise. Nobody was
   listening, so the rejection went nowhere.

You typed your name and the app did nothing. No error, no spinner, nothing.

The test wallet was useful while Privy did not exist yet: it let every screen be built and
demoed, and two browsers acted as two users. Privy has been wired in and verified end to
end on Devnet since 28 Nov ([0003](0003-invisible-wallet.md)), and dev has run on
`WALLET_MODE=privy` ever since. The stand-in had outlived its job and was only still there
to be misconfigured.

## Decision

1. **Privy is the only login.** `WALLET_MODE` and `NEXT_PUBLIC_WALLET_MODE` are gone, and
   so is `MOCK_AUTH_SECRET`.
2. `lib/wallet/mock-provider.tsx`, `lib/wallet/mock-session.ts` and `lib/auth/mock-token.ts`
   are deleted. `lib/auth/server.ts` verifies Privy access tokens and nothing else.
3. `NEXT_PUBLIC_PRIVY_APP_ID` and `PRIVY_APP_SECRET` are **required**, not optional.

## Why

- A second way in was a second thing to configure, and the two halves could disagree
  silently. Deleting one of them is the only fix that cannot be undone by a missing
  variable.
- Production and development now run the same login. The bug above could only exist
  because they did not.
- One less code path through the thing that decides who you are. Identity is where a
  mistake costs the most.

## Consequences

- **The deployment needs `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `SUPABASE_URL` and
  `SUPABASE_SECRET_KEY` set.** Without the Privy app ID there is no login, but there is
  still a site: the pages render and pressing "Entrar" says the login is unavailable, with
  the exact variable name logged to the console for us.

  This part was wrong at first. The provider threw during render instead, which with no
  fallback left took down every page, including `next build`, which renders the static ones
  and which CI runs with no secrets on purpose. A missing variable must not be able to stop
  a build or blank a site; it may only stop the one thing it configures.
- **Preview deployments cannot log in.** Privy does not accept `*.vercel.app` wildcards
  ([0003](0003-invisible-wallet.md)), so only hosts added by hand to Privy's allowed
  domains work. Before, a preview still had the test wallet to fall back on. It does not
  any more.
- **Testing the two-handed close takes two real accounts.** Two browsers used to be two
  test users for free; now it is two email logins. The gesture needs both people present
  ([0008](0008-every-deal-closes-together.md)), so this is the one place the removal costs
  something real on demo day.
- The 4 tests of the mock token signer went with it: 137 web tests became 133.
- `onClick={() => wallet.login()}` still floats its promise in seven places. It matters far
  less now, because Privy opens its own modal and reports its own errors, but it is still
  a swallowed rejection and is worth fixing on its own.
