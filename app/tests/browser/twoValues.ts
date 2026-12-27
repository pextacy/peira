import { xdr } from '@stellar/stellar-sdk'

/** The smallest file with a function list: a constructor that takes two numbers. */
export function twoValues(): Buffer {
  const input = (name: string, type: xdr.ScSpecTypeDef) => new xdr.ScSpecFunctionInputV0({ doc: '', name, type })
  const spec = xdr.ScSpecEntry.scSpecEntryFunctionV0(
    new xdr.ScSpecFunctionV0({
      doc: '',
      name: '__constructor',
      inputs: [input('limit', xdr.ScSpecTypeDef.scSpecTypeU32()), input('share', xdr.ScSpecTypeDef.scSpecTypeU32())],
      outputs: [],
    }),
  ).toXDR()
  const name = Buffer.from('contractspecv0')
  const section = Buffer.concat([Buffer.from([name.length]), name, spec])
  // The length in wasm's own number format, always as two bytes.
  const size = [(section.length & 0x7f) | 0x80, section.length >> 7]
  return Buffer.concat([Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 0, ...size]), section])
}
