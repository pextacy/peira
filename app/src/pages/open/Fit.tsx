import { hashOf } from '../../chain'
import { CopyButton, Facts, short } from '../../ui'
import { amountFuncs, type Code, MAX_BYTES } from './form'

/** What this code is, and which parts of Peira it fits. */
export function Fit({ code }: { code: Code }) {
  const { functions, constructor } = code.spec
  const usable = functions.filter((f) => f.usable)
  const solvent = amountFuncs(code).map((f) => f.name)
  const hash = hashOf(code.bytes)
  return (
    <Facts
      items={[
        ['Size', `${(code.bytes.length / 1024).toFixed(1)} KiB of at most ${MAX_BYTES / 1024}`],
        ['Hash', <span className="row"><code title={hash}>{short(hash, 8, 6)}</code> <CopyButton text={hash}>Copy the hash</CopyButton></span>],
        ['Constructor', !constructor || constructor.usable ? 'Fits' : 'Doesn’t fit. It needs a value that Peira can’t fill in.'],
        ['Attacks', `Can call ${usable.length} of its ${functions.length} functions`],
        ['Rules', solvent.length ? `All three. For “solvent”: ${solvent.join(', ')}` : 'No profit, and your own check. No function returns what the contract owes.'],
      ]}
    />
  )
}
