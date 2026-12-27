// What deploy.mjs and demo.mjs share: calling the Stellar CLI on testnet, and one attack from seal to strike.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const recordFile = `${root}deployments/testnet.json`;
export const rpcUrl = "https://soroban-testnet.stellar.org";
export const passphrase = "Test SDF Network ; September 2015";
export const scenes = JSON.parse(readFileSync(`${root}examples/scenes.json`, "utf8"));

const cli = existsSync(`${root}.tools/stellar`) ? `${root}.tools/stellar` : "stellar";
const network = ["--rpc-url", rpcUrl, "--network-passphrase", passphrase];

const sentTx = (log) => [...log.matchAll(/(?:Signing transaction: |\/tx\/)([0-9a-f]{64})/g)].at(-1)?.[1];

/**
 * Runs the Stellar CLI. A failure carries the arena's error number, if there was one, in `code`,
 * and the transaction, if one was signed, in `tx`.
 */
export function stellar(...args) {
  const run = spawnSync(cli, args, { cwd: root, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  if (run.error) throw run.error;
  if (run.status !== 0) {
    const error = new Error(run.stderr.trim());
    error.code = Number(run.stderr.match(/Error\(Contract, #(\d+)\)/)?.[1]) || undefined;
    error.tx = sentTx(run.stderr);
    throw error;
  }
  return { out: run.stdout.trim(), log: run.stderr };
}

export async function rpc(method, params) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const { result, error } = await response.json();
  if (error) throw new Error(`${method}: ${error.message}`);
  return result;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Sends a transaction as `who` and asks the network itself whether it succeeded. */
export async function send(who, command, options, call = []) {
  const { out, log } = stellar(
    ...command, "--config-dir", `${root}.stellar`, ...network, "--source-account", who, ...options,
    ...(call.length ? ["--", ...call] : []),
  );
  const tx = sentTx(log);
  if (!tx) return { out, tx }; // nothing had to be sent, for example because the code is already there
  const { status, ledger } = await outcome(tx);
  if (status === "SUCCESS") return { out, tx, ledger };
  throw Object.assign(new Error(`Transaction ${tx} ${status === "FAILED" ? "failed" : "was not found"}`), { tx });
}

/** What the network says about a transaction. Waits up to 20 seconds for it to appear. */
async function outcome(tx) {
  for (let i = 0; i < 20; i++) {
    const found = await rpc("getTransaction", { hash: tx });
    if (found.status !== "NOT_FOUND") return found;
    await sleep(1000);
  }
  return { status: "NOT_FOUND" };
}

/** Turns { id: 1, steps: [...] } into --id 1 --steps '[...]'. */
export const flags = (args) =>
  Object.entries(args).flatMap(([key, value]) => [`--${key}`, typeof value === "object" ? JSON.stringify(value) : String(value)]);

export const invoke = async (who, arena, func, args = {}) => {
  const sent = await send(who, ["contract", "invoke"], ["--id", arena, "--send", "yes"], [func, ...flags(args)]);
  return { ...sent, value: sent.out ? JSON.parse(sent.out) : null };
};

/** Asks the network for an answer without sending anything. */
export function simulate(who, arena, func, args = {}) {
  const { out } = stellar(
    "contract", "invoke", "--config-dir", `${root}.stellar`, ...network, "--source-account", who,
    "--id", arena, "--send", "no", "--", func, ...flags(args),
  );
  return JSON.parse(out);
}

/** The address of an identity in the gitignored .stellar/. Makes and funds it if necessary. */
export async function identity(name) {
  const config = ["--config-dir", `${root}.stellar`];
  if (!existsSync(`${root}.stellar/identity/${name}.toml`)) stellar("keys", "generate", name, ...config);
  const address = stellar("keys", "address", name, ...config).out;
  const account = await fetch(`https://horizon-testnet.stellar.org/accounts/${address}`);
  if (account.status === 404) stellar("keys", "fund", name, ...config, ...network);
  return address;
}

export const xlm = (amount) => String(BigInt(amount) * 10_000_000n);
export const txLink = (tx) => `https://stellar.expert/explorer/testnet/tx/${tx}`;

/**
 * Opens a bounty for one of the examples. `record` is deployments/testnet.json.
 * Bounties are numbered one after another, so of several opened at the same moment only one gets through.
 * The others are tried again, but only if the network confirms the failure: otherwise two rewards could be locked.
 */
export async function open(who, sponsor, record, scene, reward) {
  const { ctor, setup, purse } = scene;
  const rule = scene.rule.Check ? { Check: record.wasm[scene.rule.Check] } : scene.rule;
  const offer = { sponsor, token: record.tokens.XLM, reward: xlm(reward), target: record.wasm[scene.crate], ctor, setup, purse, rule };
  for (let tries = 1; ; tries++) {
    try {
      const { value, tx } = await invoke(who, record.arena, "open", { offer });
      return { bounty: value, open_tx: tx };
    } catch (error) {
      if (tries === 5 || !error.tx || (await outcome(error.tx)).status !== "FAILED") throw error;
      await sleep(500 + Math.random() * 4500);
    }
  }
}

/** Seals an attack and waits for the next ledger. Returns what `strike` needs. */
export async function seal(who, hunter, arena, id, steps) {
  const attack = { id, hunter, steps, salt: randomBytes(32).toString("hex") };
  // This shows the attack to the RPC server. That is fine for these published examples;
  // for a real attack, compute the fingerprint yourself, as the app does.
  const fingerprint = simulate(who, arena, "fingerprint", attack);
  const { tx, ledger } = await invoke(who, arena, "seal", { id, hunter, fingerprint });
  while ((await rpc("getLatestLedger")).sequence <= ledger) await sleep(1000);
  return { attack, tx };
}

export const rehearse = (who, arena, id, steps) =>
  simulate(who, arena, "rehearse", { id, steps, nonce: randomBytes(32).toString("hex") });

/** Expects the arena to refuse with this error number. The refusal comes from the simulation, so nothing is sent. */
export function refused(code, who, arena, func, args) {
  try {
    simulate(who, arena, func, args);
  } catch (error) {
    if (error.code === code) return;
    throw error;
  }
  throw new Error(`${func} should have been refused with error ${code}`);
}

export function check(ok, what) {
  if (!ok) throw new Error(`Check failed: ${what}`);
}
