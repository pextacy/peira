import { useEffect, useState } from 'react'
import {
  type Account, balanceOf, fund, throwaway, THROWAWAY_WARNING, TOKENS, type TokenSymbol,
} from '../../chain'
import { AddressLink, Button, Notice, units } from '../../ui'
import { Failed, useAction } from '../shared/failure'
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
  const [funded, setFunded] = useState(0)
  const address = account?.address

  useEffect(() => {
    let current = true
    setBalance(undefined)
    if (address) {
      balanceOf(address, TOKENS[token]).then(
        (found) => current && setBalance(found),
        () => {}, // Only a help. Trying the opening names the problem.
      )
    }
    return () => {
      current = false
    }
  }, [address, token, funded])

  const getMoney = (to: string) =>
    run('fund', async () => {
      await fund(to)
      setFunded((n) => n + 1)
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
        Set it to testnet first. You need this to take a reward back later, or to pay in USDC.
      </Choice>

      {kind === 'throwaway' && (
        <Notice title="Close this tab, and the account is gone">
          <p>{THROWAWAY_WARNING}</p>
          <p>Without it the reward can’t be taken back. It can then only be won.</p>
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
