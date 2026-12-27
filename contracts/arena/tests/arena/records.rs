//! What stays on the ledger, and the events by which the app finds each transaction.
use crate::world::*;
use arena::Key;
use soroban_sdk::{
    map,
    testutils::{
        storage::{Instance as _, Persistent as _},
        Events as _,
    },
    vec, IntoVal, Map, Symbol, Val, Vec,
};

#[test]
fn records_are_kept_for_90_days() {
    let w = world();
    let days_90 = 90 * 17_280;
    let store = || w.env.storage();
    let ttl = |key: Key| w.env.as_contract(&w.arena.address, || store().persistent().get_ttl(&key));

    let id = w.arena.open(&w.vault());
    assert_eq!(ttl(Key::Bounty(id)), days_90);
    assert_eq!(w.env.as_contract(&w.arena.address, || store().instance().get_ttl()), days_90);

    let fingerprint = w.arena.fingerprint(&id, &w.hunter, &w.attack(), &w.bytes(1));
    w.seal(id, &w.hunter, &w.attack());
    assert_eq!(ttl(Key::Seal(id, w.hunter.clone(), fingerprint)), days_90);

    w.next_ledger();
    assert_eq!(w.strike(id, &w.hunter, &w.attack()), Ok(()));
    assert_eq!(ttl(Key::Trial(id)), days_90);
}

/// app/src/chain/history.ts reads the name, the number and the hunter of a seal.
#[test]
fn everything_that_happens_is_announced() {
    let w = world();
    let (env, arena) = (&w.env, &w.arena.address);
    // The arena's events of the last call are exactly this one.
    let said = |topics: Vec<Val>, data: Map<Symbol, Val>| {
        assert_eq!(env.events().all().filter_by_contract(arena), vec![env, (arena.clone(), topics, data.to_val())]);
    };
    let (sponsor, hunter, token) = (w.sponsor.to_val(), w.hunter.to_val(), w.token.to_val());
    let reward: Val = REWARD.into_val(env);
    let opened = map![env, (w.name("sponsor"), sponsor), (w.name("token"), token), (w.name("reward"), reward)];

    let id = w.arena.open(&w.vault());
    said((w.name("opened"), id).into_val(env), opened.clone());
    let fingerprint = w.arena.fingerprint(&id, &w.hunter, &w.attack(), &w.bytes(1));
    w.arena.seal(&id, &w.hunter, &fingerprint);
    said((w.name("sealed"), id, hunter).into_val(env), map![env, (w.name("fingerprint"), fingerprint.to_val())]);
    w.next_ledger();
    let trial = w.arena.strike(&id, &w.hunter, &w.attack(), &w.bytes(1));
    let target = trial.scene.target.to_val();
    let struck = map![env, (w.name("token"), token), (w.name("reward"), reward), (w.name("target"), target)];
    said((w.name("struck"), id, hunter).into_val(env), struck);

    let id = w.arena.open(&w.vault());
    said((w.name("opened"), id).into_val(env), opened);
    w.arena.announce(&id);
    let leaves_at = env.ledger().timestamp() + 86_400;
    said((w.name("announced"), id).into_val(env), map![env, (w.name("leaves_at"), leaves_at.into_val(env))]);
    w.pass(86_400);
    w.arena.withdraw(&id);
    said((w.name("withdrawn"), id).into_val(env), map![env, (w.name("sponsor"), sponsor), (w.name("reward"), reward)]);
}
