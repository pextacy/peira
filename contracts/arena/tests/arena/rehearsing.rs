//! Rehearsals: the same trial as a strike, but nothing is paid and nothing is in the way.
//! They are meant to be simulated. Here they are really sent, which is the worst case.
use crate::world::*;
use arena::{Arg, Error, Status};
use soroban_sdk::BytesN;

#[test]
fn says_what_a_strike_would_do_and_pays_nothing() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.no_signatures();
    let rehearsal = w.arena.rehearse(&id, &w.attack(), &w.bytes(1));
    assert!(rehearsal.broken && rehearsal.failed_step.is_none());
    assert_eq!((w.status(id), w.locked(), w.arena.bounty(&id).attempts), (Status::Open, REWARD, 0));

    w.env.mock_all_auths();
    w.seal_and_wait(id, &w.hunter, &w.attack());
    let trial = w.arena.strike(&id, &w.hunter, &w.attack(), &w.bytes(1));
    assert_eq!(trial.moments, rehearsal.moments);
    // Also after the bounty is closed.
    assert!(w.arena.rehearse(&id, &w.attack(), &w.bytes(2)).broken);
}

#[test]
fn names_the_step_that_failed() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let steps = w.steps(&[w.deposit(Arg::Hunter, 1000), w.withdraw(1001), w.withdraw(1000)]);
    let rehearsal = w.arena.rehearse(&id, &steps, &w.bytes(1));
    assert_eq!((rehearsal.failed_step, rehearsal.moments.len(), rehearsal.broken), (Some(1), 2, false));
    assert_eq!(outcome(w.arena.try_rehearse(&99, &steps, &w.bytes(2))), Err(Some(Error::NotFound)));
}

/// A step that fails after the rule was broken doesn't count as a break.
#[test]
fn a_failed_last_step_is_not_a_break() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let mut steps = w.attack();
    steps.push_back(w.withdraw(1));
    let rehearsal = w.arena.rehearse(&id, &steps, &w.bytes(1));
    assert_eq!((rehearsal.failed_step, rehearsal.broken), (Some(3), false));
    w.seal_and_wait(id, &w.hunter, &steps);
    assert_eq!(w.strike(id, &w.hunter, &steps), Err(Some(Error::StepFailed)));
}

#[test]
fn cannot_occupy_the_addresses_of_a_strike() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.seal_and_wait(id, &w.hunter, &w.attack());
    // The fingerprint is public, so anybody can use it as a nonce.
    let fingerprint = w.arena.fingerprint(&id, &w.hunter, &w.attack(), &w.bytes(1));
    assert!(w.arena.rehearse(&id, &w.honest(), &fingerprint).failed_step.is_none());
    // It really was sent: the same nonce doesn't work twice.
    assert_eq!(outcome(w.arena.try_rehearse(&id, &w.honest(), &fingerprint)), Err(None));
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
}

#[test]
fn cannot_occupy_the_addresses_of_the_next_bounty() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let mut next = [0; 32];
    next[31] = id as u8 + 1;
    w.arena.rehearse(&id, &w.honest(), &BytesN::from_array(&w.env, &next));
    assert_eq!(w.arena.open(&w.vault()), id + 1);
}

#[test]
fn a_number_arrives_as_a_u32() {
    let w = world();
    let id = w.arena.open(&w.hostile());
    let run = |n| w.arena.rehearse(&id, &w.steps(&[w.step("seven", &[Arg::Number(n)], 0)]), &w.bytes(n as u8)).failed_step;
    assert_eq!((run(7), run(8)), (None, Some(0)));
}
