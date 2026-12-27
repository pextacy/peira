import { useEffect, useState } from 'react'
import {
  type Account, balanceOf, fund, throwaway, THROWAWAY_WARNING, TOKENS, type TokenSymbol,
} from '../../chain'
import { AddressLink, Button, Notice, units } from '../../ui'
import { Failed, type Failure, failure, useAction } from '../shared/failure'
import { useWallet } from '../shared/wallet'
import { Choice } from './Choice'

/** Who locks the reward: a throwaway account, or the sponsor's own wallet. */
export function Payer({
  account,
  token,
  onChange,
}: {
  account: Account | null
  token: TokenSymbol
  onChange: (account: Account | null) => void
}) {
  const [kind, setKind] = useState<Account['kind'] | null>(account?.kind ?? null)
  const { wallet, connect } = useWallet()
  const { busy, failed, run } = useAction()
  // undefined = not known yet, null = the account can't hold this token
  const [balance, setBalance] = useState<bigint | null>()
  const [unread, setUnread] = useState<Failure | null>(null)
  /** Raised to read the balance again. */
  const [reads, setReads] = useState(0)
  const address = account?.address

  useEffect(() => {
    let current = true
    setBalance(undefined)
    setUnread(null)
    if (address) {
      balanceOf(address, TOKENS[token]).then(
        (found) => current && setBalance(found),
        (error: unknown) => current && setUnread(failure(error)),
      )
    }
    return () => {
      current = false
    }
  }, [address, token, reads])

  const getMoney = (to: string) =>
    run('fund', async () => {
      await fund(to)
      setReads((n) => n + 1)
    })

  function choose(next: Account['kind']) {
    setKind(next)
    const chosen = next === 'throwaway' ? throwaway('sponsor') : wallet
    onChange(chosen)
    if (next === 'throwaway' && chosen) void getMoney(chosen.address)
  }

  return (
    <fieldset className="stack">
      <legend>Who pays the reward?</legend>
      <Choice group="payer" checked={kind === 'throwaway'} onChoose={() => choose('throwaway')} title="A throwaway account">
        Made in this browser, with 10,000 test XLM. Good for trying it out.
      </Choice>
      <Choice group="payer" checked={kind === 'wallet'} onChoose={() => choose('wallet')} title="My wallet">
        Set it to testnet first. The simplest way to take a reward back later, and the only way to pay in USDC.
      </Choice>

      {kind === 'throwaway' && (
        <Notice title="Close this tab, and the account is gone">
          <p>{THROWAWAY_WARNING}</p>
          <p>Without it the reward can’t be taken back. It can then only be won. After the opening you can save the account to a file.</p>
        </Notice>
      )}
      {account && (
        <p>
          <AddressLink address={account.address} />{' '}
          <span className="muted">
            {busy === 'fund' && !balance
              ? 'is getting test money'
              : balance != null
                ? `holds ${units(balance)} ${token}`
                : balance === null && `can’t hold ${token} yet`}
          </span>
        </p>
      )}
      {account?.kind === 'wallet' && balance === null && token === 'XLM' && (
        <Button quiet busy={busy === 'fund'} onClick={() => getMoney(account.address)}>
          Get 10,000 test XLM
        </Button>
      )}
      <Failed title="The balance couldn’t be read" failure={unread}>
        <Button quiet onClick={() => setReads((n) => n + 1)}>
          Try again
        </Button>
      </Failed>
      {kind === 'wallet' && (
        <Button quiet busy={busy === 'connect'} onClick={() => run('connect', async () => onChange(await connect()))}>
          {account ? 'Connect another wallet' : 'Connect a wallet'}
        </Button>
      )}
      <Failed
        title={failed?.at !== 'connect' ? 'The account isn’t ready' : account ? 'No other wallet connected' : 'No wallet connected'}
        failure={failed}
      />
    </fieldset>
  )
}
