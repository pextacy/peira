# Peira: text for the DoraHacks page (draft)

**Name:** Peira
**One line:** Break it. Get paid. The network runs the attack, checks the rule and pays, in one transaction.

**The problem.** Someone who finds a hole in a contract has to show it first and then hope to be paid. The owner gets reports that may not work. Both wait for a person to decide.

**What Peira does.** A sponsor posts a contract, a reward, and a rule that must never break. A hunter sends an attack. Stellar makes a fresh copy of the contract, runs the attack on it and checks the rule. If it is broken, the reward is paid in the same transaction. If not, everything is undone.

**Who it is for.** Teams about to launch a Soroban contract, and developers who read other people's code. Only for contracts before launch: every attack is public.

**Try it.** Press "Break a vault now". No wallet is needed. The reward usually arrives in about half a minute, and every step links to its testnet transaction.

**On testnet.** Arena `CDDK3I6SC7OTYJIXU5S52XHFVGIA3F336VK4O2VERBEFQCAMRQ7UL3KJ`. A paid attack: https://stellar.expert/explorer/testnet/tx/0710f57b7480485320f2be20174094fbed98f981f005c34c40e99ef6e13649dd

A reward taken back after a day of notice: https://stellar.expert/explorer/testnet/tx/0598e69a04786f34ce410698a91386f0cc3001682f1b86e26340d4c77abbaae7

**What is unfinished.** Testnet only, no outside audit. A failed strike shows the attack, and a hostile contract can cause that on purpose. Real wallets have not been tried. The README has the full list.

**Live app:** https://pextacy.github.io/peira/

**Code:** https://github.com/pextacy/peira

**Link to add (owner):** the video. Its file is `docs/peira-demo.mp4`: under two minutes, no sound.
