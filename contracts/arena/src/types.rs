//! Everything the arena stores, takes and returns.
use soroban_sdk::{contractevent, contracttype, Address, BytesN, Symbol, Vec};

/// One argument of a call. The names stand for addresses that exist only inside a trial.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Arg {
    Victim,
    Hunter,
    Target,
    Coin,
    Amount(i128),
    Number(u32),
}

/// One call to the target. The target may take exactly `spend` coins from the caller on the way.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Step {
    pub func: Symbol,
    pub args: Vec<Arg>,
    pub spend: i128,
}

/// What must never break.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Rule {
    /// Broken when the hunter's actor holds more coins than it was given.
    NoProfit,
    /// Broken when the target holds fewer coins than this function of the target says it owes.
    /// The function should only read, and must return an `i128`.
    Solvent(Symbol, Vec<Arg>),
    /// Broken when a fresh copy of the sponsor's checker (this wasm hash) says so. See `Checker`.
    Check(BytesN<32>),
}

/// What the sponsor posts. It can't be changed afterwards.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Offer {
    pub sponsor: Address,
    pub token: Address,
    pub reward: i128,
    /// Wasm hash of the contract to attack.
    pub target: BytesN<32>,
    pub ctor: Vec<Arg>,
    /// The opening scene, played by the victim.
    pub setup: Vec<Step>,
    /// Coins that the victim and the hunter each start with.
    pub purse: i128,
    pub rule: Rule,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Open,
    Broken,
    Withdrawn,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Bounty {
    pub offer: Offer,
    pub status: Status,
    /// Number of seals. Sealing costs only a network fee, so this isn't a number of people.
    pub attempts: u32,
    /// When the sponsor may take the reward back, in Unix seconds. 0 means not announced.
    pub leaves_at: u64,
}

/// The four contracts of one trial.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Scene {
    pub coin: Address,
    pub target: Address,
    pub victim: Address,
    pub hunter: Address,
}

/// Who holds how many coins at one point of the trial, and whether the rule is broken there.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Moment {
    pub victim: i128,
    pub hunter: i128,
    pub target: i128,
    pub broken: bool,
}

/// The record of an attack that worked.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Trial {
    /// The real account that was paid, not the actor in `scene`.
    pub hunter: Address,
    pub steps: Vec<Step>,
    pub scene: Scene,
    /// The first is from before the attack, then there is one for each step.
    pub moments: Vec<Moment>,
}

/// What an attack would do.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rehearsal {
    pub moments: Vec<Moment>,
    /// The step that failed, counted from 0. Later steps were not run.
    pub failed_step: Option<u32>,
    /// True if every step ran and the rule is broken at the end.
    pub broken: bool,
}

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Actor,
    Coin,
    Tokens,
    Count,
    Bounty(u32),
    /// Bounty, hunter, fingerprint. Holds the ledger in which it was sealed.
    Seal(u32, Address, BytesN<32>),
    Trial(u32),
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub id: u32,
    pub sponsor: Address,
    pub token: Address,
    pub reward: i128,
}

#[contractevent]
pub struct Sealed {
    #[topic]
    pub id: u32,
    #[topic]
    pub hunter: Address,
    pub fingerprint: BytesN<32>,
}

#[contractevent]
pub struct Struck {
    #[topic]
    pub id: u32,
    #[topic]
    pub hunter: Address,
    pub token: Address,
    pub reward: i128,
    /// The copy that was broken. The network archives it after a while, on testnet about a week,
    /// unless somebody pays to keep it. Then it has to be restored before anyone can inspect it.
    pub target: Address,
}

#[contractevent]
pub struct Announced {
    #[topic]
    pub id: u32,
    pub leaves_at: u64,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub id: u32,
    pub sponsor: Address,
    pub reward: i128,
}
