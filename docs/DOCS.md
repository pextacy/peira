# Peira: technical notes

Status: the contracts, the app and the scripts are finished and run on testnet. What is still open is in the [README](../README.md#what-is-unfinished).

## 1. Stack
- Contracts: Rust with `soroban-sdk` 30, Stellar CLI 30
- App: Vite, React, TypeScript, `@stellar/stellar-sdk` 17. Static, without a server or database
- Accounts: throwaway accounts in the browser tab for trying it; Stellar Wallets Kit for people who have a wallet

## 2. Structure
```
contracts/arena/     bounties, seals, trials, rules, payout; its tests, with a hostile contract
contracts/actor/     a person inside a trial; does what the arena says
contracts/coin/      play money for one trial
examples/            vault, level1 to level3, fixed, checker; scenes.json describes them all
examples/oz-vault/   OpenZeppelin's vault, not written for Peira; a workspace of its own, for its SDK 28
scripts/             deploy.sh, demo.sh for the command line, withdraw-proof.mjs, open-oz-vault.mjs
deployments/         what is on testnet: arena, code hashes, example transactions
app/src/chain/       everything that talks to Stellar
app/src/builder/     builds steps from the contract's own function list
app/src/ui/          shared components and text helpers
app/src/pages/       one file per page
app/src/shell/       what surrounds every page: settings, shortcuts, going to a bounty
```

## 3. One trial, in one transaction
```
strike
  1  check the seal                              it has to be from an earlier ledger
  2  deploy a coin, a victim and a hunter        fresh contracts, for this trial only
  3  deploy the target from the sponsor's code   a copy that has never been used
  4  mint play money, run the opening scene      for example: the victim deposits
  5  check the rule                              it has to hold here
  6  run the hunter's steps                      as the hunter, never as the victim
  7  check the rule again, at the end
     holds   → everything is undone, nobody is paid
     broken  → the reward goes to the hunter, the bounty closes, the record is stored
```
`open` runs steps 2 to 5 once, and `rehearse` runs steps 2 to 7 without a seal or a payout. All three use the same code (`trial.rs`).

After a successful attack the copy stays on the ledger, so anyone can inspect what was broken. Testnet archives the copy after about a week. The record of the trial stays for about 90 days.

## 4. Steps
An attack is data, not code: a list of at most 12 `{func, args, spend}`. Arguments can name things that don't exist yet: `Victim`, `Hunter`, `Target`, `Coin`, `Amount(i128)`, `Number(u32)`. The arena fills in the addresses of this trial.

**Consent.** A contract call normally needs a signature from the person it concerns. Actors are contracts, and what a contract calls directly counts as approved by it. A deposit goes one level deeper: the target asks the coin to move the actor's money. For that the actor approves one exact transfer, of `spend` coins to the target. An attack can therefore never move the victim's money unless the target allows it, which is what is being tested.

## 5. Rules
| Rule | Broken when |
|---|---|
| No profit | the hunter holds more coins than they came with |
| Solvent | the target holds fewer coins than one of its functions says it owes |
| Own check | the sponsor's checker contract answers "broken" |

If a rule gives no usable answer, the bounty can't be opened. During an attack, no answer never counts as broken.

## 6. Sealing
`seal` stores the ledger number under the bounty, the hunter and a fingerprint: sha256 over the XDR of `(id, hunter, steps, salt)`. The app computes it locally, so the attack isn't shown to a server. The salt is 32 random bytes; without it, a short attack could be guessed. `strike` needs no signature from the hunter: anyone may send it, and only the hunter who sealed is paid.

A rehearsal is a simulation. Nothing is recorded, but the RPC server that runs it sees the steps. The app says so.

## 7. What the app checks before it signs
A hostile contract could ask for the real hunter's approval during a simulation. So the app looks at every approval first and refuses if there is one it doesn't expect:
- `strike`: none at all
- `seal`, `announce`, `withdraw`: only the call itself
- `open`: only the call, and one transfer of exactly the reward to the arena

It also refuses a fee above 10 XLM, or above 25 XLM for putting contract code on testnet, where the cost grows with the size. If a contract reads something outside of its trial, the strike is not sent until the hunter has accepted that.

## 8. Trust and known limits
What the contracts guarantee:
- the reward is locked at opening, and is paid once
- nobody can change a bounty after opening; the sponsor can withdraw only a day after announcing it
- once an attack has been paid, a copy of it is too late
- a hostile target can harm only its own trial. It gets no approval from the arena, and the network does not let it call back into the arena

What remains. The first seven are also said in the app or the README:
- **An attack is public.** Never use it for a contract that already holds real money.
- **Only the rule counts.** A bug that doesn't break the stated rule is not paid.
- **An unbroken bounty proves nothing** except that nobody has broken it here.
- **No time travel.** A trial is one moment, so bugs that need days to pass can't be shown.
- **One contract at a time.** The target must work alone, with the coin it is given.
- **Simple values only.** Peira can fill in the addresses of a trial, amounts (i128) and numbers (u32). A function that needs anything else can't be a step. A contract whose constructor needs anything else has to be posted in a thin version with those values fixed, like `examples/oz-vault`. What is tested is then that version. The play coin can only be transferred; it has no allowances.
- **Everything has to fit into one transaction.**
- **A failed strike reveals the attack without a payout.** A target can fail on purpose, for example by asking another contract of the sponsor what to do. Then anybody who saw the attack can seal it and strike, the sponsor included.
- **A sponsor can break their own bounty** with a flaw only they know, and so get the reward back without notice.
- **After the day of notice** the sponsor can withdraw at any moment, also when a strike is on its way.
- **No outside audit.** Testnet only.

## 9. On testnet
Deployed on 24 December 2026: arena [`CDDK3I6S…7UL3KJ`](https://stellar.expert/explorer/testnet/contract/CDDK3I6SC7OTYJIXU5S52XHFVGIA3F336VK4O2VERBEFQCAMRQ7UL3KJ). All IDs, code hashes and example transactions are in [deployments/testnet.json](../deployments/testnet.json). A build from a clean copy of the source gave the same nine hashes.

What the four strikes declared, next to the limits of one testnet transaction on that day:

| Strike | Instructions, in millions | Entries written | Bytes written | Fee |
|---|---|---|---|---|
| Vault, 3 steps | 12.2 | 13 | 3,964 | 0.22 XLM |
| Level 1, 2 steps | 10.5 | 13 | 3,788 | 0.18 XLM |
| Level 2, 2 steps | 11.8 | 12 | 3,860 | 0.17 XLM |
| Level 3, 5 steps with a checker | 24.9 | 14 | 5,048 | 0.29 XLM |
| *Limit* | *400* | *200* | *132,096* | |

That leaves room for longer attacks and larger contracts.

**The first try**, earlier that day and with an early version in another arena: an [attack in three steps](https://stellar.expert/explorer/testnet/tx/b38976d6f87cbbc0813ce1b659271c669dbd092cc5b3bedcfb75757e6339ed40) was paid 50 XLM.

## 10. Tests
Commands are in [AGENTS.md](../AGENTS.md).
- **Contracts:** 49 tests for the arena and 3 for the coin. They run the built wasm files on a simulated network. They cover each rule at its limit, unfair scenes, copied attacks, withdrawal during an attack, one payment only, and a target and a checker that misbehave on purpose. Two of the 49 put OpenZeppelin's vault through a trial: it opens, honest steps run, and six usual tricks gain nothing. One compares the build with the deployment and runs only on request.
- **App:** 76 tests, for the fingerprint, the approvals, reading amounts, what the app says when sending fails, files and links that come from outside, and the board's filters.
- **In a browser:** `npm run test:browser` in `app/`. It opens the pages against live testnet, solves level 1 in a rehearsal, checks the width of a phone, and breaks a vault for a real payout. It also uses the smaller tools of every page, and takes one bounty from the opening over the notice to the payout.
- **On testnet:** `scripts/demo.sh`, and in `app/` `npm run prove` and `npm run prove:usdc`, which pays a reward in USDC. `node scripts/withdraw-proof.mjs` announces a withdrawal, and completes it when run again after a day. Both halves have run: [the withdrawal](https://stellar.expert/explorer/testnet/tx/0598e69a04786f34ce410698a91386f0cc3001682f1b86e26340d4c77abbaae7).
- **By hand, not in the repo:** connections lost while something is being sent, and a stand-in for a wallet.

## 11. Look
A touchstone and a crack. Dark stone, one bright line of gold where the rule breaks. The trial reads like a record: step, balance, step, balance, break. Nothing that belongs to one country, no hoods, no skulls, no green code rain.

## 12. Related work
From their READMEs, and OpenZeppelin's source, read on 24 December 2026. We did not see every project.

| Project | Who decides that a bug is real |
|---|---|
| [BountyEscrow](https://github.com/bebek22-jpg/bounty-escrow-stellar), same hackathon | the sponsor; silence pays the hunter |
| [Buruu](https://github.com/rebelchain/buruu) | GitHub Actions and a signed message |
| [Validus](https://github.com/ola196/validus-protocol) | a zero-knowledge proof, then the maintainer's approval or a wait of 14 days |
| [HoneyPause](https://github.com/merklejerk/honeypause), Ethereum | the project's own check, after running the exploit on the live contract and before undoing it. Pays in the same transaction |
| [OpenZeppelin Bounty](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v1.12.0/contracts/Bounty.sol), Ethereum, 2017 | the contract's own check, on a fresh copy per hunter. Copy, attack and claim are separate steps, and the contract must inherit from `Target` |
| [code4ai](https://github.com/immanueljanis/code4ai-arena), Hedera testnet | a hidden rule, on a fresh copy. A server makes the copy and replays the attack; the hunter stakes money |
| [Sealed](https://github.com/edycutjong/sealed), NEAR testnet | a secure enclave that replays the attack on a stored snapshot |
| [Antibody](https://github.com/Himess/antibody), NEAR testnet | a secure enclave that runs the attack again, against rules fixed before |
| [GhostProof](https://github.com/daud9/ghostproof), Stellar testnet | people: the program and 2 of 3 auditors. The attack runs on a copy |
| [Perihelion](https://github.com/nerain-prakas/Perihelion), Stellar testnet | the contract, which replays the attack and pays in one transaction. For claims about trading strategies, not for contract code |
| **Peira** | **the network, against a fresh copy, in the transaction that pays** |

The idea is not new. We found no project on Stellar that does the same for contract code, but we did not see every entry.
