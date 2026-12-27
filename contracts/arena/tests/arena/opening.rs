//! Which bounties the arena takes.
use crate::world::*;
use arena::{Arg, Error, Offer, Rule, Status};
use soroban_sdk::{testutils::Address as _, Address, String, Vec};

fn refused(change: impl Fn(&World, &mut Offer), reason: Option<Error>) {
    let w = world();
    let mut offer = w.vault();
    change(&w, &mut offer);
    assert_eq!(outcome(w.arena.try_open(&offer)), Err(reason));
    // Nothing is opened, and nothing is locked.
    assert_eq!((w.arena.count(), w.locked(), w.money(&w.sponsor)), (0, 0, FUNDS));
}

#[test]
fn locks_the_reward() {
    let w = world();
    let offer = w.vault();
    assert_eq!(w.open_signed(&offer), Ok(()));
    assert_eq!((w.arena.count(), w.locked(), w.money(&w.sponsor)), (1, REWARD, FUNDS - REWARD));
    let bounty = w.arena.bounty(&1);
    assert_eq!((bounty.offer, bounty.status, bounty.attempts, bounty.leaves_at), (offer, Status::Open, 0, 0));
    assert_eq!(w.arena.trial(&1), None);
}

#[test]
fn needs_the_sponsor() {
    let w = world();
    let offer = w.vault();
    w.no_signatures();
    assert!(w.arena.try_open(&offer).is_err());
    assert_eq!((w.arena.count(), w.locked()), (0, 0));
}

#[test]
fn bad_terms() {
    refused(|_, o| o.reward = 0, Some(Error::BadReward));
    refused(|_, o| o.reward = -1, Some(Error::BadReward));
    refused(|_, o| o.reward = FUNDS + 1, Some(Error::CannotLock));
    refused(|_, o| o.purse = 0, Some(Error::BadPurse));
    refused(|_, o| o.purse = i128::MAX / 2 + 1, Some(Error::BadPurse));
    refused(|w, o| o.token = Address::generate(&w.env), Some(Error::TokenNotAllowed));
    refused(|w, o| o.target = w.bytes(9), None); // no such code
}

#[test]
fn unfair_scenes() {
    refused(|w, o| o.setup = w.steps(&[w.step("missing", &[], 0)]), Some(Error::SceneFailed));
    refused(|w, o| o.setup = w.steps(&[w.deposit(Arg::Victim, 1001)]), Some(Error::SceneFailed));
    // The victim is the only one who acts in the scene.
    refused(|w, o| o.setup = w.steps(&[w.deposit(Arg::Hunter, 1)]), Some(Error::SceneFailed));
    // The victim plays the planted bug: the vault owes 1,000 and holds 500 before any attack.
    let already_broken = |w: &World, o: &mut Offer| {
        o.rule = Rule::Solvent(w.name("owed"), w.args(&[Arg::Victim]));
        o.setup = w.steps(&[w.deposit(Arg::Victim, 500), w.give_self(Arg::Victim, 500)]);
    };
    refused(already_broken, Some(Error::BrokenAlready));
    // The scene hands the victim's coins to the hunter, who has a profit before any attack.
    let gift = |w: &World, o: &mut Offer| {
        let take = w.step("take", &[Arg::Coin, Arg::Victim, Arg::Amount(100)], 100);
        let pay_out = w.step("pay_out", &[Arg::Coin, Arg::Hunter, Arg::Amount(100)], 0);
        *o = Offer { setup: w.steps(&[take, pay_out]), ..w.hostile() };
    };
    refused(gift, Some(Error::BrokenAlready));
    refused(|w, o| o.rule = Rule::Solvent(w.name("missing"), w.args(&[])), Some(Error::RuleUnanswered));
    refused(|w, o| o.rule = Rule::Check(w.upload("vault")), None); // its constructor needs a coin
}

#[test]
fn at_most_twelve_steps() {
    let coins = |w: &World, n: u32| Vec::from_iter(&w.env, (0..n).map(|_| w.deposit(Arg::Victim, 1)));
    refused(|w, o| o.setup = coins(w, 13), Some(Error::TooManySteps));
    let w = world();
    w.arena.open(&Offer { setup: coins(&w, 12), ..w.vault() });
}

#[test]
fn nothing_is_paid_to_somebody_who_cannot_receive_it() {
    let w = world();
    let id = w.arena.open(&w.vault());
    // An ordinary account without a trustline for the token.
    let hunter = Address::from_string(&String::from_str(&w.env, "GAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSH7S"));
    w.seal_and_wait(id, &hunter, &w.attack());
    assert_eq!(w.strike(id, &hunter, &w.attack()), Err(Some(Error::CannotPay)));
    assert_eq!((w.status(id), w.locked()), (Status::Open, REWARD));
}
