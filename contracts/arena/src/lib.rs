#![no_std]
//! Peira's arena. A sponsor locks a reward behind a contract and a rule. Whoever sends an attack
//! that breaks the rule on a fresh copy of that contract is paid in the same transaction.
//!
//! Nobody can change a bounty, judge an attack, or upgrade this contract. It is unaudited and
//! meant for testnet, and for contracts that don't hold money yet: every attack becomes public.
mod errors;
mod trial;
mod types;

pub use errors::Error;
pub use types::*;

use soroban_sdk::{
    contract, contractimpl, panic_with_error, token::TokenClient, xdr::ToXdr, Address, BytesN, Env,
    IntoVal, Val, Vec,
};
use trial::{Codes, Seed, Stage, MAX_STEPS};

/// The notice a sponsor has to give, in seconds.
const NOTICE: u64 = 86_400;
/// Records are kept for about 90 days after each write, topped up once fewer than 30 are left.
/// After that the network archives them. They can be restored, and can't be written anew.
const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_LOW: u32 = 30 * DAY_IN_LEDGERS;
const TTL_FULL: u32 = 90 * DAY_IN_LEDGERS;

#[contract]
pub struct Arena;

#[contractimpl]
impl Arena {
    /// Fixes the code of the actors and the coin, and the tokens a reward can be in, for good.
    ///
    /// Trust: whoever deploys the arena chooses these. Compare the hashes with the public source
    /// before using an arena that somebody else deployed.
    pub fn __constructor(env: Env, actor: BytesN<32>, coin: BytesN<32>, tokens: Vec<Address>) {
        let store = env.storage().instance();
        store.set(&Key::Actor, &actor);
        store.set(&Key::Coin, &coin);
        store.set(&Key::Tokens, &tokens);
        store.set(&Key::Count, &0u32);
    }

    /// Opens a bounty and locks the reward. Returns its number. The sponsor has to approve.
    ///
    /// The opening scene is run once. If it fails, or the rule doesn't hold after it, nothing is
    /// opened and nothing is locked.
    ///
    /// Trust: this proves that the scene can be played, not that the bounty is fair. The target or
    /// checker may behave differently later: by reading another contract that the sponsor controls,
    /// by chance, or by the time or ledger number. So a good rehearsal is no promise that the
    /// strike works. It may also use up so much of a transaction that no attack fits. A sponsor can
    /// break their own bounty with a flaw only they know, and so get the reward back without
    /// notice. Read the code before working on a bounty.
    ///
    /// Only one bounty can take each number, so of several `open` calls made at the same moment one
    /// works. The others fail, change nothing, and can be sent again.
    pub fn open(env: Env, offer: Offer) -> u32 {
        offer.sponsor.require_auth();
        let tokens: Vec<Address> = env.storage().instance().get(&Key::Tokens).unwrap();
        if !tokens.contains(&offer.token) {
            panic_with_error!(&env, Error::TokenNotAllowed)
        }
        if offer.reward <= 0 {
            panic_with_error!(&env, Error::BadReward)
        }
        // Two purses are all the coins there will ever be, so no balance can overflow.
        if offer.purse <= 0 || offer.purse > i128::MAX / 2 {
            panic_with_error!(&env, Error::BadPurse)
        }
        check_length(&env, &offer.setup);

        // Before any of the sponsor's code runs, so that it can't use up this approval.
        let arena = env.current_contract_address();
        if !send(&env, &offer, &offer.sponsor, &arena) {
            panic_with_error!(&env, Error::CannotLock)
        }
        let id = Self::count(env.clone()) + 1;
        Stage::set(&env, &offer, codes(&env), Seed::open(&env, id));

        env.storage().instance().set(&Key::Count, &id);
        Opened {
            id,
            sponsor: offer.sponsor.clone(),
            token: offer.token.clone(),
            reward: offer.reward,
        }
        .publish(&env);
        save(&env, id, &Bounty { offer, status: Status::Open, attempts: 0, leaves_at: 0 });
        id
    }

