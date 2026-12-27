#![no_std]
//! Level 3: a staking pool. Rewards are split by how much each person has staked.
//!
//! This contract has a bug planted on purpose, as a puzzle for Peira. Do not use this code.
//! Spoiler: `stake` does not settle earlier rewards before it adds to an existing stake,
//! so the added coins also earn rewards that were shared out before they arrived.
use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

/// `per_coin` is stored multiplied by this, to keep the fractions.
const SCALE: i128 = 1_000_000_000;

#[contracttype]
enum Key {
    Coin,
    Pool,
    Account(Address),
}

#[contracttype]
#[derive(Clone)]
pub struct Pool {
    pub staked: i128,
    /// All rewards so far, for one staked coin.
    pub per_coin: i128,
}

#[contracttype]
#[derive(Clone)]
pub struct Account {
    pub stake: i128,
    /// Rewards settled but not yet claimed.
    pub earned: i128,
    /// The pool's `per_coin` when this account was last settled.
    pub seen: i128,
}

#[contract]
pub struct Staking;

#[contractimpl]
impl Staking {
    pub fn __constructor(env: Env, coin: Address) {
        env.storage().instance().set(&Key::Coin, &coin);
        env.storage().instance().set(&Key::Pool, &Pool { staked: 0, per_coin: 0 });
    }

    /// Adds coins to your stake.
    pub fn stake(env: Env, who: Address, amount: i128) {
        who.require_auth();
        assert!(amount > 0);
        coin(&env).transfer(&who, &env.current_contract_address(), &amount);
        let mut pool = Self::pool(env.clone());
        let mut account = Self::account(env.clone(), who.clone());
        if account.stake == 0 {
            // A new stake has no share in earlier rewards.
            account.seen = pool.per_coin;
        }
        account.stake += amount;
        pool.staked += amount;
        save(&env, &pool, &who, &account);
    }

    /// Shares out a reward among everybody who has a stake now. Anyone may pay one in.
    pub fn add_reward(env: Env, from: Address, amount: i128) {
        from.require_auth();
        let mut pool = Self::pool(env.clone());
        assert!(amount > 0 && pool.staked > 0);
        coin(&env).transfer(&from, &env.current_contract_address(), &amount);
        pool.per_coin += amount * SCALE / pool.staked;
        env.storage().instance().set(&Key::Pool, &pool);
    }

    /// Pays out your rewards.
    pub fn claim(env: Env, who: Address) {
        who.require_auth();
        let pool = Self::pool(env.clone());
        let mut account = settled(&pool, Self::account(env.clone(), who.clone()));
        let reward = account.earned;
        assert!(reward > 0);
        account.earned = 0;
        save(&env, &pool, &who, &account);
        coin(&env).transfer(&env.current_contract_address(), &who, &reward);
    }

    /// Takes coins out of your stake.
    pub fn unstake(env: Env, who: Address, amount: i128) {
        who.require_auth();
        let mut pool = Self::pool(env.clone());
        let mut account = settled(&pool, Self::account(env.clone(), who.clone()));
        assert!(amount > 0 && account.stake >= amount);
        account.stake -= amount;
        pool.staked -= amount;
        save(&env, &pool, &who, &account);
        coin(&env).transfer(&env.current_contract_address(), &who, &amount);
    }

    /// Stake and rewards together: what this person could take out.
    pub fn owed(env: Env, who: Address) -> i128 {
        let account = settled(&Self::pool(env.clone()), Self::account(env.clone(), who));
        account.stake + account.earned
    }

    pub fn pool(env: Env) -> Pool {
        env.storage().instance().get(&Key::Pool).unwrap()
    }

    pub fn account(env: Env, who: Address) -> Account {
        let none = Account { stake: 0, earned: 0, seen: 0 };
        env.storage().persistent().get(&Key::Account(who)).unwrap_or(none)
    }
}

/// The account with all rewards up to now added to `earned`.
fn settled(pool: &Pool, mut account: Account) -> Account {
    account.earned += account.stake * (pool.per_coin - account.seen) / SCALE;
    account.seen = pool.per_coin;
    account
}

fn save(env: &Env, pool: &Pool, who: &Address, account: &Account) {
    env.storage().instance().set(&Key::Pool, pool);
    env.storage().persistent().set(&Key::Account(who.clone()), account);
}

fn coin(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &env.storage().instance().get(&Key::Coin).unwrap())
}
