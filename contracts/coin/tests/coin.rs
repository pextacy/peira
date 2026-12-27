//! The play money. That a stranger's contract can't mint or move it is tested in the arena.
use coin::{Coin, CoinClient};
use soroban_sdk::{testutils::Address as _, Address, Env};

fn coin(env: &Env) -> (CoinClient<'_>, Address, Address) {
    env.mock_all_auths();
    let coin = CoinClient::new(env, &env.register(Coin, (Address::generate(env),)));
    let (a, b) = (Address::generate(env), Address::generate(env));
    coin.mint(&a, &100);
    (coin, a, b)
}

#[test]
fn moves_coins_and_makes_none() {
    let env = Env::default();
    let (coin, a, b) = coin(&env);
    coin.transfer(&a, &b, &30);
    coin.transfer(&a, &a, &70); // to yourself: changes nothing
    assert_eq!((coin.balance(&a), coin.balance(&b)), (70, 30));
}

#[test]
fn refuses_too_much_and_less_than_nothing() {
    let env = Env::default();
    let (coin, a, b) = coin(&env);
    assert!(coin.try_transfer(&a, &b, &101).is_err());
    assert!(coin.try_transfer(&a, &b, &-1).is_err());
    assert_eq!((coin.balance(&a), coin.balance(&b)), (100, 0));
}

#[test]
fn needs_the_owner_and_the_minter() {
    let env = Env::default();
    let (coin, a, b) = coin(&env);
    env.set_auths(&[]);
    assert!(coin.try_transfer(&a, &b, &1).is_err());
    assert!(coin.try_mint(&b, &1).is_err());
}
