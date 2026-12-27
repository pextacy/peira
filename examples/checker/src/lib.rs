#![no_std]
//! The sponsor's own check for level 3: the victim must never go home with less than
//! they came with. This contract has no planted bug; the one in level 3 is planted.
use soroban_sdk::{contract, contractclient, contractimpl, token::TokenClient, Address, Env};

#[contractclient(name = "PoolClient")]
pub trait Pool {
    fn owed(env: Env, who: Address) -> i128;
}

#[contract]
pub struct Checker;

#[contractimpl]
impl Checker {
    /// True if the victim, leaving now, would have fewer coins than the `purse` they started with.
    /// The pool can't pay out more than it holds, whatever it says it owes.
    pub fn broken(env: Env, coin: Address, target: Address, victim: Address, _hunter: Address, purse: i128) -> bool {
        let coin = TokenClient::new(&env, &coin);
        let owed = PoolClient::new(&env, &target).owed(&victim);
        let payable = owed.min(coin.balance(&target));
        coin.balance(&victim) + payable < purse
    }
}
