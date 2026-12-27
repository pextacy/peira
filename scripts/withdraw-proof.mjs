// Proves on testnet that a sponsor gets the reward back after a day of notice.
// Run it with `node scripts/withdraw-proof.mjs`, and again after the UTC time it prints.
// The first run opens a bounty of 1 XLM and announces the withdrawal. A later run withdraws.
// The bounty and its transactions are remembered in the gitignored .stellar/withdraw-proof.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { check, identity, invoke, open, recordFile, root, scenes, simulate, txLink, xlm } from "./lib.mjs";

const who = "peira-withdrawal";
const stateFile = `${root}.stellar/withdraw-proof.json`;
const utc = (seconds) => new Date(seconds * 1000).toISOString().replace(".000Z", " UTC").replace("T", " ");
const say = (what, tx) => console.log(tx ? `${what}\n    ${txLink(tx)}` : what);

const sponsor = await identity(who);
let state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
const remember = (more) => {
  state = { ...state, ...more };
  writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
};

if (!state) {
  const record = JSON.parse(readFileSync(recordFile, "utf8"));
  const fixed = scenes.find((s) => s.name === "fixed");
  // The arena is remembered too: a new deployment must not change where this bounty is.
  remember({ arena: record.arena, ...(await open(who, sponsor, record, fixed, 1)) });
}
const { arena, bounty: id } = state;
const read = () => simulate(who, arena, "bounty", { id });
say(`Bounty ${id}, 1 XLM`, state.open_tx);

let bounty = read();
if (bounty.status === "Open" && Number(bounty.leaves_at) === 0) {
  remember({ announce_tx: (await invoke(who, arena, "announce", { id })).tx });
  bounty = read();
}
check(Number(bounty.leaves_at) > 0, "the withdrawal is announced");
say("The sponsor gave a day's notice", state.announce_tx);

if (bounty.status === "Open") {
  try {
    remember({ withdraw_tx: (await invoke(who, arena, "withdraw", { id })).tx });
  } catch (error) {
    if (error.code !== 16) throw error;
    say(`Withdrawing now: refused, too early (error 16). It works from ${utc(Number(bounty.leaves_at))}`);
    process.exit();
  }
  bounty = read();
}
check(bounty.status === "Withdrawn", `the bounty is withdrawn (it is ${bounty.status})`);

// The network's own list of coin movements must show the reward going from the arena to the sponsor.
const payment = await findPayment();
check(payment, "the reward came back to the sponsor");
remember({ withdraw_tx: payment.transaction_hash });
say("Withdrawn. 1 XLM came back to the sponsor", state.withdraw_tx);

async function findPayment() {
  for (let i = 0; i < 20; i++) {
    const response = await fetch(`https://horizon-testnet.stellar.org/accounts/${sponsor}/operations?order=desc&limit=50`);
    check(response.ok, `Horizon answers (${response.status})`);
    const found = (await response.json())._embedded.records.find(
      (op) =>
        op.transaction_successful &&
        (!state.withdraw_tx || op.transaction_hash === state.withdraw_tx) &&
        op.asset_balance_changes?.some(
          (c) => c.from === arena && c.to === sponsor && c.asset_type === "native" && c.amount.replace(".", "") === xlm(1),
        ),
    );
    if (found) return found;
    await new Promise((done) => setTimeout(done, 1000)); // Horizon can be a few seconds behind
  }
}
