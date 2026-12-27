# Peira: working rules

> Break it. Get paid. The network runs the attack, checks the rule and pays, in one transaction.

*Peira* (πεῖρα) is ancient Greek for a trial or an attempt. "Pirate" and "empirical" both come from it.

Entry for **Stellar Hacks: Full Orbit** (DoraHacks). Read PRD.md, PLAN.md, then PHASES.md in order. DOCS.md holds the technical detail.

## Hard rules
- No commit and no push without the owner's explicit yes, each time.
- No `.env` files. No secret keys in the repo, logs, or screenshots.
- **Testnet only.** Say so in the app and the README.
- Automated tests come last (Phase 4), before the final deployment.
- Docs, code, and comments in English. App text in English first; translations may follow. Nothing in the app belongs to one country.

## Product rules
- No person decides whether an attack counts. Only the rule does.
- No fee, no token, no admin, no upgrade.
- The sponsor can't change a bounty, and can't take the reward back without notice.
- Never say that an unbroken contract is safe. Say what was tried, and against which rule.
- For contracts **before launch**. An attack is public, so say clearly: never post a contract that already holds real money.
- Plain words: "bounty", "rule", "attack", "trial", "fresh copy". Explain a technical word the first time.
- Every trial and payout links to its transaction.
- Never claim to be first or only. OpenZeppelin's Bounty (2017) and HoneyPause on Ethereum, and code4ai on Hedera, do something related. PLAN.md has the list.

## When unsure
Check developers.stellar.org for the current SDK and CLI instead of relying on memory. If a feature is not in PRD.md, do not add it.
