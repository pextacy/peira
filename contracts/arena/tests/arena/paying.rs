//! When a strike is paid, and that it is paid once.
use crate::world::*;
use arena::{Arg, Error, Offer, Rule, Status};
use soroban_sdk::{vec, Address, IntoVal};

#[test]
fn a_strike_pays_the_hunter_without_any_approval() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.seal_and_wait(id, &w.hunter, &w.attack());
    w.no_signatures();
    let trial = w.arena.strike(&id, &w.hunter, &w.attack(), &w.bytes(1));
    assert!(w.env.auths().is_empty());

    assert_eq!((w.money(&w.hunter), w.locked(), w.status(id)), (FUNDS + REWARD, 0, Status::Broken));
    assert_eq!((&trial.hunter, &trial.steps), (&w.hunter, &w.attack()));
    let seen: Vec<_> = trial.moments.iter().map(|m| (m.victim, m.hunter, m.target, m.broken)).collect();
    assert_eq!(seen, [(0, 1000, 1000, false), (0, 0, 2000, false), (0, 0, 2000, false), (0, 2000, 0, true)]);
    // Anyone can inspect the broken copy: it is empty, and still owes the victim everything.
    let scene = &trial.scene;
    let left = [&scene.victim, &scene.hunter, &scene.target].map(|who| w.balance(&scene.coin, who));
    assert_eq!(left, [0, 2000, 0]);
    let victim = vec![&w.env, scene.victim.into_val(&w.env)];
    assert_eq!(w.env.invoke_contract::<i128>(&scene.target, &w.name("owed"), victim), 1000);
    assert_eq!(w.arena.trial(&id), Some(trial));
}

#[test]
fn the_reward_is_paid_once() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let other = w.arena.open(&w.vault()); // its reward must stay where it is
    let second = w.steps(&[w.deposit(Arg::Hunter, 500), w.give_self(Arg::Hunter, 500), w.withdraw(1000), w.withdraw(0)]);
    w.seal(id, &w.hunter, &w.attack());
    w.seal(id, &w.copier, &w.attack());
    w.seal(id, &w.hunter, &second);
    w.arena.announce(&id);
    w.pass(86_400);
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));

    let closed = Err(Some(Error::Closed));
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), closed);
    assert_eq!(w.strike(id, &w.copier, &w.attack()), closed);
    assert_eq!(w.strike(id, &w.hunter, &second), closed);
    assert_eq!(outcome(w.arena.try_withdraw(&id)), closed);
    assert_eq!(outcome(w.arena.try_announce(&id)), closed);
    assert_eq!((w.money(&w.hunter), w.money(&w.copier), w.locked()), (FUNDS + REWARD, 0, REWARD));
    assert_eq!(w.status(other), Status::Open);
}

#[test]
fn each_bounty_pays_in_its_own_token() {
    let w = world();
    let withdrawn = w.arena.open(&w.vault());
    let broken = w.arena.open(&Offer { token: w.other_token.clone(), reward: 70, ..w.vault() });
    // What the arena, the hunter and the sponsor have.
    let have = |token: &Address| [&w.arena.address, &w.hunter, &w.sponsor].map(|who| w.balance(token, who));
    assert_eq!(have(&w.token), [REWARD, FUNDS, FUNDS - REWARD]);
    assert_eq!(have(&w.other_token), [70, 0, FUNDS - 70]);

    w.seal_and_wait(broken, &w.hunter, &w.attack());
    assert_eq!(w.strike(broken, &w.hunter, &w.attack()), Ok(()));
    assert_eq!(have(&w.token), [REWARD, FUNDS, FUNDS - REWARD]);
    assert_eq!(have(&w.other_token), [0, 70, FUNDS - 70]);

    w.arena.announce(&withdrawn);
    w.pass(86_400);
    w.arena.withdraw(&withdrawn);
    assert_eq!(have(&w.token), [0, FUNDS, FUNDS]);
    assert_eq!(have(&w.other_token), [0, 70, FUNDS - 70]);
}

#[test]
fn a_strike_that_fails_changes_nothing() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let stuck = w.steps(&[w.deposit(Arg::Hunter, 1000), w.withdraw(2000)]);
    w.seal(id, &w.hunter, &w.honest());
    w.seal(id, &w.hunter, &stuck);
    w.seal_and_wait(id, &w.hunter, &w.attack());
    assert_eq!(w.strike(id, &w.hunter, &w.honest()), Err(Some(Error::RuleHolds)));
    assert_eq!(w.strike(id, &w.hunter, &stuck), Err(Some(Error::StepFailed)));
    assert_eq!((w.status(id), w.locked(), w.arena.trial(&id)), (Status::Open, REWARD, None));
    // The seal of a real attack is still good.
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
}

