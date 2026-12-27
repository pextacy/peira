//! The sponsor leaves: only with a day's notice, and attacks count until then.
use crate::world::*;
use arena::{Error, Status};

const DAY: u64 = 86_400;

#[test]
fn only_a_day_after_the_notice_and_once() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.arena.open(&w.vault()); // its reward must stay where it is
    assert_eq!(outcome(w.arena.try_withdraw(&id)), Err(Some(Error::NotAnnounced)));
    w.arena.announce(&id);
    let leaves_at = w.arena.bounty(&id).leaves_at;
    assert_eq!(leaves_at, w.env.ledger().timestamp() + DAY);

    w.pass(DAY - 1);
    w.arena.announce(&id); // changes nothing
    assert_eq!(w.arena.bounty(&id).leaves_at, leaves_at);
    assert_eq!(outcome(w.arena.try_withdraw(&id)), Err(Some(Error::TooEarly)));

    w.pass(1);
    w.arena.withdraw(&id);
    assert_eq!((w.status(id), w.money(&w.sponsor), w.locked()), (Status::Withdrawn, FUNDS - REWARD, REWARD));
    assert_eq!(outcome(w.arena.try_withdraw(&id)), Err(Some(Error::Closed)));
    assert_eq!(w.locked(), REWARD);
}

#[test]
fn needs_the_sponsor() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.no_signatures();
    assert!(w.arena.try_announce(&id).is_err());
    assert_eq!(w.arena.bounty(&id).leaves_at, 0);
    w.env.mock_all_auths();
    w.arena.announce(&id);
    // It is the sponsor who was asked, and nobody else.
    assert_eq!(w.env.auths().iter().map(|(who, _)| who).collect::<Vec<_>>(), [&w.sponsor]);
    w.pass(DAY);
    w.no_signatures();
    assert!(w.arena.try_withdraw(&id).is_err());
    assert_eq!((w.status(id), w.locked()), (Status::Open, REWARD));
}

#[test]
fn an_attack_counts_until_the_reward_is_really_gone() {
    // During the notice, and after it as long as the sponsor hasn't acted.
    for wait in [DAY - 1, DAY + 1] {
        let w = world();
        let id = w.arena.open(&w.vault());
        w.arena.announce(&id);
        w.seal(id, &w.hunter, &w.attack());
        w.pass(wait);
        assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
        w.pass(DAY);
        assert_eq!(outcome(w.arena.try_withdraw(&id)), Err(Some(Error::Closed)));
        assert_eq!((w.money(&w.hunter), w.money(&w.sponsor)), (FUNDS + REWARD, FUNDS - REWARD));
    }
}

#[test]
fn a_seal_does_not_hold_the_sponsor_back() {
    let w = world();
    let id = w.arena.open(&w.vault());
    w.arena.announce(&id);
    w.pass(DAY);
    w.seal_and_wait(id, &w.hunter, &w.attack());
    w.arena.withdraw(&id);
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Err(Some(Error::Closed)));
    assert_eq!((w.money(&w.hunter), w.money(&w.sponsor), w.locked()), (FUNDS, FUNDS, 0));
}
