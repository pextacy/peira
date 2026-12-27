//! Is the code that was tested the code that is on testnet?
use crate::world::{wasm, world, ROOT};
use soroban_sdk::Bytes;

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Not run by default: another compiler version gives other bytes, and so does any change of the
/// code until the next deployment.
#[test]
#[ignore = "run it after a deployment: cargo test --locked -- --ignored"]
fn the_tested_wasm_is_the_deployed_wasm() {
    let env = world().env;
    let record = std::fs::read_to_string(format!("{ROOT}deployments/testnet.json")).unwrap();
    let record: serde_json::Value = serde_json::from_str(&record).unwrap();
    let hashes = record["wasm"].as_object().unwrap();
    assert_eq!(hashes.len(), 9);
    for (name, hash) in hashes {
        let built = env.crypto().sha256(&Bytes::from_slice(&env, &wasm(name))).to_array();
        assert_eq!(&hex(&built), hash.as_str().unwrap(), "{name}");
    }
}
