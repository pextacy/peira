# Peira: setup for people and agents

Everything here uses the Stellar **testnet**. No secrets, `.env` files or wallets are needed. Run each command from the root of the repo.

## Start the demo
Needs Node 22.18 or newer, and a connection to testnet.

```sh
cd app && npm ci && npm run dev
```

1. Open http://localhost:5173. If that port is taken, Vite prints another one.
2. Press **Break a vault now**.
3. Within about a minute the page says "The vault broke. 50 XLM paid." and links three transactions: open, seal, strike.

If it says "It stopped here", testnet or its faucet (friendbot) was slow. Press **Try again**: it goes on where it stopped.

The app uses the arena in `deployments/testnet.json`, so nothing has to be deployed.

## The same from the command line
Needs Node, and the **Stellar CLI 30** (`stellar --version`). Version 27 can't build these contracts. Install it with `brew install stellar-cli`, with `cargo install --locked stellar-cli@30.1.0`, or from [its releases](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0). The scripts use `.tools/stellar` if you put a copy there, otherwise `stellar`.

```sh
scripts/demo.sh
```

It takes about a minute. It opens two bounties of 1 XLM, rehearses, seals and strikes. It also shows what is refused: a second payment, honest steps, and an early withdrawal. The test accounts it makes are kept in `.stellar/`, which git ignores.

## Build and test the contracts
Needs Rust with the target `wasm32v1-none` (`rustup target add wasm32v1-none`) and the Stellar CLI 30. Always build first: the tests run the built files.

```sh
stellar contract build --locked && cargo test --locked
```

Is the deployed code this source? This compares the hashes of your build with `deployments/testnet.json`:

```sh
cargo test --locked -- --ignored
```

We built with Rust 1.96.0 and Stellar CLI 30.1.0. Other versions can give other hashes.

## Test the app
```sh
cd app && npm ci && npm test && npm run build
```

One test reads the built contracts. It is skipped until you have built them. GitHub runs all of this for every push (`.github/workflows/test.yml`), but not the tests that need testnet.

These need testnet, and also run in `app/`:
- `npm run test:browser` tests the pages in a real browser, with one real payout. Before the first time, run `npx playwright install chromium`.
- `npm run prove` checks the app's chain code with real transactions. `npm run prove:usdc` does it with a reward in USDC.

## Publish the website
https://pextacy.github.io/peira/ is on GitHub Pages. It changes only when somebody starts it: `gh workflow run site.yml`, or **Actions > Publish the site > Run workflow**.

## Deploy a new arena
```sh
scripts/deploy.sh --new
```

It takes about three minutes and replaces `deployments/testnet.json`. The old arena stays on the network. Rebuild and publish the app afterwards, and update the IDs and links in README.md.

## Where things are
| Folder | What |
|---|---|
| `contracts/` | the arena, and the actor and coin it uses in a trial |
| `examples/` | the vault, three levels, the repaired vault, a checker, and `scenes.json` with their scenes and attacks. `oz-vault/` is OpenZeppelin's vault, made ready for a trial |
| `app/` | the website: Vite, React, TypeScript, no server |
| `scripts/` | deploy, demo, and `withdraw-proof.mjs`: a withdrawal on testnet, in two runs a day apart |
| `docs/` | technical notes, working rules, demo video |

## Rules for changes
Read `docs/CLAUDE.md` first. In short: testnet only, no secrets in the repo, plain English, and no commit or push without the owner's yes.
