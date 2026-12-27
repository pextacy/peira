# Peira: phases

## Phase 0: Ground (24 Dec)
- [ ] Register on DoraHacks and read the Official Rules (owner)
- [x] Try the riskiest part on testnet: copy, attack, check and pay in one transaction
- [x] Docs for the new idea

**Done when:** an attack has been paid on testnet. *Done.*

## Phase 1: Contracts (24–25 Dec)
- [x] `open` with a run of the scene, `seal`, `strike`, `announce`, `withdraw`
- [x] Rules: no profit, solvent, own check
- [x] Three example vaults with different bugs, and a fixed one that holds
- [x] Deploy script; every path from the command line

**Done when:** all three vaults are broken on testnet and the fixed one is not.

## Phase 2: One press (26 Dec)
- [x] Try it now, with a throwaway account in the browser
- [x] Trial page with steps, balances and links
- [x] Rehearse

**Done when:** someone new sees a payout within one minute, without a wallet.

## Phase 3: Real use (27 Dec)
- [x] Attack builder from the contract's own function list
- [x] Open a bounty: code, rule, scene, reward
- [x] Board
- [ ] Wallet connection: built, and tried with a stand-in for an extension. Still to try with a real wallet

**Done when:** a bounty opened in one browser is broken from another.

## Phase 4: Finish and test (28 Dec)
- [x] Final look, phone layout, clear errors
- [x] Contract tests: each rule, unfair scenes, copied attacks, withdrawal during an attack, hostile targets, the reward is paid once
- [x] Browser tests, and a paid USDC reward on testnet
- [x] A completed withdrawal on testnet, after the full day: [bounty 50](https://stellar.expert/explorer/testnet/tx/0598e69a04786f34ce410698a91386f0cc3001682f1b86e26340d4c77abbaae7)
- [x] Fresh deployment; deployed code matches the source
- [x] Public repo and live link, after the owner's yes: https://pextacy.github.io/peira/

**Done when:** all tests pass against the code that is deployed.

## Phase 5: Submit (29 Dec, by 15:00 UTC)
- [x] README and AGENTS.md: what it is, one command to run, contract IDs, example transactions, limits
- [x] Two-minute video: the attack, the payout, then opening a bounty (`docs/peira-demo.mp4`)
- [ ] Put the video online and add the links to SUBMISSION.md (owner)
- [ ] Ask the owner before any commit, push, or submission

**Done when:** the BUIDL page is live and its links work in a private window.
