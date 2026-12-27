#![no_std]
//! Level 1: savings that a trusted helper can draw from.
//!
//! This contract has a bug planted on purpose, as a puzzle for Peira. Do not use this code.
//! Spoiler: `allow` asks the helper for approval, not the owner whose savings are at stake.
use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

#[contracttype]
enum Key {
    Coin,
    Saved(Address),
    Allowed(Address, Address),
}

#[contract]
pub struct Savings;

#[contractimpl]
impl Savings {
    pub fn __constructor(env: Env, coin: Address) {
        env.storage().instance().set(&Key::Coin, &coin);
    }

    /// Puts coins into your savings.
    pub fn deposit(env: Env, owner: Address, amount: i128) {
        owner.require_auth();
        assert!(amount > 0);
        coin(&env).transfer(&owner, &env.current_contract_address(), &amount);
        let had = Self::saved(env.clone(), owner.clone());
        env.storage().persistent().set(&Key::Saved(owner), &(had + amount));
    }

    /// Lets a helper take up to `amount` from the owner's savings.
    pub fn allow(env: Env, owner: Address, helper: Address, amount: i128) {
        helper.require_auth();
        assert!(amount >= 0);
        env.storage().persistent().set(&Key::Allowed(owner, helper), &amount);
    }

    /// Takes coins out of your own savings.
    pub fn withdraw(env: Env, owner: Address, amount: i128) {
        owner.require_auth();
        pay(&env, &owner, &owner, amount);
    }

    /// Takes coins out of the owner's savings, as a helper they allowed.
    pub fn withdraw_for(env: Env, helper: Address, owner: Address, amount: i128) {
        helper.require_auth();
        let left = Self::allowed(env.clone(), owner.clone(), helper.clone());
        assert!(left >= amount);
        env.storage().persistent().set(&Key::Allowed(owner.clone(), helper.clone()), &(left - amount));
        pay(&env, &owner, &helper, amount);
    }

    pub fn saved(env: Env, owner: Address) -> i128 {
        env.storage().persistent().get(&Key::Saved(owner)).unwrap_or(0)
    }

    pub fn allowed(env: Env, owner: Address, helper: Address) -> i128 {
        env.storage().persistent().get(&Key::Allowed(owner, helper)).unwrap_or(0)
    }
}

fn pay(env: &Env, owner: &Address, to: &Address, amount: i128) {
    let had = Savings::saved(env.clone(), owner.clone());
    assert!(amount > 0 && had >= amount);
    env.storage().persistent().set(&Key::Saved(owner.clone()), &(had - amount));
    coin(env).transfer(&env.current_contract_address(), to, &amount);
}

fn coin(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &env.storage().instance().get(&Key::Coin).unwrap())
}
