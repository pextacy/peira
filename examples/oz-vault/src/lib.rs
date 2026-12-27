#![no_std]
//! The tokenized vault of OpenZeppelin's Stellar library, version 0.8.0, ready for a Peira trial.
//! All of the vault's logic is the library's. Only the constructor differs from their example:
//! Peira can't fill in text, so the name and the symbol are fixed here.
//! This is not made or endorsed by OpenZeppelin. No bug is planted.
use soroban_sdk::{contract, contractimpl, Address, Env, MuxedAddress, String};
use stellar_tokens::{
    fungible::{
        total_supply::{FungibleTotalSupply, TotalSupply},
        Base, Compose, FungibleToken,
    },
    vault::{FungibleVault, Vault},
};

#[contract]
pub struct OzVault;

#[contractimpl]
impl OzVault {
    /// `asset` is the coin that people deposit. Shares have as many decimals as the coin.
    pub fn __constructor(e: &Env, asset: Address) {
        Vault::set_asset(e, asset);
        Vault::set_decimals_offset(e, 0);
        Base::set_metadata(e, Vault::decimals(e), String::from_str(e, "Vault Share"), String::from_str(e, "SHARE"));
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for OzVault {
    type ContractType = Compose<(Vault, TotalSupply)>;

    fn decimals(e: &Env) -> u32 {
        Vault::decimals(e)
    }
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for OzVault {}

#[contractimpl(contracttrait)]
impl FungibleVault for OzVault {}
