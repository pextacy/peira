import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Account, canReceive, fund, THROWAWAY_WARNING, throwaway, TOKENS, tokenSymbol, trustUsdc } from '../../chain'
import { AddressLink, Button, Notice, Spinner } from '../../ui'
import { Failed, useAction } from '../shared/failure'
import { useWallet } from '../shared/wallet'

type State = 'checking' | 'unknown' | 'no account' | 'no trustline' | 'ready'

async function check(address: string, token: string): Promise<State> {
  if (await canReceive(address, token)) return 'ready'
  return (await canReceive(address, TOKENS.XLM)) ? 'no trustline' : 'no account'
}

/** Lets the hunter choose who is paid. `children` appear once that account can receive the reward. */
export function Payee({
  token,
  account,
  setAccount,
  locked,
  children,
}: {
  token: string
  account: Account | null
  setAccount: (account: Account | null) => void
  /** While an attack is being sent. */
  locked: boolean
  children: (account: Account) => ReactNode
}) {
  const [state, setState] = useState<State>('checking')
  const { wallet, connect } = useWallet()
  const { busy, failed, run } = useAction()

  useEffect(() => {
    if (!account) return
    let current = true
    setState('checking')
    run('check', async () => {
      try {
        if (account.kind === 'throwaway') await fund(account.address)
        const found = await check(account.address, token)
        if (current) setState(found)
      } catch (error) {
        if (current) setState('unknown')
        throw error
      }
    })
    return () => {
      current = false
    }
  }, [account, token])

  // The pressed button is gone once it worked. A keyboard goes on at the line that took its place.
  const place = useRef<HTMLParagraphElement & HTMLHeadingElement>(null)
  const pressed = useRef(false)
  useEffect(() => {
    if (!pressed.current || document.activeElement !== document.body) return
    pressed.current = false
    place.current?.focus({ preventScroll: true })
  }, [account, state])
  const choose = (next: Account | null) => {
    pressed.current = true
    setAccount(next)
  }

  if (!account) {
    return (
      <div className="stack">
        <h3 ref={place} tabIndex={-1} className="target">
          Who gets the reward?
        </h3>
        <div className="row">
          <Button onClick={() => choose(throwaway('hunter'))}>Use a throwaway account</Button>
          <Button
            quiet
            busy={!wallet && busy === 'connect'}
            onClick={() => (wallet ? choose(wallet) : run('connect', async () => choose(await connect())))}
          >
            {wallet ? 'Use your wallet' : 'Connect a wallet'}
          </Button>
          {wallet && (
            <Button quiet busy={busy === 'connect'} onClick={() => run('connect', async () => choose(await connect()))}>
              Connect another wallet
            </Button>
          )}
        </div>
        <p className="small muted">A throwaway account is made in this browser and needs no wallet. Either way it is test money.</p>
        <Failed title={wallet ? 'No other wallet connected' : 'No wallet connected'} failure={failed?.at === 'connect' ? failed : null} />
      </div>
    )
  }

  const fix = (name: string, work: () => Promise<unknown>) =>
    run(name, async () => {
      await work()
      const found = await check(account.address, token)
      pressed.current = found !== state
      setState(found)
    })

  return (
    <div className="stack">
      <div className="row">
        <p ref={place} tabIndex={-1} className="target">
          Paid to your {account.kind === 'throwaway' ? 'throwaway account' : 'wallet'} <AddressLink address={account.address} />
        </p>
        <Button quiet disabled={locked || busy !== null} onClick={() => choose(null)}>
          Change
        </Button>
      </div>
      {account.kind === 'throwaway' && <p className="small muted">{THROWAWAY_WARNING}</p>}

      {state === 'checking' && (
        <Spinner label={account.kind === 'throwaway' ? 'Getting the account ready with test XLM' : 'Checking the account'} />
      )}
      {state === 'no account' && (
        <Notice title="This account isn’t on testnet yet">
          <p>It needs a little test XLM first, also for the network fees. That is free.</p>
          <Button quiet busy={busy === 'fund'} onClick={() => fix('fund', () => fund(account.address))}>
            Get test XLM
          </Button>
        </Notice>
      )}
      {state === 'no trustline' && (
        <Notice title={`This account can’t hold ${tokenSymbol(token)} yet`}>
          <p>On Stellar an account has to allow a token before it can receive it. This is called a trustline, and it is one transaction.</p>
          <Button quiet busy={busy === 'trust'} onClick={() => fix('trust', () => trustUsdc(account))}>
            Allow test USDC
          </Button>
        </Notice>
      )}
      <Failed title="The account isn’t ready" failure={failed}>
        {state === 'unknown' && (
          <Button quiet onClick={() => choose({ ...account })}>
            Try again
          </Button>
        )}
      </Failed>
      {state === 'ready' && children(account)}
    </div>
  )
}
