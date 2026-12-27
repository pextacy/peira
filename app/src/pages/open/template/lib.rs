#![no_std]
//! A check for a Peira bounty. In every trial the arena asks the same copy of this contract several
//! times: once after the opening scene, and again after every step of the attack.
//! After the scene `broken` has to answer false. If it answers true or not at all, the bounty can't
//! be opened. After the attack only the last answer counts: true pays, and no answer doesn't.
//! So `broken` should only read, and keep nothing for the next time.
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
