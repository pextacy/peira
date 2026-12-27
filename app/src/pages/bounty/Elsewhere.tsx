import { useState } from 'react'
import { type Bounty, packSteps, rehearse, type Step, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { Button, Card, Reward } from '../../ui'
import { allBounties } from '../shared/everything'
import { Failed, useAction } from '../shared/failure'
import { useLoad } from '../shared/load'

/** More would keep the public server busy for too long. */
const MOST = 8

/** An attack that works here, rehearsed on the other open bounties for the same code. */
export function Elsewhere({ bounty: { id, offer }, steps }: { bounty: Bounty; steps: Step[] }) {
  const { value: all } = useLoad(allBounties)
  const [results, setResults] = useState<{ bounty: Bounty; text: string; works: boolean }[] | null>(null)
  const { busy, failed, run } = useAction()
  const same = (all ?? []).filter((b) => b.id !== id && b.status === 'Open' && b.offer.target === offer.target)
  const others = same.slice(0, MOST) // the list starts with the newest
  if (others.length === 0) return null

  const look = () =>
    run('look', async () => {
      const found = []
      for (const bounty of others) {
        const { broken, failedStep } = await rehearse(bounty.id, steps)
        found.push({ bounty, works: broken, text: broken ? 'Works there too' : failedStep !== null ? `Step ${failedStep + 1} fails there` : 'The rule holds there' })
      }
      setResults(found)
    })
  return (
    <Card title="The same attack elsewhere">
      <p>
        {same.length === 1 ? 'Another open bounty has' : `${same.length} other open bounties have`} the same contract. Each reward is paid on
        its own, so the attack has to be sealed there too. After your strike here everyone can read it.
        {same.length > MOST && ` Only the newest ${MOST} are rehearsed.`}
      </p>
      {!results && (
        <Button quiet busy={busy !== null} onClick={look}>
          Rehearse it there
        </Button>
      )}
      {results && (
        <ul className="tools-list">
          {results.map(({ bounty, text, works }) => (
            <li key={bounty.id}>
              <span>
                <a href={works ? `${to.bounty(bounty.id)}?attack=${packSteps(steps)}` : to.bounty(bounty.id)}>Bounty {bounty.id}</a> {text}
              </span>
              <Reward amount={bounty.offer.reward} token={tokenSymbol(bounty.offer.token)} />
            </li>
          ))}
        </ul>
      )}
      <Failed title="It couldn’t be rehearsed there" failure={failed} />
    </Card>
  )
}
