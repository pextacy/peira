# Peira

**Break it. Get paid.** A bounty for smart contracts on Stellar where nobody has to believe the hunter: the network runs the attack, checks the rule and pays, in one transaction.

**Try it: [pextacy.github.io/peira/](https://pextacy.github.io/peira/)** Press **Break a vault now**. No wallet is needed. Or watch the [film](https://youtu.be/4s-_vrVNN5Q) (82 seconds).

[![The first screen: “Break it. Get paid.” and the button “Break a vault now”](docs/img/home.png)](https://pextacy.github.io/peira/)

> **Testnet only, and not audited.** Every attack is public. Never post a contract that already holds real money.

## What it does
Someone who finds a hole in a contract has to show it first and then hope to be paid. The owner gets reports that may not work. Both wait for a person to decide.

In Peira, a sponsor posts a contract, a reward, and a rule that must never break. A hunter sends an attack. Stellar makes a fresh copy of the contract, runs the attack on it and checks the rule. If it is broken, the reward is paid **in the same transaction**. If not, everything is undone.

**An example.** A vault lets people deposit coins, give them to each other, and withdraw them. The rule: *the attacker must not end up with more than they came with.* The attacker deposits 1,000 and gives 1,000 to themselves. The vault adds the gift but loses the subtraction, so it now owes them 2,000. They withdraw 2,000, half of it the victim's. The rule is broken, and [50 test XLM arrive](https://stellar.expert/explorer/testnet/tx/0710f57b7480485320f2be20174094fbed98f981f005c34c40e99ef6e13649dd). [Trial 1](https://pextacy.github.io/peira/#/trial/1) shows it step by step:

![Trial 1: the balances after each step, the place where the rule broke, and the payout of 50 XLM](docs/img/trial.png)

## Who it is for
- **Sponsors:** teams about to launch a Soroban contract, who want to pay only for attacks that work.
- **Hunters:** developers who read other people's code. No report, no invoice, and no waiting for a decision.

## How to run it
You need Node 22.18 or newer. From this folder:

```sh
cd app && npm ci && npm run dev
```

Open http://localhost:5173 and press **Break a vault now**. No wallet is needed: the page makes two throwaway accounts with test money, and you play both sides. The reward usually arrives in about half a minute. Every step links to its transaction.

Then try:
- **Levels:** three more contracts with a planted bug, for you to break. There are hints.
- **Board:** all bounties of this arena.
- **Open a bounty:** upload a compiled contract (a .wasm file), choose the rule, build the opening scene.
- **Yours:** the accounts of this tab, the bounties you opened and broke, and a backup.
- **How it works** and, at the bottom of every page, **Is the network working?**

No contract of your own at hand? Under **Start another way** the form fills itself in with one of ours. To try it with a file, take the one from level 1. After the build in [AGENTS.md](AGENTS.md) it is `target/wasm32v1-none/release/level1.wasm`. Without Rust, this command, run in `app/` after `npm ci`, saves the same code from testnet as `level1.wasm`:

```sh
node --input-type=module -e 'import{rpc}from"@stellar/stellar-sdk";import{writeFileSync}from"node:fs";writeFileSync("level1.wasm",await new rpc.Server("https://soroban-testnet.stellar.org").getContractWasmByHash("1c6391d972481a9e2bef7801ea359650982d3306803a3fea724d0a2196cbb51f","hex"))'
```

Its constructor takes the coin. In the scene, the victim calls `deposit` with the victim and 1,000, and spends 1,000. The rule is *no profit*.

[AGENTS.md](AGENTS.md) has the command-line demo, the tests and the deployment.

## On testnet
Arena: [`CDDK3I6SC7OTYJIXU5S52XHFVGIA3F336VK4O2VERBEFQCAMRQ7UL3KJ`](https://stellar.expert/explorer/testnet/contract/CDDK3I6SC7OTYJIXU5S52XHFVGIA3F336VK4O2VERBEFQCAMRQ7UL3KJ)

Each example had a bounty of 50 test XLM:

| Contract | Rule | Opened | Sealed | Struck and paid |
|---|---|---|---|---|
| The vault | no profit | [6f3c4160](https://stellar.expert/explorer/testnet/tx/6f3c4160d184a5190341ad0e78f9eab1a3ba5db0abb2de94cd30aa715a79366b) | [2fbb643c](https://stellar.expert/explorer/testnet/tx/2fbb643cda40aed5af66c3c2c676bb2cff07ef1262e3b2e628db12631a5bcc46) | [0710f57b](https://stellar.expert/explorer/testnet/tx/0710f57b7480485320f2be20174094fbed98f981f005c34c40e99ef6e13649dd) |
| Level 1, the helper | no profit | [b6b14bf1](https://stellar.expert/explorer/testnet/tx/b6b14bf188e72ff2f7a54d396fe99d665c239a0cad4c987589e4f9b82136081b) | [ac2c4a8d](https://stellar.expert/explorer/testnet/tx/ac2c4a8dcd58bf35ad594e42ca6809b0e2ff907b3d03f289babf528c10a5174f) | [839eda45](https://stellar.expert/explorer/testnet/tx/839eda45eaaba99449bad93dd6dbf23dca08679bda8c1ee771a395a1171b1a65) |
| Level 2, the auction | solvent | [3c370870](https://stellar.expert/explorer/testnet/tx/3c37087048804acc9ec4dbef2a77cfc7890e74fdab8cf7fc9f19dd267837a758) | [862fbded](https://stellar.expert/explorer/testnet/tx/862fbded2cd377ceefd0ab72eeadc521c5eaaf5563133aa185eebce088b66bec) | [871feff8](https://stellar.expert/explorer/testnet/tx/871feff80816cf8a0c57d2b1523c8b28978c1f0a0653b775222c7db9ea34d7af) |
| Level 3, the staking pool | own check | [6b34bc30](https://stellar.expert/explorer/testnet/tx/6b34bc305e709cf84ef2e2c94a7af4420d268e145d88348685e4bd6427f21673) | [ad2f6b7c](https://stellar.expert/explorer/testnet/tx/ad2f6b7c9f2a3d6002fd6a118a9b9318207c6a959cc309ac94e2829aba4841bc) | [8046e88e](https://stellar.expert/explorer/testnet/tx/8046e88e0b35f2d4742db80db6c0c751deffd7f54319d06ff72d6be7fe5ad55e) |
| The vault, repaired | no profit | [ef39c2e3](https://stellar.expert/explorer/testnet/tx/ef39c2e3cccbcff982479599c35a09f93d6cd2d1be6509b39fdda4f9914b7af4) | | the attack that broke the first vault fails here |

**A contract that wasn't written for Peira:** [bounty 125](https://pextacy.github.io/peira/#/bounty/125) offers 50 test XLM for breaking the vault of OpenZeppelin's Stellar library 0.8.0 ([opened here](https://stellar.expert/explorer/testnet/tx/4d7b8c7f4397f63e7fca482940208ea2ab5531cbe0698ecf811901ac592d0fba)). The rule is *no profit*. The logic is the library's; [our version](examples/oz-vault/src/lib.rs) only fixes the name and the symbol in the constructor. No bug is planted. OpenZeppelin has no connection with Peira: it hasn't made, checked or endorsed this.

A reward of 5 testnet USDC was [paid too](https://stellar.expert/explorer/testnet/tx/a34b533baeb8bfb0866ba09c37acc17679069e1d1e68d3230109a99719ccfd52).

A sponsor has also taken a reward back: 1 XLM, [announced on 24 December](https://stellar.expert/explorer/testnet/tx/a66a724cd9a165de95b78094ea1d6170445777986bc9a2dfc36efda72136273e) and [withdrawn a day later](https://stellar.expert/explorer/testnet/tx/0598e69a04786f34ce410698a91386f0cc3001682f1b86e26340d4c77abbaae7).

[deployments/testnet.json](deployments/testnet.json) has every hash, including the code of all nine contracts. AGENTS.md shows how to compare them with a build of your own.

## How it works
1. **Open.** The sponsor locks a reward and describes the opening scene: who deposits what before the attack. The arena plays it once and refuses the bounty if it fails, or if the rule is broken before anybody attacked.
2. **Seal.** The hunter records a fingerprint of the attack, without showing it.
3. **Strike.** In a later ledger the hunter reveals the attack. The arena runs it on a fresh copy, with play money, and pays if the rule is broken. Once an attack is paid, the bounty is closed, so copying it is too late for that bounty. (It can still work on another open bounty with the same contract and rule.)
4. **Leave.** A sponsor can take the reward back only a day after announcing it. Attacks count until then.

There are three kinds of rule: *no profit*, *solvent* (the contract holds at least what it says it owes), and *own check* (a small contract by the sponsor that says yes or no). Peira has no admin, no fee, no token, and no upgrade. Details: [docs/DOCS.md](docs/DOCS.md).

**Related work.** Paying for a proven break is not a new idea: see [OpenZeppelin's Bounty contract](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v1.12.0/contracts/Bounty.sol) and [HoneyPause](https://github.com/merklejerk/honeypause) on Ethereum, and [code4ai](https://github.com/immanueljanis/code4ai-arena) on Hedera. [docs/DOCS.md](docs/DOCS.md#12-related-work) compares them.

## Limits
- **Only the rule counts.** A bug that doesn't break the stated rule isn't paid.
- **An unbroken contract is not proven safe.** It only means that nobody has broken that rule here.
- **A failed strike shows the attack too.** Then others can seal and send it. A hostile contract can fail on purpose to bring this about, so read the code before you hunt.
- **One moment in time.** Bugs that need days to pass can't be shown.
- **One contract, one transaction.** The contract has to work alone, and an attack has at most 12 steps.
- **Simple values only.** Peira can fill in the addresses of a trial, amounts (i128) and numbers (u32). A function that needs anything else can't be a step, and a contract whose constructor needs anything else needs a thin version for the trial, with those values fixed in the code. [examples/oz-vault](examples/oz-vault/src/lib.rs) does this for OpenZeppelin's vault: only the constructor is ours. The play coin can only be transferred; it has no allowances.
- **Records end.** The network archives a bounty about 90 days after it was opened. A seal or a notice in its last 30 days keeps it for 90 more. If testnet is reset, everything has to be deployed again.

## What is unfinished
- The voice in the film is synthetic, made with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx).
- Freighter, now called Varial, is the only real wallet we have tried. It [opened a bounty of 1 XLM](https://stellar.expert/explorer/testnet/tx/0b668a4d13005beed44f5d6b69488bc1ab6f95f4ed49b344d1a4f8b5d9bd4478). We have not tried paying in USDC or taking a reward back with it.
- No outside developer has tried Peira yet, so whether teams want it is still an open question.
- The automated browser tests cover the first screen with a real payout, a level, the board, a trial, the phone layout, and a bounty from the opening to the payout. The automated tests run only in Chromium, not in Safari or Firefox.
- `npm audit` lists 14 low findings. All come from one package, `elliptic`, which the wallet library installs and which has no fixed version. We checked the source maps of a build: `elliptic` is not in the app.

## Work done for the hackathon
Peira was made for Stellar Hacks: Full Orbit. All work on it dates from 24 December 2026 on:
- the first try on testnet, with a [paid attack](https://stellar.expert/explorer/testnet/tx/b38976d6f87cbbc0813ce1b659271c669dbd092cc5b3bedcfb75757e6339ed40) by an early version
- the arena with its actor and coin, five example contracts, one checker, and OpenZeppelin's vault made ready for a trial
- the app
- the deploy and demo scripts, 52 contract tests, 76 app tests and 107 browser tests

## License
[MIT](LICENSE). The font, Commissioner, has [its own open licence](app/src/ui/fonts/LICENSE).
