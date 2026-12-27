//! Targets and checkers that try to do harm (tests/hostile).
use crate::world::*;
use arena::{Arg, Error, Offer, Rule, Status};

/// Another sponsor's reward is always locked too, so that there is something to steal.
fn world_with_a_treasure() -> World {
    let w = world();
    w.arena.open(&w.vault());
    w
}

#[test]
fn a_step_can_take_only_the_one_payment_it_was_allowed() {
    let w = world_with_a_treasure();
    let id = w.arena.open(&w.hostile());
    w.no_signatures();
    let (coin, hunter, victim, five) = (Arg::Coin, Arg::Hunter, Arg::Victim, Arg::Amount(5));
    let run = |nonce, step| {
        let rehearsal = w.arena.rehearse(&id, &w.steps(&[step]), &w.bytes(nonce));
        rehearsal.failed_step.is_none()
    };
    assert!(run(1, w.step("nothing", &[], 0)));
    assert!(run(2, w.step("take", &[coin.clone(), hunter.clone(), five.clone()], 5)));

    let harm = [
        w.step("take", &[coin.clone(), hunter.clone(), five.clone()], 4),
        w.step("take", &[coin.clone(), hunter.clone(), five.clone()], 6),
        w.step("take", &[coin.clone(), victim.clone(), five.clone()], 5),
        w.step("take_twice", &[coin.clone(), hunter.clone(), five.clone()], 5),
        w.step("divert", &[coin.clone(), hunter.clone(), victim.clone(), five], 5),
        w.step("command", &[coin.clone(), victim], 0),
        w.step("mint", &[coin, hunter], 0),
        w.step("drain", &[], 0),
        w.step("rob", &[], 0),
        w.step("reenter", &[], 0),
        w.step("deploy", &[], 0),
    ];
    for (nonce, step) in (10..).zip(&harm) {
        assert!(!run(nonce, step.clone()), "{step:?} was allowed");
    }
    assert_eq!((w.locked(), w.money(&w.hunter)), (2 * REWARD, FUNDS));

    // The steps are real: if everybody approved everything, they would all work.
    // Only calling back into the arena is impossible even then.
    w.env.mock_all_auths_allowing_non_root_auth();
    for (nonce, step) in (30..).zip(&harm) {
        assert_eq!(run(nonce, step.clone()), step.func != w.name("reenter"), "{step:?}");
    }
}

/// The same during a strike that would otherwise be paid.
#[test]
fn harm_makes_the_strike_fail_and_moves_nothing() {
    for harm in ["drain", "rob", "reenter", "deploy"] {
        let w = world_with_a_treasure();
        let id = w.arena.open(&w.hostile());
        let mut attack = w.jackpot();
        attack.push_back(w.step(harm, &[], 0));
        w.seal_and_wait(id, &w.hunter, &attack);
        w.no_signatures();
        assert_eq!(w.strike(id, &w.hunter, &attack), Err(Some(Error::StepFailed)), "{harm}");
        assert_eq!((w.locked(), w.money(&w.hunter), w.status(id)), (2 * REWARD, FUNDS, Status::Open));
    }
}

/// With only the approval that the app lets a sponsor sign.
#[test]
fn a_hostile_constructor_cannot_open() {
    for mood in ["fail", "drain", "reenter", "deploy"] {
        let w = world_with_a_treasure();
        let offer = w.hostile();
        w.tell("ctor", &w.name(mood));
        assert_eq!(w.open_signed(&offer), Err(None), "{mood}");
        assert_eq!((w.arena.count(), w.locked()), (1, REWARD));
    }
    let w = world_with_a_treasure();
    assert_eq!(w.open_signed(&w.hostile()), Ok(())); // so it was the mood
}

fn hostile_rules(w: &World) -> [Offer; 2] {
    let solvent = Rule::Solvent(w.name("owes"), w.args(&[Arg::Coin, Arg::Target]));
    [Offer { rule: solvent, ..w.hostile() }, Offer { rule: Rule::Check(w.upload_hostile()), ..w.hostile() }]
}

#[test]
fn a_rule_without_a_usable_answer_cannot_open() {
    for (mood, reason) in [
        ("fail", Error::RuleUnanswered),
        ("wrong", Error::RuleUnanswered),
        ("drain", Error::RuleUnanswered),
        ("reenter", Error::RuleUnanswered),
        ("deploy", Error::RuleUnanswered),
        ("broken", Error::BrokenAlready),
    ] {
        for kind in 0..2 {
            let w = world_with_a_treasure();
            let offer = hostile_rules(&w)[kind].clone();
            w.tell("rule", &w.name(mood));
            assert_eq!(w.open_signed(&offer), Err(Some(reason)), "{mood}, {:?}", offer.rule);
            assert_eq!((w.arena.count(), w.locked()), (1, REWARD));
        }
    }
}

/// A rule that stops answering during the attack never counts as broken.
#[test]
fn no_answer_is_not_a_break() {
    for mood in ["fail", "wrong", "drain", "reenter", "deploy", "broken"] {
        for kind in 0..2 {
            let w = world_with_a_treasure();
            let id = w.arena.open(&hostile_rules(&w)[kind]);
            let attack = w.steps(&[w.step("take", &[Arg::Coin, Arg::Hunter, Arg::Amount(1)], 1)]);
            w.seal_and_wait(id, &w.hunter, &attack);
            w.tell("later", &w.name(mood));
            w.no_signatures();
            let paid = if mood == "broken" { Ok(()) } else { Err(Some(Error::RuleHolds)) };
            assert_eq!(w.strike(id, &w.hunter, &attack), paid, "{mood}, {kind}");
            assert_eq!(w.locked(), if mood == "broken" { REWARD } else { 2 * REWARD });
        }
    }
}

/// A known limit, stated on `strike`: a target that looks outside the trial can fail on purpose
/// after a good rehearsal. That shows the attack, and whoever copies it can be paid.
/// What must hold even then: nothing is lost or paid by the failed strike.
#[test]
fn a_target_can_fail_on_purpose_and_the_attack_is_public_then() {
    let w = world();
    let id = w.arena.open(&w.hostile());
    let attack = w.jackpot();
    assert!(w.arena.rehearse(&id, &attack, &w.bytes(1)).broken);
    w.seal_and_wait(id, &w.hunter, &attack);
    w.tell("payout", &w.name("fail"));
    assert_eq!(w.strike(id, &w.hunter, &attack), Err(Some(Error::StepFailed)));
    assert_eq!((w.status(id), w.locked()), (Status::Open, REWARD));

    w.seal_and_wait(id, &w.copier, &attack);
    w.tell("payout", &w.name("calm"));
    assert_eq!(w.strike(id, &w.copier, &attack), Ok(()));
    assert_eq!((w.money(&w.copier), w.locked()), (REWARD, 0));
}
