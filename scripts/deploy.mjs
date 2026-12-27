// Run by deploy.sh after the build. See there.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { check, identity, invoke, open, passphrase, recordFile, refused, rehearse, root, rpcUrl, scenes, seal, send, simulate, stellar, txLink } from "./lib.mjs";

const REWARD = 50; // XLM
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"; // Circle, testnet
const NINETY_DAYS = 90 * 17_280; // in ledgers

const sponsor = await identity("peira");
const hunter = await identity("peira-hunter");
console.log(`Sponsor ${sponsor}\nHunter  ${hunter}`);

const wasm = {};
for (const name of ["arena", "actor", "coin", "checker", ...scenes.map((s) => s.crate)]) {
  const file = `${root}target/wasm32v1-none/release/${name}.wasm`;
  wasm[name] = createHash("sha256").update(readFileSync(file)).digest("hex");
  // Already optimized by the build. Unchanged, so that the hash on the network is the hash of the file.
  const { out } = await send("peira", ["contract", "upload"], ["--wasm", file, "--optimize=false"]);
  check(out === wasm[name], `uploaded ${name} has the hash of the file`);
  // Otherwise the network archives the code after a while. The arena only extends its own data.
  await send("peira", ["contract", "extend"], ["--wasm-hash", out, "--ledgers-to-extend", String(NINETY_DAYS)]);
  console.log(`Uploaded ${name} ${out}`);
}

const asset = (name) => stellar("contract", "id", "asset", "--asset", name, "--rpc-url", rpcUrl, "--network-passphrase", passphrase).out;
const tokens = { XLM: asset("native"), USDC: asset(`USDC:${USDC_ISSUER}`) };
const deployed = await send("peira", ["contract", "deploy"], ["--wasm-hash", wasm.arena],
  ["--actor", wasm.actor, "--coin", wasm.coin, "--tokens", JSON.stringify(Object.values(tokens))]);
const arena = deployed.out;
const record = { network: "testnet", rpc: rpcUrl, passphrase, arena, tokens, wasm, examples: {}, open: {} };
console.log(`Arena ${arena}`);

for (const scene of scenes) {
  const entry = await open("peira", sponsor, record, scene, REWARD);
  const id = entry.bounty;
  record.examples[scene.name] = entry;

  // Honest steps all run, and the rule holds.
  const honest = rehearse("peira-hunter", arena, id, scene.honest);
  check(honest.failed_step === null && !honest.broken, `honest steps don't break ${scene.name}`);

  if (scene.attack.length === 0) {
    const { attack } = await seal("peira-hunter", hunter, arena, id, scene.honest);
    refused(3, "peira-hunter", arena, "strike", attack);
    // Neither does the attack on the contract that this one repairs.
    const old = rehearse("peira-hunter", arena, id, scenes.find((s) => s.name === "vault").attack);
    check(!old.broken, `the vault attack doesn't break ${scene.name}`);
    check(simulate("peira", arena, "bounty", { id }).status === "Open", `${scene.name} is open`);
    console.log(`${scene.name}: bounty ${id} holds and stays open\n  open   ${txLink(entry.open_tx)}`);
    continue;
  }
  const { attack, tx } = await seal("peira-hunter", hunter, arena, id, scene.attack);
  entry.seal_tx = tx;
  entry.strike_tx = (await invoke("peira-hunter", arena, "strike", attack)).tx;
  check(simulate("peira", arena, "bounty", { id }).status === "Broken", `${scene.name} is broken`);
  console.log(`${scene.name}: bounty ${id} broken and paid\n  open   ${txLink(entry.open_tx)}\n  seal   ${txLink(tx)}\n  strike ${txLink(entry.strike_tx)}`);
}

// A second set that nobody has broken yet, so the board isn't empty.
for (const scene of scenes.filter((s) => s.attack.length > 0)) {
  record.open[scene.name] = await open("peira", sponsor, record, scene, REWARD);
  console.log(`${scene.name}: bounty ${record.open[scene.name].bounty} open`);
}

mkdirSync(`${root}deployments`, { recursive: true });
writeFileSync(recordFile, JSON.stringify(record, null, 2) + "\n");
console.log("Wrote deployments/testnet.json");
