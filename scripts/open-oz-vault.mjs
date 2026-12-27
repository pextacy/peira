// Opens a bounty on testnet for a contract that wasn't written for Peira: OpenZeppelin's vault, in examples/oz-vault.
//
//     node scripts/open-oz-vault.mjs        builds, uploads, opens, rehearses honest steps, and writes the record
//
// The reward is locked by the account "peira" in .stellar/. Refuses if the record has such a bounty already.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { check, identity, open, recordFile, rehearse, root, send, stellar, txLink } from "./lib.mjs";

const REWARD = 50; // XLM
const NINETY_DAYS = 90 * 17_280; // in ledgers

const record = JSON.parse(readFileSync(recordFile, "utf8"));
check(!record.real?.oz_vault, "there is no bounty for this contract in the record yet");
const scene = JSON.parse(readFileSync(`${root}examples/oz-vault/scene.json`, "utf8"));

process.env.CARGO_TARGET_DIR = `${root}target/oz`; // away from the wasm files of the deployed contracts
stellar("contract", "build", "--locked", "--manifest-path", "examples/oz-vault/Cargo.toml");
const file = `${root}target/oz/wasm32v1-none/release/oz_vault.wasm`;
const wasm = createHash("sha256").update(readFileSync(file)).digest("hex");

const sponsor = await identity("peira");
await identity("peira-hunter");
const { out } = await send("peira", ["contract", "upload"], ["--wasm", file, "--optimize=false"]);
check(out === wasm, "the uploaded code has the hash of the file");
await send("peira", ["contract", "extend"], ["--wasm-hash", wasm, "--ledgers-to-extend", String(NINETY_DAYS)]);

const opened = await open("peira", sponsor, { ...record, wasm: { oz_vault: wasm } }, { ...scene, crate: "oz_vault" }, REWARD);
// Written at once: the reward is locked now, whatever happens next.
record.real = { ...record.real, oz_vault: { title: scene.title, wasm, ...opened } };
writeFileSync(recordFile, JSON.stringify(record, null, 2) + "\n");
console.log(`Bounty ${opened.bounty} is open: ${txLink(opened.open_tx)}`);

const honest = rehearse("peira-hunter", record.arena, opened.bounty, scene.honest);
check(honest.failed_step === null && !honest.broken, "honest steps run and don't break the rule");
console.log("Honest steps run, and the rule holds.");
