//! A small network with an arena, a sponsor, two hunters and test money.
use arena::{ArenaClient, Arg, Error, Offer, Rule, Status, Step};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Bytes, BytesN, Env, IntoVal, InvokeError, Symbol, Val, Vec,
};
use std::{fmt::Debug, path::Path, process::Command, sync::OnceLock};

pub const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../");
pub const REWARD: i128 = 50;
/// What the sponsor and the hunter own at the start.
pub const FUNDS: i128 = 1000;
const START: u64 = 1_800_000_000;

pub fn wasm(name: &str) -> std::vec::Vec<u8> {
    let path = format!("{ROOT}target/wasm32v1-none/release/{name}.wasm");
    std::fs::read(&path).unwrap_or_else(|_| panic!("{path} is missing. Run `stellar contract build --locked` first."))
}

/// Builds a contract that has a workspace of its own, with the Stellar CLI.
fn build(manifest: &str, out: &str, name: &str) -> std::vec::Vec<u8> {
    let own = Path::new(ROOT).join(".tools/stellar");
    let out = Path::new(ROOT).join("target").join(out);
    let built = Command::new(if own.exists() { own.as_path() } else { Path::new("stellar") })
        .args(["contract", "build", "--locked", "--manifest-path"])
        .arg(Path::new(ROOT).join(manifest))
        .env("CARGO_TARGET_DIR", &out)
        .output()
        .expect("the Stellar CLI is missing");
    assert!(built.status.success(), "{manifest} didn't build: {}", String::from_utf8_lossy(&built.stderr));
    std::fs::read(out.join(format!("wasm32v1-none/release/{name}.wasm"))).unwrap()
}
fn hostile_wasm() -> &'static [u8] {
    static WASM: OnceLock<std::vec::Vec<u8>> = OnceLock::new();
    WASM.get_or_init(|| build("contracts/arena/tests/hostile/Cargo.toml", "hostile", "hostile"))
}
fn oz_vault_wasm() -> &'static [u8] {
    static WASM: OnceLock<std::vec::Vec<u8>> = OnceLock::new();
    WASM.get_or_init(|| build("examples/oz-vault/Cargo.toml", "oz", "oz_vault"))
}

/// Where `Outside` lives. The hostile contract has the same address built in.
const OUTSIDE: &str = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";

/// A contract the sponsor controls, outside of every trial. The hostile one asks it what to do.
#[contract]
pub struct Outside;
#[contractimpl]
impl Outside {
    pub fn get(env: Env, key: Symbol) -> Val {
        env.storage().instance().get(&key).unwrap()
    }
    pub fn set(env: Env, key: Symbol, value: Val) {
        env.storage().instance().set(&key, &value);
    }
}

pub struct World {
    pub env: Env,
    pub arena: ArenaClient<'static>,
    /// What rewards are paid in, unless a test says otherwise.
    pub token: Address,
    /// The arena allows this one too. Only the sponsor has any.
    pub other_token: Address,
    pub sponsor: Address,
    pub hunter: Address,
    /// Somebody who copies what others reveal.
    pub copier: Address,
}

/// In a new world every signature is given. `no_signatures` ends that.
pub fn world() -> World {
    let env = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    // The bookkeeping of the test itself has no limit. Each call is still held to the limits of
    // a mainnet transaction, which the SDK enforces separately.
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| {
        l.timestamp = START;
        l.sequence_number = 1000;
    });
    let [token, other_token] = [(); 2].map(|_| env.register_stellar_asset_contract_v2(Address::generate(&env)).address());
    let actor = upload(&env, &wasm("actor"));
    let tokens = vec![&env, token.clone(), other_token.clone()];
    let arena = env.register(&wasm("arena")[..], (actor.clone(), upload(&env, &wasm("coin")), tokens));
    let w = World {
        arena: ArenaClient::new(&env, &arena),
        token,
        other_token,
        sponsor: Address::generate(&env),
        hunter: Address::generate(&env),
        copier: Address::generate(&env),
        env,
    };
    for person in [&w.sponsor, &w.hunter] {
        StellarAssetClient::new(&w.env, &w.token).mint(person, &FUNDS);
    }
    StellarAssetClient::new(&w.env, &w.other_token).mint(&w.sponsor, &FUNDS);
    let outside = Address::from_str(&w.env, OUTSIDE);
    w.env.register_at(&outside, Outside, ());
    w.tell("arena", &arena);
    w.tell("token", &w.token);
    w.tell("person", &w.hunter);
    w.tell("actor", &actor);
    for key in ["ctor", "rule", "later", "payout"] {
        w.tell(key, &w.name("calm"));
    }
    w
}

fn upload(env: &Env, code: &[u8]) -> BytesN<32> {
    env.deployer().upload_contract_wasm(Bytes::from_slice(env, code))
}

impl World {
    pub fn name(&self, text: &str) -> Symbol {
        Symbol::new(&self.env, text)
    }
    pub fn bytes(&self, byte: u8) -> BytesN<32> {
        BytesN::from_array(&self.env, &[byte; 32])
    }
    pub fn upload(&self, name: &str) -> BytesN<32> {
        upload(&self.env, &wasm(name))
    }
    pub fn upload_hostile(&self) -> BytesN<32> {
        upload(&self.env, hostile_wasm())
    }
    pub fn upload_oz_vault(&self) -> BytesN<32> {
        upload(&self.env, oz_vault_wasm())
    }
    /// Changes something in `Outside`.
    pub fn tell(&self, key: &str, value: &impl IntoVal<Env, Val>) {
        let outside = Address::from_str(&self.env, OUTSIDE);
        OutsideClient::new(&self.env, &outside).set(&self.name(key), &value.into_val(&self.env));
    }

