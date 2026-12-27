// What a compiled contract says about itself: how it was built, and what it can ask the network for.
import { contract } from "@stellar/stellar-sdk";

export interface Inspection {
  bytes: number;
  /** "1.96.0" */
  rust?: string;
  sdk?: string;
  cli?: string;
  /** Things worth knowing before an attack, in plain words. `matters`: a strike can end differently than a rehearsal. */
  reaches: { what: string; matters: boolean }[];
  /** The contract's own error numbers. */
  errors: { code: number; name: string; doc: string }[];
}

/** Host functions by module and name, from env.json of soroban-env-common 30. Only those that tell a hunter something. */
const known: [test: RegExp, what: string, matters: boolean][] = [
  [/^x\.4$/, "Reads the time", true],
  // x.8 gives the ledger plus a fixed setting of the network, which says the same.
  [/^x\.[38]$/, "Reads the number of the ledger", true],
  [/^p\./, "Uses chance", true],
  [/^d\./, "Calls other contracts", false],
  [/^l\.[6j]$/, "Can replace its own code", true],
  [/^l\.[34ehi]$/, "Can make other contracts", false],
  [/^l\.5$/, "Can put new code on the network", false],
  [/^x\.1$/, "Writes events", false],
  [/^c\.[023ABC]$/, "Checks signatures", false],
];

export function inspect(wasm: Uint8Array): Inspection {
  const { imports, custom } = sections(wasm);
  const meta = new Map(custom.filter(({ name }) => name === "contractmetav0").flatMap(({ data }) => readMeta(data)));
  const version = (key: string) => meta.get(key)?.split("#", 1)[0];
  return {
    bytes: wasm.length,
    rust: version("rsver"),
    sdk: version("rssdkver"),
    cli: version("cliver"),
    reaches: known.filter(([test]) => imports.some((name) => test.test(name))).map(([, what, matters]) => ({ what, matters })),
    errors: errorsOf(wasm),
  };
}

function errorsOf(wasm: Uint8Array): Inspection["errors"] {
  try {
    return contract.Spec.fromWasm(wasm).errorCases().map((one) => ({ code: one.value, name: one.name.toString(), doc: one.doc.toString() }));
  } catch {
    return [];
  }
}

/** Walks through the parts of a wasm file. A damaged file gives what was readable until then. */
function sections(wasm: Uint8Array): { imports: string[]; custom: { name: string; data: Uint8Array }[] } {
  const imports: string[] = [];
  const custom: { name: string; data: Uint8Array }[] = [];
  let at = 8; // after the magic number and the version
  const number = () => {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = wasm[at++]!;
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) break;
    }
    return value;
  };
  const text = () => {
    const size = number();
    at += size;
    return new TextDecoder().decode(wasm.subarray(at - size, at));
  };
  const limits = () => {
    const more = wasm[at++]! & 1;
    number();
    if (more) number();
  };
  while (at < wasm.length) {
    const id = wasm[at++];
    const size = number();
    const end = at + size;
    if (id === 0) {
      const name = text();
      custom.push({ name, data: wasm.subarray(at, end) });
    } else if (id === 2) {
      for (let left = number(); left > 0 && at < end; left--) {
        const from = text();
        imports.push(`${from}.${text()}`);
        const kind = wasm[at++];
        if (kind === 0) number();
        else if (kind === 1) at++, limits();
        else if (kind === 2) limits();
        else at += 2;
      }
    }
    at = end;
  }
  return { imports, custom };
}

/** Entries of XDR: a 0, then two texts, each with its length and filled up to four bytes. */
function readMeta(data: Uint8Array): [string, string][] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const found: [string, string][] = [];
  let at = 0;
  const text = () => {
    const size = view.getUint32(at);
    at += 4;
    const value = new TextDecoder().decode(data.subarray(at, at + size));
    at += Math.ceil(size / 4) * 4;
    return value;
  };
  try {
    while (at < data.length && view.getUint32(at) === 0) {
      at += 4;
      const key = text();
      found.push([key, text()]);
    }
  } catch {
    // Somebody wrote something else into it.
  }
  return found;
}
