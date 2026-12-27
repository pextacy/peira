#![no_std]
//! Level 2: an auction. Whoever is outbid can collect their coins again.
//!
//! This contract has a bug planted on purpose, as a puzzle for Peira. Do not use this code.
//! Spoiler: raising your own bid costs only the difference, but `bid` still books a refund
//! of the whole earlier bid, as if somebody else had outbid you.
use soroban_sdk::{contract, contractimpl, contracttype, token::TokenClient, Address, Env};

#[contracttype]
enum Key {
    Coin,
    Sale,
    Refund(Address),
    Refunds,
}

#[contracttype]
#[derive(Clone)]
pub struct Sale {
    pub seller: Address,
    pub minimum: i128,
    pub leader: Option<Address>,
    pub highest: i128,
    pub closed: bool,
}

#[contract]
pub struct Auction;

#[contractimpl]
impl Auction {
    pub fn __constructor(env: Env, coin: Address) {
        env.storage().instance().set(&Key::Coin, &coin);
    }

    /// Opens the auction. This can happen once.
    pub fn start(env: Env, seller: Address, minimum: i128) {
        seller.require_auth();
        assert!(minimum > 0 && !env.storage().instance().has(&Key::Sale));
        let sale = Sale { seller, minimum, leader: None, highest: 0, closed: false };
        env.storage().instance().set(&Key::Sale, &sale);
    }

    /// Bids `amount` in total. The leader pays only what they add to their own bid.
    pub fn bid(env: Env, who: Address, amount: i128) {
        who.require_auth();
        let mut sale = Self::sale(env.clone());
        assert!(!sale.closed && amount >= sale.minimum && amount > sale.highest);

        let already_paid = if sale.leader == Some(who.clone()) { sale.highest } else { 0 };
        coin(&env).transfer(&who, &env.current_contract_address(), &(amount - already_paid));

        if let Some(leader) = sale.leader {
            let refund = Self::refund_of(env.clone(), leader.clone());
            set_refund(&env, &leader, refund + sale.highest);
        }
        sale.leader = Some(who);
        sale.highest = amount;
        env.storage().instance().set(&Key::Sale, &sale);
    }

    /// Pays out the refund of somebody who was outbid.
    pub fn collect(env: Env, who: Address) {
        who.require_auth();
        let refund = Self::refund_of(env.clone(), who.clone());
        assert!(refund > 0);
        set_refund(&env, &who, 0);
        coin(&env).transfer(&env.current_contract_address(), &who, &refund);
    }

    /// Ends the auction and pays the highest bid to the seller.
    pub fn close(env: Env) {
        let mut sale = Self::sale(env.clone());
        sale.seller.require_auth();
        assert!(!sale.closed && sale.highest > 0);
        sale.closed = true;
        env.storage().instance().set(&Key::Sale, &sale);
        coin(&env).transfer(&env.current_contract_address(), &sale.seller, &sale.highest);
    }

    pub fn sale(env: Env) -> Sale {
        env.storage().instance().get(&Key::Sale).unwrap()
    }

    pub fn refund_of(env: Env, who: Address) -> i128 {
        env.storage().persistent().get(&Key::Refund(who)).unwrap_or(0)
    }

    /// Everything the auction still has to pay: the seller's price and all refunds.
    pub fn total_owed(env: Env) -> i128 {
        let sale = Self::sale(env.clone());
        let price = if sale.closed { 0 } else { sale.highest };
        price + refunds(&env)
    }
}

fn refunds(env: &Env) -> i128 {
    env.storage().instance().get(&Key::Refunds).unwrap_or(0)
}

fn set_refund(env: &Env, who: &Address, amount: i128) {
    let before = Auction::refund_of(env.clone(), who.clone());
    env.storage().instance().set(&Key::Refunds, &(refunds(env) - before + amount));
    env.storage().persistent().set(&Key::Refund(who.clone()), &amount);
}

fn coin(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &env.storage().instance().get(&Key::Coin).unwrap())
}
