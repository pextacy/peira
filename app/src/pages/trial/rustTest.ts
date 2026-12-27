// The attack as a Rust test for the hunter's or sponsor's own repository. No React here.
import type { Arg, Bounty, Rule, Step } from '../../chain/types.ts'
import { ruleText } from '../../ui/words.ts'

const people = { Victim: 'victim', Hunter: 'hunter', Target: 'target', Coin: 'coin' }
const value = (arg: Arg) =>
  `${typeof arg === 'string' ? people[arg] : 'Amount' in arg ? `(${arg.Amount}i128)` : `${arg.Number}u32`}.into_val(&env)`
const list = (args: readonly Arg[]) => (args.length ? `vec![&env, ${args.map(value).join(', ')}]` : 'Vec::new(&env)')

/** One call. `spend` is what the contract may take from whoever calls, and nothing else is approved. */
const call = ({ func, args, spend }: Step, who: 'victim' | 'hunter') => `call(&env, &coin, &target, &${who}, "${func}", ${list(args)}, ${spend}i128)`

function check(rule: Rule): string {
  const money = 'let money = TokenClient::new(&env, &coin);\n    '
  if (rule === 'NoProfit') return `${money}let broken = money.balance(&hunter) > PURSE;`
  if ('Solvent' in rule) {
    const [func, args] = rule.Solvent
    return [`let owes: i128 = env.invoke_contract(&target, &Symbol::new(&env, "${func}"), ${list(args)});`, `    ${money}let broken = money.balance(&target) < owes;`].join('\n')
  }
  return [
    'let check = env.register(include_bytes!("check.wasm").as_slice(), ());',
    '    let broken: bool = env.invoke_contract(',
    '        &check,',
    '        &Symbol::new(&env, "broken"),',
    '        (coin.clone(), target.clone(), victim.clone(), hunter.clone(), PURSE).into_val(&env),',
    '    );',
  ].join('\n')
}

/** Names of functions come from the network. Only plain ones may go into code. */
const plain = (name: string) => /^\w{1,32}$/.test(name)

/** null if a name in it can't be written as code. */
export function rustTest({ id, offer }: Bounty, steps: readonly Step[]): string | null {
  const { ctor, setup, purse, rule, target } = offer
  const names = [...setup, ...steps].map(({ func }) => func)
  if (typeof rule === 'object' && 'Solvent' in rule) names.push(rule.Solvent[0])
  if (!names.every(plain)) return null
  const own = typeof rule === 'object' && 'Check' in rule
  return `//! Repeats the attack that broke Peira bounty ${id} on Stellar testnet.
//! It fails as long as the attack works, and passes once the contract is repaired.
//!
//! 1. Save this file as tests/peira_${id}.rs in the crate of your contract.
//! 2. Put the compiled contract beside it, as tests/contract.wasm.${own ? '\n//!    The compiled check goes there too, as tests/check.wasm.' : ''}
//!    The code that was attacked has the hash
//!    ${target}
//! 3. In Cargo.toml: [dev-dependencies] soroban-sdk = { version = "30", features = ["testutils"] }
//! 4. cargo test --test peira_${id}
//!
//! Rule: ${ruleText(rule).replaceAll('’', "'").replaceAll('“', '"').replaceAll('”', '"')}
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    ${own ? 'token::StellarAssetClient' : 'token::{StellarAssetClient, TokenClient}'},
    vec, Address, Env, IntoVal, Symbol, Val, Vec,
};

const PURSE: i128 = ${purse};

#[test]
fn peira_${id}() {
    let env = Env::default();
    let (victim, hunter, target) = (Address::generate(&env), Address::generate(&env), Address::generate(&env));
    let coin = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    env.mock_all_auths();
    for who in [&victim, &hunter] {
        StellarAssetClient::new(&env, &coin).mint(who, &PURSE);
    }
    let start: Vec<Val> = ${list(ctor)};
    env.register_at(&target, include_bytes!("contract.wasm").as_slice(), start);
${setup.length ? `\n    // The opening scene, played by the victim.\n${setup.map((step) => `    assert!(${call(step, 'victim')}, "the opening scene doesn't work: ${step.func}");`).join('\n')}\n` : ''}
    // The attack. If the contract refuses a step, the attack doesn't work any more.
${steps.map((step) => `    if !${call(step, 'hunter')} {\n        return;\n    }`).join('\n')}

    // The rule.
    ${check(rule)}
    assert!(!broken, "the attack still works");
}

/// Calls the contract as \`who\`, who approves this call and lets the contract take exactly \`spend\` coins.
fn call(env: &Env, coin: &Address, target: &Address, who: &Address, func: &str, args: Vec<Val>, spend: i128) -> bool {
    let pay = MockAuthInvoke {
        contract: coin,
        fn_name: "transfer",
        args: (who.clone(), target.clone(), spend).into_val(env),
        sub_invokes: &[],
    };
    let both = [pay.clone()];
    let act = MockAuthInvoke {
        contract: target,
        fn_name: func,
        args: args.clone(),
        sub_invokes: if spend > 0 { &both } else { &[] },
    };
    let approved = [MockAuth { address: who, invoke: &act }, MockAuth { address: who, invoke: &pay }];
    env.mock_auths(if spend > 0 { &approved } else { &approved[..1] });
    env.try_invoke_contract::<Val, soroban_sdk::Error>(target, &Symbol::new(env, func), args).is_ok()
}
`
}
