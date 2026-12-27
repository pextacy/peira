//! Seal, then strike: who may use which attack, and when.
use crate::world::*;
use arena::{Arg, Error, Status};

#[test]
fn a_seal_counts_from_the_next_ledger() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.seal(id, &w.hunter, &w.attack());
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Err(Some(Error::SealTooFresh)));
    w.next_ledger();
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
}

#[test]
fn a_seal_is_never_overwritten() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.seal_and_wait(id, &w.hunter, &w.attack());
    let fingerprint = w.arena.fingerprint(&id, &w.hunter, &w.attack(), &w.bytes(1));
    assert_eq!(outcome(w.arena.try_seal(&id, &w.hunter, &fingerprint)), Err(Some(Error::AlreadySealed)));
    assert_eq!(w.arena.bounty(&id).attempts, 1);
    // The first seal still counts from its own ledger.
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
}

#[test]
fn needs_the_hunter() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.no_signatures();
    assert!(w.arena.try_seal(&id, &w.hunter, &w.bytes(5)).is_err());
    assert_eq!(w.arena.bounty(&id).attempts, 0);
}

#[test]
fn only_exactly_what_was_sealed() {
    let w = world();
    let (id, other) = (w.arena.open(&w.vault()), w.arena.open(&w.vault()));
    w.seal_and_wait(id, &w.hunter, &w.attack());
    let not_sealed = Err(Some(Error::NotSealed));

    let changed = w.steps(&[w.deposit(Arg::Hunter, 999), w.give_self(Arg::Hunter, 999), w.withdraw(1998)]);
    assert_eq!(w.strike(id, &w.hunter, &changed), not_sealed);
    assert_eq!(outcome(w.arena.try_strike(&id, &w.hunter, &w.attack(), &w.bytes(2))), not_sealed);
    assert_eq!(w.strike(other, &w.hunter, &w.attack()), not_sealed);
}

#[test]
fn a_copied_attack_is_too_late() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.seal_and_wait(id, &w.hunter, &w.attack());
    // The copier sees the strike on its way, and tries to get in before it.
    assert_eq!(w.strike(id, &w.copier, &w.attack()), Err(Some(Error::NotSealed)));
    w.seal(id, &w.copier, &w.attack());
    assert_eq!(w.strike(id, &w.copier, &w.attack()), Err(Some(Error::SealTooFresh)));

    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
    w.next_ledger();
    assert_eq!(w.strike(id, &w.copier, &w.attack()), Err(Some(Error::Closed)));
    assert_eq!((w.money(&w.hunter), w.money(&w.copier)), (FUNDS + REWARD, 0));
}

#[test]
fn a_copied_fingerprint_is_worthless() {
    let w = world();
    let id = w.arena.open(&w.vault());
    let fingerprint = w.arena.fingerprint(&id, &w.hunter, &w.attack(), &w.bytes(1));
    // The copier is even first. It neither helps them nor stops the hunter.
    w.arena.seal(&id, &w.copier, &fingerprint);
    w.arena.seal(&id, &w.hunter, &fingerprint);
    assert_eq!(w.arena.bounty(&id).attempts, 2);
    w.next_ledger();
    assert_eq!(w.strike(id, &w.copier, &w.attack()), Err(Some(Error::NotSealed)));
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
}

/// app/tests/fingerprint.test.ts checks the same file.
#[test]
fn the_fingerprint_is_the_one_the_app_computes() {
    let w = world();
    let case: serde_json::Value = serde_json::from_str(include_str!("../fingerprint.json")).unwrap();
    let hunter = soroban_sdk::Address::from_str(&w.env, case["hunter"].as_str().unwrap());
    let steps = crate::scenes::read_steps(&w, &case["steps"]);
    let salt = w.bytes(case["salt_byte"].as_u64().unwrap() as u8);
    let id = case["id"].as_u64().unwrap() as u32;
    let got = w.arena.fingerprint(&id, &hunter, &steps, &salt).to_array();
    assert_eq!(crate::deployed::hex(&got), case["fingerprint"].as_str().unwrap());
}

#[test]
fn a_closed_or_missing_bounty_takes_no_seals() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.seal_and_wait(id, &w.hunter, &w.attack());
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
    assert_eq!(w.status(id), Status::Broken);
    assert_eq!(outcome(w.arena.try_seal(&id, &w.copier, &w.bytes(5))), Err(Some(Error::Closed)));
    assert_eq!(outcome(w.arena.try_seal(&99, &w.copier, &w.bytes(5))), Err(Some(Error::NotFound)));
}
