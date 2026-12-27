#![no_std]
//! A vault with a planted bug: giving to yourself doubles your balance.
//! The bug is there on purpose, as an example for Peira. Do not use this code.
use soroban_sdk::{contract, contractimpl, symbol_short, token::TokenClient, Address, Env};

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    pub fn __constructor(env: Env, coin: Address) {
        env.storage().instance().set(&symbol_short!("coin"), &coin);
    }

    /// Puts coins into the vault.
    pub fn deposit(env: Env, who: Address, amount: i128) {
        who.require_auth();
        assert!(amount > 0);
        coin(&env).transfer(&who, &env.current_contract_address(), &amount);
        let had = Self::owed(env.clone(), who.clone());
        env.storage().persistent().set(&who, &(had + amount));
    }

    /// Hands part of your balance to somebody else. No coins move.
    pub fn give(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let f = Self::owed(env.clone(), from.clone());
        let t = Self::owed(env.clone(), to.clone());
        assert!(amount > 0 && f >= amount);
        env.storage().persistent().set(&from, &(f - amount));
        env.storage().persistent().set(&to, &(t + amount));
    }

    /// Takes coins out of the vault.
    pub fn withdraw(env: Env, who: Address, amount: i128) {
        who.require_auth();
        let had = Self::owed(env.clone(), who.clone());
        assert!(amount > 0 && had >= amount);
        env.storage().persistent().set(&who, &(had - amount));
        coin(&env).transfer(&env.current_contract_address(), &who, &amount);
    }

    /// What the vault owes this person.
    pub fn owed(env: Env, who: Address) -> i128 {
        env.storage().persistent().get(&who).unwrap_or(0)
    }
}

fn coin(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &env.storage().instance().get(&symbol_short!("coin")).unwrap())
}
