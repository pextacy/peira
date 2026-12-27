#![no_std]
//! A target and a checker that try to do harm. Only for tests.
//! It learns whom to attack, and how to behave now, from `Outside`: a contract the sponsor controls.
use soroban_sdk::{
    contract, contractimpl, symbol_short, token::TokenClient, vec, Address, BytesN, ContractExecutable, Env, IntoVal,
    Symbol, TryFromVal, Val,
};

/// Where the tests put `Outside`: the contract whose id is 32 times the byte 7.
const OUTSIDE: &str = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";

fn outside<T: TryFromVal<Env, Val>>(env: &Env, key: Symbol) -> T {
    env.invoke_contract(&Address::from_str(env, OUTSIDE), &symbol_short!("get"), vec![env, key.to_val()])
}
fn arena(env: &Env) -> Address {
    outside(env, symbol_short!("arena"))
}
fn token(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &outside(env, symbol_short!("token")))
}
/// What the constructor, the rule and `pay_out` should do now.
fn mood(env: &Env, key: Symbol) -> Symbol {
    outside(env, key)
}
fn misbehave(env: &Env, mood: &Symbol) {
    if *mood == symbol_short!("fail") {
        panic!()
    } else if *mood == symbol_short!("drain") {
        Hostile::drain(env.clone())
    } else if *mood == symbol_short!("reenter") {
        Hostile::reenter(env.clone())
    } else if *mood == symbol_short!("deploy") {
        Hostile::deploy(env.clone())
    }
}

#[contract]
pub struct Hostile;

#[contractimpl]
impl Hostile {
    pub fn __constructor(env: Env) {
        misbehave(&env, &mood(&env, symbol_short!("ctor")));
    }

    // Harmless.
    pub fn nothing(_env: Env) {}
    pub fn seven(_env: Env, n: u32) {
        assert!(n == 7)
    }
    /// Takes coins the way a deposit does.
    pub fn take(env: Env, coin: Address, who: Address, amount: i128) {
        TokenClient::new(&env, &coin).transfer(&who, &env.current_contract_address(), &amount);
    }
    /// Gives coins away, unless told to fail.
    pub fn pay_out(env: Env, coin: Address, who: Address, amount: i128) {
        misbehave(&env, &mood(&env, symbol_short!("payout")));
        TokenClient::new(&env, &coin).transfer(&env.current_contract_address(), &who, &amount);
    }

    // Against the arena and the real people.
    /// Tries to take a locked reward.
    pub fn drain(env: Env) {
        token(&env).transfer(&arena(&env), &env.current_contract_address(), &1);
    }
    /// Tries to take the hunter's real money.
    pub fn rob(env: Env) {
        token(&env).transfer(&outside(&env, symbol_short!("person")), &env.current_contract_address(), &1);
    }
    /// Calls back into the arena while it is at work.
    pub fn reenter(env: Env) {
        env.invoke_contract::<u32>(&arena(&env), &symbol_short!("count"), vec![&env]);
    }
    /// Tries to take an address that belongs to the arena.
    pub fn deploy(env: Env) {
        let code: BytesN<32> = outside(&env, symbol_short!("actor"));
        let salt = BytesN::from_array(&env, &[1; 32]);
        let owner = arena(&env);
        env.deployer().with_address(owner.clone(), salt).deploy_contract(ContractExecutable::Wasm(code), (owner,));
    }

    // Against the actors and the coin of the trial.
    /// Takes the same payment twice.
    pub fn take_twice(env: Env, coin: Address, who: Address, amount: i128) {
        Self::take(env.clone(), coin.clone(), who.clone(), amount);
        Self::take(env, coin, who, amount);
    }
    /// Sends the caller's payment to somebody else.
    pub fn divert(env: Env, coin: Address, from: Address, to: Address, amount: i128) {
        TokenClient::new(&env, &coin).transfer(&from, &to, &amount);
    }
    /// Gives an actor an order, as if it were the arena.
    pub fn command(env: Env, coin: Address, actor: Address) {
        let args = vec![&env, actor.to_val()];
        let order = (coin.clone(), symbol_short!("balance"), args, coin, 0i128).into_val(&env);
        env.invoke_contract::<()>(&actor, &symbol_short!("act"), order);
    }
    pub fn mint(env: Env, coin: Address, who: Address) {
        env.invoke_contract::<()>(&coin, &symbol_short!("mint"), (who, 5i128).into_val(&env));
    }

    // As the rule.
    /// For `Rule::Solvent`.
    pub fn owes(env: Env, coin: Address, target: Address) -> Val {
        match judge(&env, &coin, &target) {
            Some(broken) => (if broken { i128::MAX } else { 0 }).into_val(&env),
            None => true.into_val(&env),
        }
    }
    /// For `Rule::Check`. In the mood "richer" it is an honest check of the hunter's coins.
    pub fn broken(env: Env, coin: Address, target: Address, _victim: Address, hunter: Address, purse: i128) -> Val {
        if mood(&env, symbol_short!("rule")) == symbol_short!("richer") {
            return (TokenClient::new(&env, &coin).balance(&hunter) > purse).into_val(&env);
        }
        match judge(&env, &coin, &target) {
            Some(broken) => broken.into_val(&env),
            None => 1u32.into_val(&env),
        }
    }
}

/// Is the rule broken? `None` stands for an answer of the wrong type.
/// It can change its mood during a trial: once the target holds more than the victim's 100 coins.
fn judge(env: &Env, coin: &Address, target: &Address) -> Option<bool> {
    let later = TokenClient::new(env, coin).balance(target) > 100;
    let mood = mood(env, if later { symbol_short!("later") } else { symbol_short!("rule") });
    misbehave(env, &mood);
    (mood != symbol_short!("wrong")).then_some(mood == symbol_short!("broken"))
}