    pub fn args(&self, args: &[Arg]) -> Vec<Arg> {
        Vec::from_slice(&self.env, args)
    }
    pub fn step(&self, func: &str, args: &[Arg], spend: i128) -> Step {
        Step { func: self.name(func), args: self.args(args), spend }
    }
    pub fn steps(&self, steps: &[Step]) -> Vec<Step> {
        Vec::from_slice(&self.env, steps)
    }
    pub fn deposit(&self, who: Arg, amount: i128) -> Step {
        self.step("deposit", &[who, Arg::Amount(amount)], amount)
    }
    pub fn give_self(&self, who: Arg, amount: i128) -> Step {
        self.step("give", &[who.clone(), who, Arg::Amount(amount)], 0)
    }
    pub fn withdraw(&self, amount: i128) -> Step {
        self.step("withdraw", &[Arg::Hunter, Arg::Amount(amount)], 0)
    }
    /// The attack on the vault.
    pub fn attack(&self) -> Vec<Step> {
        self.steps(&[self.deposit(Arg::Hunter, 1000), self.give_self(Arg::Hunter, 1000), self.withdraw(2000)])
    }
    pub fn honest(&self) -> Vec<Step> {
        self.steps(&[self.deposit(Arg::Hunter, 1000), self.withdraw(1000)])
    }

    /// The vault with the planted bug. The victim has deposited everything.
    pub fn vault(&self) -> Offer {
        Offer {
            sponsor: self.sponsor.clone(),
            token: self.token.clone(),
            reward: REWARD,
            target: self.upload("vault"),
            ctor: self.args(&[Arg::Coin]),
            setup: self.steps(&[self.deposit(Arg::Victim, 1000)]),
            purse: 1000,
            rule: Rule::NoProfit,
        }
    }
    /// The hostile contract. The victim has paid it 100.
    pub fn hostile(&self) -> Offer {
        Offer {
            target: self.upload_hostile(),
            ctor: self.args(&[]),
            setup: self.steps(&[self.step("take", &[Arg::Coin, Arg::Victim, Arg::Amount(100)], 100)]),
            ..self.vault()
        }
    }
    /// The hostile contract hands the victim's coins to the hunter, if it is in the mood.
    pub fn jackpot(&self) -> Vec<Step> {
        self.steps(&[self.step("pay_out", &[Arg::Coin, Arg::Hunter, Arg::Amount(100)], 0)])
    }

    /// Seals with the salt 1, 1, 1, …
    pub fn seal(&self, id: u32, who: &Address, attack: &Vec<Step>) {
        self.arena.seal(&id, who, &self.arena.fingerprint(&id, who, attack, &self.bytes(1)));
    }
    /// Seals, and waits for the next ledger.
    pub fn seal_and_wait(&self, id: u32, who: &Address, attack: &Vec<Step>) {
        self.seal(id, who, attack);
        self.next_ledger();
    }
    /// The outcome of a strike with the salt 1, 1, 1, …
    pub fn strike(&self, id: u32, who: &Address, attack: &Vec<Step>) -> Result<(), Option<Error>> {
        outcome(self.arena.try_strike(&id, who, attack, &self.bytes(1)))
    }

    pub fn next_ledger(&self) {
        self.pass(5);
    }
    pub fn pass(&self, seconds: u64) {
        self.env.ledger().with_mut(|l| {
            l.sequence_number += 1;
            l.timestamp += seconds;
        });
    }
    pub fn no_signatures(&self) {
        self.env.set_auths(&[]);
    }
    /// Opens with nothing but the approval the app allows: this call, and this one transfer.
    pub fn open_signed(&self, offer: &Offer) -> Result<(), Option<Error>> {
        let (env, arena) = (&self.env, &self.arena.address);
        let transfer = MockAuthInvoke {
            contract: &offer.token,
            fn_name: "transfer",
            args: (&offer.sponsor, arena, offer.reward).into_val(env),
            sub_invokes: &[],
        };
        let open = MockAuthInvoke {
            contract: arena,
            fn_name: "open",
            args: (offer.clone(),).into_val(env),
            sub_invokes: &[transfer],
        };
        outcome(self.arena.mock_auths(&[MockAuth { address: &offer.sponsor, invoke: &open }]).try_open(offer))
    }

    pub fn money(&self, who: &Address) -> i128 {
        self.balance(&self.token, who)
    }
    pub fn balance(&self, token: &Address, who: &Address) -> i128 {
        TokenClient::new(&self.env, token).balance(who)
    }
    /// All rewards that are locked now.
    pub fn locked(&self) -> i128 {
        self.money(&self.arena.address)
    }
    pub fn status(&self, id: u32) -> Status {
        self.arena.bounty(&id).status
    }
}

/// Ok, or the arena's reason. `Err(None)` means that the network itself stopped the call.
pub fn outcome<T, C: Debug>(result: Result<Result<T, C>, Result<soroban_sdk::Error, InvokeError>>) -> Result<(), Option<Error>> {
    match result {
        Ok(value) => {
            value.expect("the answer has the wrong type");
            Ok(())
        }
        Err(Ok(error)) => Err(Error::try_from(error).ok()),
        Err(Err(_)) => Err(None),
    }
}
