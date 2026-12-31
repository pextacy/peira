# Peira: text for the DoraHacks page (draft)

**Name:** Peira
**One line:** Break it. Get paid. The network runs the attack, checks the rule and pays, in one transaction.

**The problem.** Someone who finds a hole in a contract has to show it first and then hope to be paid. The owner gets reports that may not work. Both wait for a person to decide.

**What Peira does.** A sponsor posts a contract, a reward, and a rule that must never break. A hunter sends an attack. Stellar makes a fresh copy of the contract, runs the attack on it and checks the rule. If it is broken, the reward is paid in the same transaction. If not, everything is undone.

**What is different.** No person decides, and nobody files a report. The proof and the payment are one transaction: either the rule breaks and the hunter is paid, or nothing happened. The attack is sealed first, so nobody can copy it on the way. Paying for a proven break is not a new idea; the README names the related work.

**Who it is for.** Teams about to launch a Soroban contract, and developers who read other people's code. Only for contracts before launch: every attack is public.

**Try it.** Press "Break a vault now". No wallet is needed. The reward usually arrives in about half a minute, and every step links to its testnet transaction.

**What you can try.**
- Break a vault with one press.
- Three levels with a planted bug: read the code, build an attack, rehearse it for free, get paid.
- Open a bounty for your own compiled contract, in the browser.
- [Bounty 125](https://pextacy.github.io/peira/#/bounty/125): 50 test XLM for breaking the vault of OpenZeppelin's Stellar library, with only its name and symbol fixed. No bug is planted. OpenZeppelin has no connection with Peira.

**Built.** An arena contract in Rust with no admin, no fee and no upgrade, and a website without a server. 52 contract tests, 76 app tests and 107 browser tests, some of them with real payouts on testnet.

**On testnet.** Arena `CDDK3I6SC7OTYJIXU5S52XHFVGIA3F336VK4O2VERBEFQCAMRQ7UL3KJ`. A paid attack: https://stellar.expert/explorer/testnet/tx/0710f57b7480485320f2be20174094fbed98f981f005c34c40e99ef6e13649dd

A reward taken back after a day of notice: https://stellar.expert/explorer/testnet/tx/0598e69a04786f34ce410698a91386f0cc3001682f1b86e26340d4c77abbaae7

**What is unfinished.** Testnet only, no outside audit. A failed strike shows the attack, and a hostile contract can cause that on purpose. Freighter (now called Varial) is the only real wallet we have tried: it [opened a bounty of 1 XLM](https://stellar.expert/explorer/testnet/tx/0b668a4d13005beed44f5d6b69488bc1ab6f95f4ed49b344d1a4f8b5d9bd4478). The README has the full list.

**Live app:** https://pextacy.github.io/peira/

**Code:** https://github.com/pextacy/peira

**Video:** https://youtu.be/4s-_vrVNN5Q (82 seconds, with a spoken explanation)
