// The attack as a Rust test for the hunter's or sponsor's own repository. No React here.
import type { Arg, Bounty, Rule, Step } from '../../chain/types.ts'
import { ruleText } from '../../ui/words.ts'

const people = { Victim: 'victim', Hunter: 'hunter', Target: 'target', Coin: 'coin' }
const value = (arg: Arg) =>
  `${typeof arg === 'string' ? people[arg] : 'Amount' in arg ? `(${arg.Amount}i128)` : `${arg.Number}u32`}.into_val(&env)`
const list = (args: readonly Arg[]) => (args.length ? `vec![&env, ${args.map(value).join(', ')}]` : 'Vec::new(&env)')

/** One call. `spend` is what the contract may take from whoever calls, and nothing else is approved. */
const call = ({ func, args, spend }: Step, who: 'victim' | 'hunter') => `call(&env, &coin, &target, &${who}, "${func}", ${list(args)}, ${spend}i128)`

/** How the test asks the rule. Asking runs strangers' code, which may remember it, so the test asks as often as the arena does. */
function question(rule: Rule): string {
  if (rule === 'NoProfit') return 'let broken = || Some(TokenClient::new(&env, &coin).balance(&hunter) > PURSE);'
  if ('Solvent' in rule) {
    const [func, args] = rule.Solvent
    return `let broken = || -> Option<bool> {
        env.set_auths(&[]);
        let held = TokenClient::new(&env, &coin).balance(&target);
        let owes = env.try_invoke_contract::<i128, InvokeError>(&target, &Symbol::new(&env, "${func}"), ${list(args)});
        Some(held < owes.ok()?.ok()?)
    };`
  }
  return `let check = env.register(include_bytes!("check.wasm").as_slice(), ());
    let broken = || -> Option<bool> {
        env.set_auths(&[]);
        let people = (coin.clone(), target.clone(), victim.clone(), hunter.clone(), PURSE).into_val(&env);
        env.try_invoke_contract::<bool, InvokeError>(&check, &Symbol::new(&env, "broken"), people).ok()?.ok()
    };`
}

/** Names of functions come from the network. Only plain ones may go into code. */
const plain = (name: string) => /^\w{1,32}$/.test(name)

/** For a strike whose time isn't known: a day in December 2026. At time 0, where a test starts, a daily limit refuses the first call. */
const SOME_DAY = { at: 1_798_000_000, ledger: 6_400_000 }

/** `strike` is when the attack ran. null if a name in it can't be written as code. */
export function rustTest({ id, offer }: Bounty, steps: readonly Step[], strike?: { at: number; ledger: number }): string | null {
  const { ctor, setup, purse, rule, target } = offer
  const names = [...setup, ...steps].map(({ func }) => func)
  if (typeof rule === 'object' && 'Solvent' in rule) names.push(rule.Solvent[0])
  if (!names.every(plain)) return null
  const own = typeof rule === 'object' && 'Check' in rule
  const asks = rule !== 'NoProfit'
  const { at, ledger } = strike ?? SOME_DAY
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
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractimpl,
    testutils::{Address as _, Ledger as _},
    ${own ? 'token::StellarAssetClient' : 'token::{StellarAssetClient, TokenClient}'},
    vec, Address, Env, IntoVal, ${asks ? 'InvokeError, ' : ''}Symbol, Val, Vec,
};

const PURSE: i128 = ${purse};

#[test]
fn peira_${id}() {
    let env = Env::default();
    // ${strike ? 'When the attack ran on testnet.' : 'Some day in December 2026. Change it if the contract depends on the date.'}
    env.ledger().set_timestamp(${at});
    env.ledger().set_sequence_number(${ledger});
    let (victim, hunter, target) = (env.register(Actor, ()), env.register(Actor, ()), Address::generate(&env));
    let coin = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    env.mock_all_auths();
    for who in [&victim, &hunter] {
        StellarAssetClient::new(&env, &coin).mint(who, &PURSE);
    }
    let start: Vec<Val> = ${list(ctor)};
    env.register_at(&target, include_bytes!("contract.wasm").as_slice(), start);

    // The rule. As in a trial it is asked after the opening scene and after every step, and only the last answer counts.
    ${question(rule)}
${setup.length ? `\n    // The opening scene, played by the victim.\n${setup.map((step) => `    assert!(${call(step, 'victim')}, "the opening scene doesn't work: ${step.func}");`).join('\n')}\n` : ''}
    assert_eq!(broken(), Some(false), "the rule doesn't hold, or gives no answer, after the opening scene");

    // The attack. If the contract refuses a step, the attack doesn't work any more.
${steps.map((step) => `    if !${call(step, 'hunter')} {\n        return;\n    }`).join('\n    broken();\n')}
    assert!(broken() != Some(true), "the attack still works");
}

/// The victim or the hunter: a contract that calls the target itself, as in a trial on Peira.
#[contract]
struct Actor;

#[contractimpl]
impl Actor {
    /// The call counts as approved, and the target may take one payment of exactly \`spend\` coins.
    pub fn act(env: Env, target: Address, func: Symbol, args: Vec<Val>, coin: Address, spend: i128) {
        let me = env.current_contract_address();
        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: coin,
                    fn_name: Symbol::new(&env, "transfer"),
                    args: (me, target.clone(), spend).into_val(&env),
                },
                sub_invocations: vec![&env],
            }),
        ]);
        env.invoke_contract::<Val>(&target, &func, args);
    }
}

/// Lets \`who\` call the contract. False if the contract refuses.
fn call(env: &Env, coin: &Address, target: &Address, who: &Address, func: &str, args: Vec<Val>, spend: i128) -> bool {
    env.set_auths(&[]); // nothing is approved but what the actor approves
    ActorClient::new(env, who).try_act(target, &Symbol::new(env, func), &args, coin, &spend).is_ok()
}
`
}
