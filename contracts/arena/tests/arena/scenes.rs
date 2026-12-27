//! Every example of examples/scenes.json: its attack is paid, its honest steps are refused.
use crate::world::*;
use arena::{Arg, Error, Offer, Rule, Step};
use serde_json::Value;
use soroban_sdk::Vec;

fn number(value: &Value) -> i128 {
    value.as_str().unwrap().parse().unwrap()
}
fn read_args(w: &World, list: &Value) -> Vec<Arg> {
    let read = |arg: &Value| match arg.as_str() {
        Some("Victim") => Arg::Victim,
        Some("Hunter") => Arg::Hunter,
        Some("Target") => Arg::Target,
        Some("Coin") => Arg::Coin,
        Some(other) => panic!("unknown name {other}"),
        None if arg["Number"].is_u64() => Arg::Number(arg["Number"].as_u64().unwrap().try_into().unwrap()),
        None => Arg::Amount(number(&arg["Amount"])),
    };
    Vec::from_iter(&w.env, list.as_array().unwrap().iter().map(read))
}
pub fn read_steps(w: &World, list: &Value) -> Vec<Step> {
    let read = |s: &Value| Step {
        func: w.name(s["func"].as_str().unwrap()),
        args: read_args(w, &s["args"]),
        spend: number(&s["spend"]),
    };
    Vec::from_iter(&w.env, list.as_array().unwrap().iter().map(read))
}

pub fn read_offer(w: &World, scene: &Value) -> Offer {
    let rule = &scene["rule"];
    Offer {
        target: w.upload(scene["crate"].as_str().unwrap()),
        ctor: read_args(w, &scene["ctor"]),
        setup: read_steps(w, &scene["setup"]),
        purse: number(&scene["purse"]),
        rule: if rule == "NoProfit" {
            Rule::NoProfit
        } else if let Some(checker) = rule["Check"].as_str() {
            Rule::Check(w.upload(checker))
        } else {
            let solvent = &rule["Solvent"];
            Rule::Solvent(w.name(solvent[0].as_str().unwrap()), read_args(w, &solvent[1]))
        },
        ..w.vault()
    }
}

fn scenes() -> Value {
    serde_json::from_str(include_str!("../../../../examples/scenes.json")).unwrap()
}

#[test]
fn attacks_are_paid_and_honest_steps_are_not() {
    let scenes = scenes();
    let names: std::vec::Vec<_> = scenes.as_array().unwrap().iter().map(|s| s["name"].as_str().unwrap()).collect();
    assert_eq!(names, ["vault", "level1", "level2", "level3", "fixed"]);
    for scene in scenes.as_array().unwrap() {
        let name = &scene["name"];
        let w = world();
        let id = w.arena.open(&read_offer(&w, scene));
        let (attack, honest) = (read_steps(&w, &scene["attack"]), read_steps(&w, &scene["honest"]));
        assert!(!honest.is_empty());
        w.seal(id, &w.hunter, &honest);
        w.seal_and_wait(id, &w.hunter, &attack);
        assert_eq!(w.strike(id, &w.hunter, &honest), Err(Some(Error::RuleHolds)), "honest steps, {name}");
        assert_eq!(w.locked(), REWARD);
        if name == "fixed" {
            continue;
        }
        assert_eq!(w.strike(id, &w.hunter, &attack), Ok(()), "attack, {name}");
        assert_eq!(w.money(&w.hunter), FUNDS + REWARD);
    }
}

/// The attack on the vault fails on the repaired one: there is nothing to withdraw.
#[test]
fn the_repaired_vault_holds() {
    let w = world();
    let scenes = scenes();
    let id = w.arena.open(&read_offer(&w, &scenes[4]));
    assert_eq!(w.arena.rehearse(&id, &w.attack(), &w.bytes(1)).failed_step, Some(2));
    let owed = Offer { rule: Rule::Solvent(w.name("owed"), w.args(&[Arg::Hunter])), ..read_offer(&w, &scenes[4]) };
    let id = w.arena.open(&owed);
    let gifts = w.steps(&[w.deposit(Arg::Hunter, 1000), w.give_self(Arg::Hunter, 1000), w.give_self(Arg::Hunter, 1)]);
    assert!(!w.arena.rehearse(&id, &gifts, &w.bytes(2)).broken);
}

/// What the explanation of level 3 says in numbers.
#[test]
fn level3_explanation_is_right() {
    let w = world();
    let scenes = scenes();
    let id = w.arena.open(&read_offer(&w, &scenes[3]));
    let end = w.arena.rehearse(&id, &read_steps(&w, &scenes[3]["attack"]), &w.bytes(1)).moments.last().unwrap();
    assert_eq!((end.target, end.hunter), (381, 1000 - 300 + 419));
}
