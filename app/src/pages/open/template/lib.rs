#![no_std]
//! A check for a Peira bounty. After an attack the arena calls `broken` once, and pays if the
//! answer is true. If this contract fails or gives no answer, the attack doesn't count.
use soroban_sdk::{contract, contractclient, contractimpl, token::TokenClient, Address, Env};

/// The functions of your own contract that the check wants to ask. Change them to fit it.
#[contractclient(name = "TargetClient")]
pub trait Target {
    fn owed(env: Env, who: Address) -> i128;
}

#[contract]
pub struct Checker;

#[contractimpl]
impl Checker {
    /// `purse` is what the victim and the hunter each started with.
    /// This example: the victim, leaving now, must not have less than that.
    pub fn broken(env: Env, coin: Address, target: Address, victim: Address, _hunter: Address, purse: i128) -> bool {
        let coin = TokenClient::new(&env, &coin);
        let owed = TargetClient::new(&env, &target).owed(&victim);
        // The contract can't pay out more than it holds, whatever it says it owes.
        let payable = owed.min(coin.balance(&target));
        coin.balance(&victim) + payable < purse
    }
}