#[test]
fn no_profit_is_broken_by_one_coin_and_not_before() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let with_profit = |n: i128| w.steps(&[w.deposit(Arg::Hunter, 1000), w.give_self(Arg::Hunter, 1000), w.withdraw(1000 + n)]);
    assert!(!w.arena.rehearse(&id, &with_profit(0), &w.bytes(1)).broken);
    assert!(w.arena.rehearse(&id, &with_profit(1), &w.bytes(2)).broken);
}

#[test]
fn solvent_is_broken_when_one_coin_is_missing_and_not_before() {
    let w = world();
    // The vault holds the victim's 1,000 and owes the hunter whatever they gave themselves.
    let id = w.arena.open(&Offer { rule: Rule::Solvent(w.name("owed"), w.args(&[Arg::Hunter])), ..w.vault() });
    let owed = |deposit: i128, gift: i128| w.steps(&[w.deposit(Arg::Hunter, deposit), w.give_self(Arg::Hunter, gift)]);
    // Holds 2,000 and owes 2,000.
    assert!(!w.arena.rehearse(&id, &owed(1000, 1000), &w.bytes(1)).broken);
    let mut one_more = owed(1000, 1000);
    one_more.push_back(w.give_self(Arg::Hunter, 1));
    assert!(w.arena.rehearse(&id, &one_more, &w.bytes(2)).broken);
}

#[test]
fn the_checker_decides_with_its_own_eyes() {
    let w = world();
    // Broken when the victim could no longer leave with what they brought.
    let id = w.arena.open(&Offer { rule: Rule::Check(w.upload("checker")), ..w.vault() });
    w.seal(id, &w.hunter, &w.honest());
    w.seal_and_wait(id, &w.hunter, &w.attack());
    assert_eq!(w.strike(id, &w.hunter, &w.honest()), Err(Some(Error::RuleHolds)));
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
}

#[test]
fn the_checker_is_told_who_the_hunter_is() {
    let w = world();
    w.tell("rule", &w.name("richer"));
    let id = w.arena.open(&Offer { rule: Rule::Check(w.upload_hostile()), ..w.hostile() });
    let harmless = w.steps(&[w.step("nothing", &[], 0)]);
    assert!(!w.arena.rehearse(&id, &harmless, &w.bytes(1)).broken);
    // The hunter ends with 1,100 coins, the victim with 900.
    assert!(w.arena.rehearse(&id, &w.jackpot(), &w.bytes(2)).broken);
}

#[test]
fn only_the_end_counts() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let mut repaired = w.attack();
    repaired.push_back(w.deposit(Arg::Hunter, 1000));
    let rehearsal = w.arena.rehearse(&id, &repaired, &w.bytes(1));
    assert!(rehearsal.moments.get(3).unwrap().broken && !rehearsal.broken);
    w.seal_and_wait(id, &w.hunter, &repaired);
    assert_eq!(w.strike(id, &w.hunter, &repaired), Err(Some(Error::RuleHolds)));
}

#[test]
fn the_hunter_never_acts_as_the_victim() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let steal = w.steps(&[w.step("give", &[Arg::Victim, Arg::Hunter, Arg::Amount(1000)], 0)]);
    assert_eq!(w.arena.rehearse(&id, &steal, &w.bytes(1)).failed_step, Some(0));
}

#[test]
fn twelve_steps_fit_and_thirteen_are_refused() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let mut steps = w.steps(&[]);
    for _ in 0..9 {
        steps.push_back(w.deposit(Arg::Hunter, 1));
    }
    steps.append(&w.steps(&[w.deposit(Arg::Hunter, 991), w.give_self(Arg::Hunter, 1000), w.withdraw(2000)]));
    let mut too_many = steps.clone();
    too_many.push_front(w.deposit(Arg::Hunter, 1));
    w.seal(id, &w.hunter, &too_many);
    w.seal_and_wait(id, &w.hunter, &steps);
    assert_eq!(w.strike(id, &w.hunter, &too_many), Err(Some(Error::TooManySteps)));
    assert_eq!(outcome(w.arena.try_rehearse(&id, &too_many, &w.bytes(1))), Err(Some(Error::TooManySteps)));
    // The test network enforces the limits of one real transaction here.
    assert_eq!(w.strike(id, &w.hunter, &steps), Ok(()));
}
