//! One trial: fresh copies, the opening scene, the attack, and the rule.
//!
//! The target and the checker are strangers' code. While they run, the network lets nobody call
//! back into the arena, and the arena never approves anything on its own behalf, so they can't
//! touch the locked rewards. Everything they can reach was made for this trial.
use crate::{
    errors::Error,
    types::{Arg, Moment, Offer, Rule, Scene, Step},
};
use soroban_sdk::{
    contractclient, panic_with_error, vec, Address, Bytes, BytesN, ContractExecutable, Env, IntoVal, InvokeError,
    Symbol, Val, Vec,
};

pub const MAX_STEPS: u32 = 12;

#[contractclient(name = "ActorClient")]
#[allow(dead_code)]
trait Actor {
    fn act(env: Env, target: Address, func: Symbol, args: Vec<Val>, coin: Address, spend: i128);
}

#[contractclient(name = "CoinClient")]
#[allow(dead_code)]
trait Coin {
    fn mint(env: Env, to: Address, amount: i128);
    fn balance(env: Env, id: Address) -> i128;
}

/// What a sponsor's checker has to offer. Its constructor, if any, takes no arguments.
/// It is asked once before the attack and once after each step, always the same copy.
#[contractclient(name = "CheckerClient")]
#[allow(dead_code)]
trait Checker {
    fn broken(env: Env, coin: Address, target: Address, victim: Address, hunter: Address, purse: i128) -> bool;
}

/// The wasm that every trial uses, whatever the bounty.
pub struct Codes {
    pub actor: BytesN<32>,
    pub coin: BytesN<32>,
}

/// Decides the addresses of the copies. Each kind of run has its own tag, so one kind can never
/// take an address that another needs.
pub struct Seed {
    tag: &'static [u8],
    value: BytesN<32>,
}

impl Seed {
    pub fn open(env: &Env, id: u32) -> Self {
        let mut value = [0; 32];
        value[28..].copy_from_slice(&id.to_be_bytes());
        Self { tag: b"peira:open", value: BytesN::from_array(env, &value) }
    }

    pub fn strike(fingerprint: BytesN<32>) -> Self {
        Self { tag: b"peira:strike", value: fingerprint }
    }

    pub fn rehearse(nonce: BytesN<32>) -> Self {
        Self { tag: b"peira:rehearse", value: nonce }
    }

    fn salt(&self, env: &Env, part: u8) -> BytesN<32> {
        let mut bytes = Bytes::from_slice(env, self.tag);
        bytes.append(self.value.as_ref());
        bytes.push_back(part);
        env.crypto().sha256(&bytes).to_bytes()
    }
}

/// A trial that is set up and waiting for the attack.
pub struct Stage<'a> {
    env: &'a Env,
    offer: &'a Offer,
    pub scene: Scene,
    checker: Option<Address>,
    /// Before the attack, then after each step that ran.
    pub moments: Vec<Moment>,
}

impl<'a> Stage<'a> {
    /// Makes the copies, hands out the purses and plays the opening scene.
    /// Refuses if the scene fails, or if the rule doesn't clearly hold at the end of it.
    pub fn set(env: &'a Env, offer: &'a Offer, codes: Codes, seed: Seed) -> Self {
        let arena = env.current_contract_address();
        let copy = |part| env.deployer().with_current_contract(seed.salt(env, part));
        let wasm = |hash: &BytesN<32>| ContractExecutable::Wasm(hash.clone());

        let scene = Scene {
            coin: copy(0).deploy_contract(wasm(&codes.coin), (arena.clone(),)),
            victim: copy(1).deploy_contract(wasm(&codes.actor), (arena.clone(),)),
            hunter: copy(2).deploy_contract(wasm(&codes.actor), (arena,)),
            target: copy(3).deployed_address(), // its own constructor may ask for it
        };
        copy(3).deploy_contract(wasm(&offer.target), fill(env, &scene, &offer.ctor));
        let checker = match &offer.rule {
            Rule::Check(hash) => Some(copy(4).deploy_contract(wasm(hash), ())),
            _ => None,
        };

        let coin = CoinClient::new(env, &scene.coin);
        coin.mint(&scene.victim, &offer.purse);
        coin.mint(&scene.hunter, &offer.purse);

        let mut stage = Self { env, offer, scene, checker, moments: vec![env] };
        for step in offer.setup.iter() {
            if !stage.act(&stage.scene.victim, step) {
                panic_with_error!(env, Error::SceneFailed)
            }
        }
        match stage.watch() {
            Some(false) => stage,
            Some(true) => panic_with_error!(env, Error::BrokenAlready),
            None => panic_with_error!(env, Error::RuleUnanswered),
        }
    }

    /// Runs the attack as the hunter's actor. Stops at the first step that fails and returns its
    /// number; what that step did is undone.
    pub fn attack(&mut self, steps: &Vec<Step>) -> Option<u32> {
        for (i, step) in (0u32..).zip(steps.iter()) {
            if !self.act(&self.scene.hunter, step) {
                return Some(i);
            }
            self.watch();
        }
        None
    }

    /// Whether the rule is broken now. Only the end counts: whoever broke the rule earlier and
    /// then repaired it can send the same attack without the last steps.
    pub fn broken(&self) -> bool {
        self.moments.last().is_some_and(|m| m.broken)
    }

    fn act(&self, who: &Address, step: Step) -> bool {
        let args = fill(self.env, &self.scene, &step.args);
        let done = ActorClient::new(self.env, who).try_act(
            &self.scene.target,
            &step.func,
            &args,
            &self.scene.coin,
            &step.spend,
        );
        matches!(done, Ok(Ok(())))
    }

    /// Writes down the balances and asks the rule. Returns its answer, if it gave one.
    /// No answer never counts as broken, and doesn't stop an attack that is under way.
    fn watch(&mut self) -> Option<bool> {
        let coin = CoinClient::new(self.env, &self.scene.coin);
        let mut now = Moment {
            victim: coin.balance(&self.scene.victim),
            hunter: coin.balance(&self.scene.hunter),
            target: coin.balance(&self.scene.target),
            broken: false,
        };
        let answer = self.ask(&now);
        now.broken = answer == Some(true);
        self.moments.push_back(now);
        answer
    }

    fn ask(&self, now: &Moment) -> Option<bool> {
        let (env, s) = (self.env, &self.scene);
        match &self.offer.rule {
            Rule::NoProfit => Some(now.hunter > self.offer.purse),
            Rule::Solvent(func, args) => {
                let owed = env.try_invoke_contract::<i128, InvokeError>(&s.target, func, fill(env, s, args));
                Some(now.target < owed.ok()?.ok()?)
            }
            Rule::Check(_) => CheckerClient::new(env, self.checker.as_ref()?)
                .try_broken(&s.coin, &s.target, &s.victim, &s.hunter, &self.offer.purse)
                .ok()?
                .ok(),
        }
    }
}

/// Puts the addresses of this trial in place of the names.
fn fill(env: &Env, scene: &Scene, args: &Vec<Arg>) -> Vec<Val> {
    let mut out = vec![env];
    for arg in args.iter() {
        out.push_back(match arg {
            Arg::Victim => scene.victim.into_val(env),
            Arg::Hunter => scene.hunter.into_val(env),
            Arg::Target => scene.target.into_val(env),
            Arg::Coin => scene.coin.into_val(env),
            Arg::Amount(n) => n.into_val(env),
            Arg::Number(n) => n.into_val(env),
        });
    }
    out
}
