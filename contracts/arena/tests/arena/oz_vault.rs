//! A contract that wasn't written for Peira: OpenZeppelin's vault. Does it fit, and do the usual tricks fail?
use crate::scenes::{read_offer, read_steps};
use crate::world::*;
use arena::{Arg, Error, Offer, Step};
use serde_json::Value;

fn scene() -> Value {
    // The offer is read like that of the examples, except that this code is built apart from them.
    let mut scene: Value = serde_json::from_str(include_str!("../../../../examples/oz-vault/scene.json")).unwrap();
    scene["crate"] = "vault".into();
    scene
}
fn offer(w: &World) -> Offer {
    Offer { target: w.upload_oz_vault(), ..read_offer(w, &scene()) }
}

#[test]
fn it_opens_and_honest_steps_run() {
    let w = world();
    let id = w.arena.open(&offer(&w));
    let honest = read_steps(&w, &scene()["honest"]);
    let trial = w.arena.rehearse(&id, &honest, &w.bytes(1));
    assert_eq!((trial.failed_step, trial.broken), (None, false));
    let end = trial.moments.last().unwrap();
    assert_eq!((end.target, end.hunter), (1000, 1000));
    w.seal_and_wait(id, &w.hunter, &honest);
    assert_eq!(w.strike(id, &w.hunter, &honest), Err(Some(Error::RuleHolds)));
}

/// Not a proof that the vault is safe. These are only the first things that somebody would try.
#[test]
fn the_usual_tricks_gain_nothing() {
    use Arg::{Amount, Hunter, Victim};
    let w = world();
    let id = w.arena.open(&offer(&w));
    let put = |amount| w.step("deposit", &[Amount(amount), Hunter, Hunter, Hunter], amount);
    let take = |amount, owner| w.step("withdraw", &[Amount(amount), Hunter, owner, Hunter], 0);
    // Each trick, and the step at which the vault refuses, counted from 0.
    let tricks: [(&str, std::vec::Vec<Step>, Option<u32>); 6] = [
        ("shares sent to oneself", vec![put(1000), w.step("transfer", &[Hunter, Hunter, Amount(1000)], 0), take(2000, Hunter)], Some(2)),
        ("the victim's shares", vec![take(1000, Victim)], Some(0)),
        ("the victim as operator", vec![w.step("redeem", &[Amount(1000), Hunter, Victim, Victim], 0)], Some(0)),
        ("a loan that the victim didn't approve", vec![w.step("transfer_from", &[Hunter, Victim, Hunter, Amount(1000)], 0)], Some(0)),
        ("less than nothing", vec![w.step("deposit", &[Amount(-1000), Hunter, Hunter, Hunter], 0)], Some(0)),
        ("many small steps", vec![put(1), put(1), put(1), take(1, Hunter), take(1, Hunter), take(1, Hunter)], None),
    ];
    for (nonce, (name, steps, refused)) in (1..).zip(tricks) {
        let trial = w.arena.rehearse(&id, &w.steps(&steps), &w.bytes(nonce));
        assert_eq!((trial.failed_step, trial.broken), (refused, false), "{name}");
    }
}
