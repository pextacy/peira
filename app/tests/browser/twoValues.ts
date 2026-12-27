import { xdr } from '@stellar/stellar-sdk'

const number = xdr.ScSpecTypeDef.scSpecTypeU32()
const func = (name: string, params: string[], outputs: xdr.ScSpecTypeDef[]) =>
  xdr.ScSpecEntry.scSpecEntryFunctionV0(
    new xdr.ScSpecFunctionV0({ doc: '', name, inputs: params.map((name) => new xdr.ScSpecFunctionInputV0({ doc: '', name, type: number })), outputs }),
  ).toXDR()

/** The smallest file with a function list: a constructor that takes two numbers, and a function that says what is owed. */
export function twoValues(): Buffer {
  const spec = Buffer.concat([func('__constructor', ['limit', 'share'], []), func('owed', ['round'], [xdr.ScSpecTypeDef.scSpecTypeI128()])])
  const name = Buffer.from('contractspecv0')
  const section = Buffer.concat([Buffer.from([name.length]), name, spec])
  // The length in wasm's own number format, always as two bytes.
  const size = [(section.length & 0x7f) | 0x80, section.length >> 7]
  return Buffer.concat([Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 0, ...size]), section])
}
