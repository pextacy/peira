// What stands below the first screen: how a bounty goes, and what is on testnet right now.
import { type Bounty, TOKENS, tokenSymbol } from '../../chain'
import { to } from '../../router'
import { ButtonLink, Card, Emblem, Reward } from '../../ui'
import { contractName } from '../board/OpenBounty'
import { allBounties } from '../shared/everything'
import { useLoad } from '../shared/load'

const steps = [
  { crack: 0, title: 'Post', text: 'A sponsor locks a reward and names a rule. The terms can’t be changed after that.' },
  { crack: 0.12, title: 'Rehearse', text: 'A hunter tries an attack on a fresh copy, as often as they like. It is free, and nobody sees it on Stellar.' },
  { crack: 0.25, title: 'Seal', text: 'The hunter records a fingerprint of the attack, so nobody can copy it and be faster.' },
  { crack: 1, title: 'Strike', text: 'Stellar runs the attack and checks the rule. If it breaks, the reward is paid in that transaction.' },
]

export function How() {
  return (
    <section className="stack">
      <h2>How a bounty works</h2>
      <ol className="home-how">
        {steps.map(({ crack, title, text }) => (
          <li key={title}>
            <Emblem to={crack} />
            <h3>{title}</h3>
            <p className="muted">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Only an addition, so it shows nothing if testnet doesn't answer. */
export function Now() {
  const { value: all } = useLoad(allBounties)
  if (!all?.length) return null
  const open = all.filter(({ status }) => status === 'Open')
  const broken = all.filter(({ status }) => status === 'Broken')
  const xlm = (bounties: Bounty[]) => bounties.filter(({ offer }) => offer.token === TOKENS.XLM).reduce((sum, { offer }) => sum + offer.reward, 0n)
  return (
    <section className="stack">
      <h2>Right now</h2>
      <dl className="home-numbers">
        <div>
          <dt>Open bounties</dt>
          <dd>{open.length}</dd>
        </div>
        <div>
          <dt>Waiting for a hunter</dt>
          <dd>
            <Reward amount={xlm(open)} token="XLM" />
          </dd>
        </div>
        <div>
          <dt>Broken so far</dt>
          <dd>{broken.length}</dd>
        </div>
        <div>
          <dt>Paid out</dt>
          <dd>
            <Reward amount={xlm(broken)} token="XLM" paid />
          </dd>
        </div>
      </dl>
      <p className="small muted">Most of the broken ones are visitors who tried Peira and played both sides.</p>
      <div className="home-lists">
        <List title="Open" bounties={open} href={to.bounty} />
        <List title="Just broken" bounties={broken} href={to.trial} />
      </div>
    </section>
  )
}

function List({ title, bounties, href }: { title: string; bounties: Bounty[]; href: (id: number) => string }) {
  const newest = bounties.toSorted((a, b) => b.id - a.id).slice(0, 5)
  return (
    <Card title={title} aside={<a href={to.board}>See the board</a>}>
      {newest.length === 0 && <p className="muted">None at the moment.</p>}
      <ul className="tools-list">
        {newest.map(({ id, offer, status }) => (
          <li key={id}>
            <span>
              <a href={href(id)}>Bounty {id}</a> <span className="muted">{contractName(offer.target)}</span>
            </span>
            <Reward amount={offer.reward} token={tokenSymbol(offer.token)} paid={status === 'Broken'} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function Ways() {
  return (
    <div className="home-lists home-ways">
      <Card title="You look for bugs">
        <p className="muted">Three contracts with a planted bug, from easy to hard. Build an attack in the browser and get paid.</p>
        <ButtonLink quiet href={to.levels}>
          Try the levels
        </ButtonLink>
      </Card>
      <Card title="You are about to launch a contract">
        <p className="muted">Upload the .wasm file, describe the scene, choose the rule and lock a reward. The form checks that it works before anything is locked.</p>
        <ButtonLink quiet href={to.open}>
          Open a bounty
        </ButtonLink>
      </Card>
    </div>
  )
}
