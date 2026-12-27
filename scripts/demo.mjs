// Run by demo.sh. See there.
import { readFileSync } from "node:fs";
import { check, identity, invoke, open, recordFile, refused, rehearse, scenes, seal, simulate, txLink } from "./lib.mjs";

const record = JSON.parse(readFileSync(recordFile, "utf8"));
const { arena } = record;
const vault = scenes.find((s) => s.name === "vault");
const sponsor = await identity("peira");
const hunter = await identity("peira-hunter");
const status = (id) => simulate("peira", arena, "bounty", { id }).status;
const say = (what, tx) => console.log(tx ? `${what}\n    ${txLink(tx)}` : what);

const first = await open("peira", sponsor, record, vault, 1);
say(`Opened bounty ${first.bounty}: ${vault.title}, 1 XLM`, first.open_tx);

const dry = rehearse("peira-hunter", arena, first.bounty, vault.attack);
check(dry.broken, "the rehearsal breaks the rule");
say("Rehearsed the attack. Nothing was sent. Coins after each step:");
dry.moments.forEach((m, i) => say(
  `    ${(i ? vault.attack[i - 1].func : "start").padEnd(9)} victim ${m.victim}, hunter ${m.hunter}, vault ${m.target}${m.broken ? "  <- rule broken" : ""}`));

const sealed = await seal("peira-hunter", hunter, arena, first.bounty, vault.attack);
say("Sealed the attack", sealed.tx);
const strike = await invoke("peira-hunter", arena, "strike", sealed.attack);
check(status(first.bounty) === "Broken", "the bounty is closed");
say("Struck. The rule broke and 1 XLM was paid", strike.tx);

refused(2, "peira-hunter", arena, "strike", sealed.attack);
say("The same strike again: refused, the bounty is closed (error 2)");

const second = await open("peira", sponsor, record, vault, 1);
say(`Opened bounty ${second.bounty}`, second.open_tx);
const honest = await seal("peira-hunter", hunter, arena, second.bounty, vault.honest);
say("Sealed honest steps: deposit and withdraw", honest.tx);
refused(3, "peira-hunter", arena, "strike", honest.attack);
say("Struck with them: refused, the rule holds (error 3)");

refused(15, "peira", arena, "withdraw", { id: second.bounty });
say("The sponsor withdraws without notice: refused (error 15)");
const announced = await invoke("peira", arena, "announce", { id: second.bounty });
say("The sponsor gives a day's notice", announced.tx);
refused(16, "peira", arena, "withdraw", { id: second.bounty });
say("The sponsor withdraws at once: refused, too early (error 16)");

const late = await seal("peira-hunter", hunter, arena, second.bounty, vault.attack);
say("Attacks still count during the notice. Sealed the real attack", late.tx);
const last = await invoke("peira-hunter", arena, "strike", late.attack);
check(status(second.bounty) === "Broken", "the second bounty is closed");
say("Struck. 1 XLM was paid", last.tx);
