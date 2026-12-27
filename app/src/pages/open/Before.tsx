// What a sponsor should know before they press the button that locks the reward.
import { useCallback, useMemo } from 'react'
import { balanceOf, hashOf, type Offer, TOKENS, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { CopyButton, Notice, units } from '../../ui'
import { allBounties } from '../shared/everything'
import { useLoad } from '../shared/load'
import { openCommand } from './command'
import type { Code } from './form'

/** Open bounties for exactly this code. A second one is allowed, but often a mistake. */
export function AlreadyPosted({ code }: { code: Code }) {
  const { value: all } = useLoad(allBounties)
  const hash = useMemo(() => hashOf(code.bytes), [code.bytes])
  const found = all?.filter((b) => b.status === 'Open' && b.offer.target === hash) ?? []
  if (found.length === 0) return null
  return (
    <Notice title={found.length === 1 ? 'There is an open bounty for this code already' : `There are ${found.length} open bounties for this code already`}>
      <p>
        {found.slice(0, 5).map(({ id }, i) => (
          <span key={id}>
            {i > 0 && ', '}
            <a href={to.bounty(id)}>Bounty {id}</a>
          </span>
        ))}
        {found.length > 5 && ` and ${found.length - 5} more`}. You can open another one. An attack that works on one of them may win{' '}
        {found.length === 1 ? 'both' : 'all of them'}.
      </p>
    </Notice>
  )
}

/** 1 XLM. The network lets no account hold less, and takes the fee before the reward. */
const RESERVE = 10_000_000n

/** What the account holds once the reward and the fee are gone. */
export function LeftAfter({ offer: { sponsor, token, reward }, fee }: { offer: Offer; fee: bigint }) {
  const { value } = useLoad(useCallback(() => balanceOf(sponsor, token), [sponsor, token]))
  if (value == null) return null
  const xlm = token === TOKENS.XLM
  const left = value - reward - (xlm ? fee : 0n)
  return (
    <p className="small muted">
      Your account holds {units(value)} {tokenSymbol(token)} now.{' '}
      {xlm && left < RESERVE
        ? 'That isn’t enough: the account has to keep at least 1 XLM, and the fee comes on top.'
        : left < 0n
          ? 'That isn’t enough.'
          : `About ${units(left)} are left after the opening.`}
    </p>
  )
}

export function CommandLine({ offer }: { offer: Offer }) {
  const command = openCommand(offer)
  if (!command) return null
  return (
    <details>
      <summary>Open it from the command line instead</summary>
      <div className="stack">
        <p className="small muted">
          With the Stellar CLI 30. YOUR_ACCOUNT stands for the account that pays, and it has to be the sponsor named in the offer. This
          sends the transaction and locks the reward.
        </p>
        <pre className="open-command" tabIndex={0} aria-label="Command that opens this bounty">
          {command}
        </pre>
        <div>
          <CopyButton text={command}>Copy the command</CopyButton>
        </div>
      </div>
    </details>
  )
}
