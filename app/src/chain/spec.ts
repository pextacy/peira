// Reads the list of functions that every Soroban contract carries in its wasm.
import { contract, xdr } from "@stellar/stellar-sdk";
import { getWasm } from "./client.ts";
import { PeiraError } from "./errors.ts";
import type { FuncSpec, ParamSpec } from "./types.ts";

export interface ContractSpec {
  /** Everything an attack can call. */
  functions: FuncSpec[];
  /** null if the contract has no constructor. */
  constructor: FuncSpec | null;
}

export function readSpec(wasm: Uint8Array): ContractSpec {
  let all: FuncSpec[];
  try {
    all = contract.Spec.fromWasm(wasm).funcs().map(readFunc);
  } catch (error) {
    throw new PeiraError("This file isn't a Soroban contract, or it doesn't list its functions.", { detail: String(error) });
  }
  return {
    functions: all.filter((f) => !f.name.startsWith("__")), // the network doesn't let anyone call these
    constructor: all.find((f) => f.name === "__constructor") ?? null,
  };
}

const known = new Map<string, Promise<ContractSpec>>();

/** The functions of the contract with this wasm hash. */
export function getSpec(wasmHash: string): Promise<ContractSpec> {
  const spec = known.get(wasmHash) ?? load(wasmHash);
  known.set(wasmHash, spec);
  spec.catch(() => known.delete(wasmHash));
  return spec;
}

async function load(wasmHash: string): Promise<ContractSpec> {
  const wasm = await getWasm(wasmHash);
  if (!wasm) throw new PeiraError("The code of this contract isn't on the network (any more).");
  return readSpec(wasm);
}

function readFunc(func: xdr.ScSpecFunctionV0): FuncSpec {
  const params = func.inputs.map((input): ParamSpec => ({
    name: input.name.toString(),
    type: typeName(input.type),
    accepts: accepts(input.type),
  }));
  return {
    name: func.name.toString(),
    doc: func.doc.toString(),
    params,
    returns: func.outputs[0] ? typeName(func.outputs[0]) : "()",
    usable: params.every((param) => param.accepts),
  };
}

function accepts(type: xdr.ScSpecTypeDef): ParamSpec["accepts"] {
  switch (type.type) {
    case "scSpecTypeAddress":
    case "scSpecTypeMuxedAddress":
      return "address";
    case "scSpecTypeI128":
      return "amount";
    case "scSpecTypeU32":
      return "number";
    case "scSpecTypeOption":
      return accepts(type.value.valueType); // a plain value counts as Some(value)
    default:
      return null;
  }
}

/** The type as it is written in Rust. */
function typeName(type: xdr.ScSpecTypeDef): string {
  switch (type.type) {
    case "scSpecTypeOption":
      return `Option<${typeName(type.value.valueType)}>`;
    case "scSpecTypeVec":
      return `Vec<${typeName(type.value.elementType)}>`;
    case "scSpecTypeMap":
      return `Map<${typeName(type.value.keyType)}, ${typeName(type.value.valueType)}>`;
    case "scSpecTypeResult":
      return `Result<${typeName(type.value.okType)}, ${typeName(type.value.errorType)}>`;
    case "scSpecTypeTuple":
      return `(${type.value.valueTypes.map(typeName).join(", ")})`;
    case "scSpecTypeBytesN":
      return `BytesN<${type.value.n}>`;
    case "scSpecTypeUdt":
      return type.value.name.toString();
    case "scSpecTypeVoid":
      return "()";
    default: {
      const name = type.type.replace("scSpecType", "");
      return /^([IU]\d+|Bool)$/.test(name) ? name.toLowerCase() : name;
    }
  }
}