    /// Records that `hunter` has an attack, without showing it. The hunter has to approve.
    ///
    /// `fingerprint` is what the function of that name returns. Seals are kept apart by hunter, so
    /// copying somebody's fingerprint gains nothing and doesn't get in their way.
    ///
    /// Trust: a seal reserves nothing. Another hunter can be faster, and a sponsor who gave notice
    /// can leave. The arena can't tell whether there is an attack behind a seal.
    pub fn seal(env: Env, id: u32, hunter: Address, fingerprint: BytesN<32>) {
        hunter.require_auth();
        let mut bounty = open_bounty(&env, id);
        let key = Key::Seal(id, hunter.clone(), fingerprint.clone());
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::AlreadySealed)
        }
        keep(&env, &key, &env.ledger().sequence());
        bounty.attempts = bounty.attempts.saturating_add(1);
        save(&env, id, &bounty);
        Sealed { id, hunter, fingerprint }.publish(&env);
    }

    /// Runs a sealed attack on a fresh copy. If the rule is broken at the end, pays the hunter,
    /// closes the bounty and keeps the record. Otherwise everything is undone.
    ///
    /// Anyone may send this: it needs no approval, and only the hunter who sealed is paid. Refuse
    /// to sign if a wallet shows any approval inside a strike, because then the target asked for it.
    ///
    /// Trust: the attack is public as soon as this is sent, even if it fails. It is too late to copy
    /// only once it has worked, and only for this bounty: another one with the same contract and
    /// rule can still be broken with it. If it fails for a reason that passes, anybody who saw it
    /// can seal it as their own and strike a ledger later. A hostile target can bring that about on
    /// purpose, and the sponsor can then collect their own reward (see `open`).
    /// A target can also make a strike expensive, by storing a lot and paying long rent for it.
    /// Look at the simulated fee before signing.
    /// The hunter must be able to receive the token (for USDC, have a trustline), or it fails.
    pub fn strike(env: Env, id: u32, hunter: Address, steps: Vec<Step>, salt: BytesN<32>) -> Trial {
        let mut bounty = open_bounty(&env, id);
        check_length(&env, &steps);
        let fingerprint = Self::fingerprint(env.clone(), id, hunter.clone(), steps.clone(), salt);
        let sealed: u32 = env
            .storage()
            .persistent()
            .get(&Key::Seal(id, hunter.clone(), fingerprint.clone()))
            .unwrap_or_else(|| panic_with_error!(&env, Error::NotSealed));
        if sealed >= env.ledger().sequence() {
            panic_with_error!(&env, Error::SealTooFresh)
        }

        let mut stage = Stage::set(&env, &bounty.offer, codes(&env), Seed::strike(fingerprint));
        if stage.attack(&steps).is_some() {
            panic_with_error!(&env, Error::StepFailed)
        }
        if !stage.broken() {
            panic_with_error!(&env, Error::RuleHolds)
        }
        let trial = Trial { hunter, steps, scene: stage.scene, moments: stage.moments };

        bounty.status = Status::Broken;
        save(&env, id, &bounty);
        keep(&env, &Key::Trial(id), &trial);
        pay(&env, &bounty.offer, &trial.hunter);
        Struck {
            id,
            hunter: trial.hunter.clone(),
            token: bounty.offer.token,
            reward: bounty.offer.reward,
            target: trial.scene.target.clone(),
        }
        .publish(&env);
        trial
    }

    /// Runs an attack the way `strike` does, and says what would happen. It never pays, needs no
    /// seal, and also works on a closed bounty.
    ///
    /// Meant to be simulated, not sent: sending it would publish the attack. `nonce` is any 32
    /// random bytes; a sent rehearsal uses its nonce up.
    ///
    /// Trust: whoever runs the simulation (the RPC server) sees the attack. A target can ask for a
    /// real person's approval, which a simulation grants and a strike doesn't. If the simulation
    /// lists any approval, don't rely on its result.
    pub fn rehearse(env: Env, id: u32, steps: Vec<Step>, nonce: BytesN<32>) -> Rehearsal {
        let bounty = Self::bounty(env.clone(), id);
        check_length(&env, &steps);
        let mut stage = Stage::set(&env, &bounty.offer, codes(&env), Seed::rehearse(nonce));
        let failed_step = stage.attack(&steps);
        let broken = failed_step.is_none() && stage.broken();
        Rehearsal { moments: stage.moments, failed_step, broken }
    }

    /// Gives a day's notice that the sponsor wants the reward back. The sponsor has to approve.
    /// Attacks still count until the reward is really withdrawn. A second call changes nothing.
    pub fn announce(env: Env, id: u32) {
        let mut bounty = open_bounty(&env, id);
        bounty.offer.sponsor.require_auth();
        if bounty.leaves_at != 0 {
            return;
        }
        bounty.leaves_at = env.ledger().timestamp() + NOTICE;
        save(&env, id, &bounty);
        Announced { id, leaves_at: bounty.leaves_at }.publish(&env);
    }

    /// Returns the reward to the sponsor and closes the bounty, a day or more after `announce`.
    /// The sponsor has to approve.
    ///
    /// Trust: once the day is over the sponsor may do this at any moment, also on seeing a strike
    /// on its way. Hunters should strike before `leaves_at`.
    pub fn withdraw(env: Env, id: u32) {
        let mut bounty = open_bounty(&env, id);
        bounty.offer.sponsor.require_auth();
        if bounty.leaves_at == 0 {
            panic_with_error!(&env, Error::NotAnnounced)
        }
        if env.ledger().timestamp() < bounty.leaves_at {
            panic_with_error!(&env, Error::TooEarly)
        }
        bounty.status = Status::Withdrawn;
        save(&env, id, &bounty);
        pay(&env, &bounty.offer, &bounty.offer.sponsor);
        Withdrawn { id, sponsor: bounty.offer.sponsor, reward: bounty.offer.reward }.publish(&env);
    }

    /// The bounty with this number. One that is still open is not proof that its contract is safe.
    pub fn bounty(env: Env, id: u32) -> Bounty {
        env.storage()
            .persistent()
            .get(&Key::Bounty(id))
            .unwrap_or_else(|| panic_with_error!(&env, Error::NotFound))
    }

    /// The record of the attack that broke this bounty, if one did.
    pub fn trial(env: Env, id: u32) -> Option<Trial> {
        env.storage().persistent().get(&Key::Trial(id))
    }

    /// How many bounties were ever opened. They are numbered from 1.
    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap()
    }

    /// The fingerprint to seal: sha256 over the XDR of `(id, hunter, steps, salt)`.
    ///
    /// Trust: asking a server for this shows it the attack, so compute it locally. `salt` must be
    /// 32 random bytes that stay secret until the strike, or a short attack can be guessed.
    pub fn fingerprint(env: Env, id: u32, hunter: Address, steps: Vec<Step>, salt: BytesN<32>) -> BytesN<32> {
        let bytes = (id, hunter, steps, salt).to_xdr(&env);
        env.crypto().sha256(&bytes).to_bytes()
    }
}

