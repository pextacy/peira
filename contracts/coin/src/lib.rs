#![no_std]
//! Play money for one trial. It is worth nothing and exists only next to the copy it was made for.
//! It follows the usual token functions, without allowances and burning.
use soroban_sdk::{contract, contractimpl, symbol_short, Address, Env};

#[contract]
pub struct Coin;

#[contractimpl]
impl Coin {
    /// Remembers who may make new coins: the arena.
    pub fn __constructor(env: Env, minter: Address) {
        env.storage().instance().set(&symbol_short!("minter"), &minter);
    }

    /// Makes `amount` new coins for `to`. Only the arena can, and it does so before the scene starts.
    pub fn mint(env: Env, to: Address, amount: i128) {
        let minter: Address = env.storage().instance().get(&symbol_short!("minter")).unwrap();
        minter.require_auth();
        let had = Self::balance(env.clone(), to.clone());
        env.storage().persistent().set(&to, &(had + amount));
    }

    /// How many coins `id` holds.
    pub fn balance(env: Env, id: Address) -> i128 {
        env.storage().persistent().get(&id).unwrap_or(0)
    }

    /// Moves `amount` coins. The owner has to approve this exact transfer.
    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        assert!(amount >= 0);
        let sender = Self::balance(env.clone(), from.clone());
        assert!(sender >= amount);
        env.storage().persistent().set(&from, &(sender - amount));
        // Read only now, so that paying yourself changes nothing.
        let receiver = Self::balance(env.clone(), to.clone());
        env.storage().persistent().set(&to, &(receiver + amount));
    }

    /// Seven decimals, like XLM.
    pub fn decimals(_env: Env) -> u32 {
        7
    }
}
