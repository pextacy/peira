#![no_std]
//! A person inside a trial: the victim or the hunter. It has no will of its own and does
//! what the arena that made it says.
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractimpl, symbol_short, vec, Address, Env, IntoVal, Symbol, Val, Vec,
};

#[contract]
pub struct Actor;

#[contractimpl]
impl Actor {
    /// Remembers the arena, the only one this actor will ever listen to.
    pub fn __constructor(env: Env, arena: Address) {
        env.storage().instance().set(&symbol_short!("arena"), &arena);
    }

    /// Calls `func` on `target` as this actor. Only the arena may ask for it.
    ///
    /// The call itself counts as approved by the actor. Beyond that, the target may take one
    /// payment of exactly `spend` coins during this call. Every other transfer from the actor
    /// is refused by the coin, and the approval ends when the call does.
    pub fn act(env: Env, target: Address, func: Symbol, args: Vec<Val>, coin: Address, spend: i128) {
        let arena: Address = env.storage().instance().get(&symbol_short!("arena")).unwrap();
        arena.require_auth();
        let me = env.current_contract_address();
        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: coin,
                    fn_name: symbol_short!("transfer"),
                    args: (me, target.clone(), spend).into_val(&env),
                },
                sub_invocations: vec![&env],
            }),
        ]);
        env.invoke_contract::<Val>(&target, &func, args);
    }
}