fn open_bounty(env: &Env, id: u32) -> Bounty {
    let bounty = Arena::bounty(env.clone(), id);
    if bounty.status != Status::Open {
        panic_with_error!(env, Error::Closed)
    }
    bounty
}

fn check_length(env: &Env, steps: &Vec<Step>) {
    if steps.len() > MAX_STEPS {
        panic_with_error!(env, Error::TooManySteps)
    }
}

fn codes(env: &Env) -> Codes {
    let store = env.storage().instance();
    Codes { actor: store.get(&Key::Actor).unwrap(), coin: store.get(&Key::Coin).unwrap() }
}

/// Always called after the bounty was saved as closed.
fn pay(env: &Env, offer: &Offer, to: &Address) {
    if !send(env, offer, &env.current_contract_address(), to) {
        panic_with_error!(env, Error::CannotPay)
    }
}

/// Moves the reward. Says whether it worked, since the token's own error numbers overlap ours.
fn send(env: &Env, offer: &Offer, from: &Address, to: &Address) -> bool {
    let sent = TokenClient::new(env, &offer.token).try_transfer(from, to, &offer.reward);
    matches!(sent, Ok(Ok(())))
}

fn save(env: &Env, id: u32, bounty: &Bounty) {
    keep(env, &Key::Bounty(id), bounty);
    // Only the arena's own data, not its code: rent for the code would cost one unlucky caller
    // about 16 XLM. Whoever deploys the arena extends the code instead.
    env.deployer().extend_ttl_for_contract_instance(env.current_contract_address(), TTL_LOW, TTL_FULL);
}

fn keep<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage().persistent().extend_ttl(key, TTL_LOW, TTL_FULL);
}
