# Peira: plan

## Facts, from the official page (read 24 Dec 2026)
| Item | Value |
|---|---|
| Deadline | **29 Dec 2026, 20:00 UTC** |
| Prizes | $10,000 in total, **paid in XLM**: 3,000 / 2,000 / 1,250 / 1,000 / 750, then five of 400 |
| Theme | Open. Anything that runs on Stellar. |
| Required | Public open-source repo with full source and a clear README (what it does, who it is for, how to run it, what is unfinished); runs on testnet or mainnet, with contract IDs or transaction hashes; a "How to run" section or AGENTS.md with setup steps and the one command that starts the demo |
| Optional | Live link, demo video. We aim for both. |
| What counts | Only work done during the hackathon (from 14 Dec). "Anything the judges can't confirm counts as not done." |
| Ties | The higher working-product score wins |
| Scoring | Working product 30, innovation 25, market fit 25, code quality 20 |

**Not confirmed:** the official page gives the deadline as a date only. The hour comes from [an event listing](https://lumenloop.com/events/stellar-hacks-full-orbit), so submit by 15:00 UTC. The owner still has to read the separate Official Rules. [A second-hand summary](https://devgrantsdaily.com/items/2026-12-11-stellar-hacks-full-orbit/) says:
- Entrants are 18 or older and of legal age where they live. Sanctioned places and people are excluded, and so are people who may not hold crypto.
- One prize per project. With fewer than ten eligible projects, the prizes left over are not awarded.
- Winners pass an ID and selfie check and send a US tax form (W-9 or W-8BEN) within 14 days.

## Why this idea
- Past winners we looked at mostly had one narrow job, a headline of a few words, and a product to try in the first screen. These are shared traits, not proven causes.
- Account recovery, rent deposits, purpose-bound remittances and digital inheritance were checked too. Each already has several projects on Stellar.
- The riskiest part was tried first and works (DOCS.md, section 9).

## Who else does something close (24 Dec; from their READMEs, and OpenZeppelin's source)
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

Tools that search for bugs (fuzzers, for example soroban-siege and shoal) are not rivals: what they find can be sent here as an attack. Check the field again before submitting.

## Schedule
| Date | Work |
|---|---|
| 24 Dec | Idea tried on testnet, docs, final contracts |
| 25 Dec | Rules, sealing, withdrawal; three example vaults; full run from the command line |
| 26 Dec | App: try it now, trial page, rehearse |
| 27 Dec | Attack builder, open a bounty, board |
| 28 Dec | Look, tests, final deployment, public repo and live link |
| 29 Dec | Video, README check, submit by 15:00 UTC |

## If time runs short, cut in this order
1. Translations
2. "Own check" rule
3. Board
4. Opening a bounty from the app (keep it in the command line)

Never cut "Try it now". It is the whole idea in one press.

## Risks
| Risk | Response |
|---|---|
| "Why would I publish my exploit?" | It is for code before launch, where no money can be stolen yet. Said on the first screen |
| A sponsor writes a weak rule or an unfair scene | The scene and rule are public and run at opening; the app shows them in plain words |
| Only simple contracts fit | State the limits (DOCS.md, section 8). Show three different kinds of bug |
| Someone copies an attack | Seal first, strike later |
| Testnet is slow or resets | Deploy script; record the video a day early |
