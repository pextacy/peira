import type { Account } from '../../chain'
import { fullUrl, to } from '../../router'
import { Arrived, Button, ButtonLink, Card, CopyButton, Facts, Notice, Page, Reward, TxLink, units } from '../../ui'
import { invitation, markdown } from './invitation'

export interface Done {
  id: number
  tx: string
  reward: bigint
  token: string
  payer: Account['kind']
  /** The rule as a sentence. */
  rule: string
}

const amount = (reward: bigint, token: string) => `${units(reward)} ${token}`

export function Opened({ id, tx, reward, token, payer, rule, onAgain }: Done & { onAgain: () => void }) {
  return (
    <Arrived scroll="start">
      <Page title={`Bounty ${id} is open`} lead="Anyone can attack your contract now. Whoever breaks the rule is paid by the network at once.">
        <Card>
          <Facts
            items={[
              ['Locked', <Reward amount={reward} token={token} />],
              ['Recorded', <TxLink hash={tx} />],
            ]}
          />
          {payer === 'throwaway' && (
            <Notice>
              <p>The account that opened it lives in this tab only. When you close the tab, the reward can’t be taken back any more.</p>
              <p>
                <a href={to.yours}>Save the account to a file</a>
              </p>
            </Notice>
          )}
          <h3>Tell people about it</h3>
          <p>{invitation(id, amount(reward, token), rule, fullUrl(to.bounty(id)))}</p>
          <div className="row">
            <CopyButton text={() => invitation(id, amount(reward, token), rule, fullUrl(to.bounty(id)))}>Copy this text</CopyButton>
            <CopyButton text={() => markdown(id, amount(reward, token), fullUrl(to.bounty(id)))}>Copy a link for your README</CopyButton>
          </div>
          <div className="row">
            <ButtonLink href={to.bounty(id)}>Go to the bounty</ButtonLink>
            <ButtonLink quiet href={to.board}>
              See it on the board
            </ButtonLink>
            <Button quiet onClick={onAgain}>
              Open another one
            </Button>
          </div>
        </Card>
      </Page>
    </Arrived>
  )
}
