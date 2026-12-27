# Peira: product requirements

## Problem
Someone finds a hole in a contract. To be paid they must show it first, then hope: that the owner answers, agrees it is serious, and pays. The owner has the opposite worry, a pile of reports that don't work. Both wait for a person to decide.

## Idea
Let the attack prove itself. The owner posts a contract, a reward, and a rule that must never break. Anyone can send an attack. Stellar makes a fresh copy of the contract, runs the attack on it and checks the rule. If it is broken, the reward is paid **in the same transaction**. If not, nothing happens.

## Who it is for
- **Sponsors:** teams about to launch a Soroban contract, who want more eyes than an audit alone, and want to pay only for attacks that work.
- **Hunters:** developers who read other people's code. No account, report or invoice; they are paid at once.

## Example
A vault lets people deposit, give to each other, and withdraw. The rule: *an attacker must not leave with more than they came with.* Reward: 50 XLM.
1. In the fresh copy a victim deposits 1,000 coins. The attacker has 1,000 of their own.
2. The attacker deposits 1,000, then **gives 1,000 to themselves**. The vault adds before it has subtracted, so it now owes them 2,000.
3. They withdraw 2,000. The rule is broken and 50 XLM arrive.

This ran on testnet on 24 December 2026: [transaction](https://stellar.expert/explorer/testnet/tx/b38976d6f87cbbc0813ce1b659271c669dbd092cc5b3bedcfb75757e6339ed40).

## What it does

### Contracts
- **Open a bounty:** contract code, reward (XLM or USDC on testnet), rule, and the opening scene: who deposits what before the attack starts. The scene is run once at opening. If it fails, or the rule is already broken, the bounty is refused, so nobody works on one that can't be won fairly.
- **Three kinds of rule:**
  1. *No profit:* the attacker must not end up with more coins than they came with.
  2. *Solvent:* the contract must hold at least what one of its own functions says it owes.
  3. *Own check:* a small contract by the sponsor that answers yes or no.
- **Seal, then strike:** the hunter first records a fingerprint of the attack, then reveals it. Once the strike has worked, copying it is too late for that bounty. A failed strike shows the attack too, and can be copied.
- **Withdraw with notice:** a sponsor announces it, and gets the reward back only after a day. Attacks still count until then.

### App
- **Try it now:** the first screen. A vault with a planted bug, an attack ready to run, no wallet. One press, and the reward arrives.
- **Three levels:** bugs of rising difficulty that the visitor solves alone, with hints.
- **Attack builder:** reads the contract's functions and offers them as steps. No code.
- **Rehearse:** runs an attack for free, without recording anything, and says which step failed or that the rule held.
- **Trial page:** every step, balances before and after, the moment the rule broke, links to the transaction and to the copy that was broken.
- **Board:** open bounties, with reward, rule and number of attempts recorded on chain.
- **Open a bounty:** upload code, choose the rule, build the scene.

- **How it works, the network, yours:** an explanation with every word, whether testnet answers, and what the visitor's own accounts did, with a backup.

The additions of 26 and 27 December, 85 each, which the owner asked for, are listed in [FEATURES.md](FEATURES.md). They belong to the parts above.

## Out of scope
Judging reports, severity levels, reputation, points, chat, mainnet, contracts that already hold money, attacks that need time to pass, and automatic bug finding.

## Success
- A judge breaks a vault and sees the payout within one minute, without a wallet.
- Someone who writes contracts opens a bounty for their own code in under 5 minutes.
- Every claim in the README can be checked by a link or a command.

## How it answers the judging
| Criterion | Points | Answer |
|---|---|---|
| Working product | 30 | One press runs a real attack on testnet and pays a real testnet reward |
| Innovation | 25 | On Stellar, one transaction makes the copy, plays the scene, runs the attack, checks the rule and pays. No reviewer, server or enclave decides, and the contract needs no special base code |
| Market fit | 25 | For contract teams before launch; hunters are paid at once. Still to confirm with 2 or 3 real developers |
| Code quality | 20 | Small contracts, stated trust rules, tests, and a bounty on Peira's own logic if time allows |
