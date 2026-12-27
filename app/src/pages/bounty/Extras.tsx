// Around a bounty: moving on, its code, its terms, and what the visitor keeps about it.
import { type ReactNode, useCallback, useState } from 'react'
import { ARENA, type Bounty, getCount, getSpec, getWasm, hashOf, PeiraError, type Step, termsOf, tokenSymbol, writeTerms } from '../../chain'
import { fullUrl, to } from '../../router'
import { Button, ButtonLink, Card, CopyButton, differences, Field, FileButton, Notice, Prose, Reward, saveFile, span, Spinner, StatusTag, units } from '../../ui'
import { allBounties } from '../shared/everything'
import { Failed, useAction } from '../shared/failure'
import { useKept } from '../shared/kept'
import { useLoad } from '../shared/load'
import { notes, progress, type ProgressName, states } from '../shared/mine'
import { toggleWatch, WatchButton } from '../shared/watch'
import { useShortcuts } from '../../shell/keys'
import { calendarFile } from './calendar'
import { badge, bountyMarkdown } from './share'

export function Moves({ id }: { id: number }) {
  // Without the count the way forward is only missing.
  const { value: count } = useLoad(getCount)
  useShortcuts((key) => {
    if (key === 'w') toggleWatch(id)
    else if (key === 'j' && count !== undefined && id < count) window.location.hash = to.bounty(id + 1)
    else if (key === 'k' && id > 1) window.location.hash = to.bounty(id - 1)
    else return false
    return true
  })
  return (
    <div className="row bounty-moves">
      <WatchButton id={id} />
      <CopyButton text={() => fullUrl(to.bounty(id))}>Copy the link</CopyButton>
      <nav className="row" aria-label="Other bounties">
        {id > 1 && <a href={to.bounty(id - 1)}>Bounty {id - 1}</a>}
        {count !== undefined && id < count && <a href={to.bounty(id + 1)}>Bounty {id + 1}</a>}
      </nav>
    </div>
  )
}

/** How long the notice still runs, and a reminder for the visitor's own calendar. */
export function Leaving({ id, leavesAt, now }: { id: number; leavesAt: number; now: number }) {
  if (leavesAt <= now) return null
  return (
    <div className="row">
      <strong>{span(leavesAt - now)} left</strong>
      <Button quiet onClick={() => saveFile(`peira-bounty-${id}.ics`, calendarFile(id, leavesAt, fullUrl(to.bounty(id))), 'text/calendar')}>
        Save a reminder for your calendar
      </Button>
    </div>
  )
}

/** The compiled code: save it, or compare it with a file. */
export function CodeTools({ hash, name }: { hash: string; name: string }) {
  const [same, setSame] = useState<{ file: string; yes: boolean } | null>(null)
  const { busy, failed, run } = useAction()

  const save = () =>
    run('save', async () => {
      const code = await getWasm(hash)
      if (!code) throw new PeiraError('The code of this contract isn’t on testnet (any more).')
      if (hashOf(code) !== hash) throw new PeiraError('The server sent different code than it should, so it wasn’t saved.')
      saveFile(`${name}-${hash.slice(0, 8)}.wasm`, code, 'application/wasm')
    })
  const compare = (file: File) =>
    run('compare', async () => {
      setSame(null)
      setSame({ file: file.name, yes: hashOf(new Uint8Array(await file.arrayBuffer())) === hash })
    })
  return (
    <div className="stack">
      <div className="row">
        <Button quiet busy={busy === 'save'} onClick={save}>
          Save the compiled code
        </Button>
        <FileButton accept=".wasm,application/wasm" onFile={compare}>
          Compare with your file
        </FileButton>
        <CopyButton text={hash}>Copy the hash</CopyButton>
      </div>
      {same && (
        <Notice kind={same.yes ? 'done' : 'error'} title={same.yes ? `${same.file} is this code` : `${same.file} is different code`}>
          <p>{same.yes ? 'Both have the same hash.' : 'The hashes differ. Another compiler version can cause that too.'}</p>
        </Notice>
      )}
      <Failed title="That didn’t work" failure={failed} />
    </div>
  )
}

/** Everything that the contract offers, also what an attack can't call. */
export function Functions({ target }: { target: string }) {
  const { value: spec, failed, again } = useLoad(useCallback(() => getSpec(target), [target]))
  if (failed) {
    return (
      <Failed title="The functions couldn’t be read" failure={failed}>
        <Button quiet onClick={again}>
          Try again
        </Button>
      </Failed>
    )
  }
  if (!spec) return <Spinner label="Reading the functions" />
  return (
    <ul className="bounty-funcs">
      {[...(spec.constructor ? [spec.constructor] : []), ...spec.functions].map(({ name, params, returns, doc, usable }) => (
        <li key={name}>
          <code>
            <strong>{name}</strong>({params.map((p) => `${p.name}: ${p.type}`).join(', ')}){returns !== '()' && ` -> ${returns}`}
          </code>
          {doc && (
            <p className="small muted">
              <Prose text={doc} />
            </p>
          )}
          {name === '__constructor' ? (
            <p className="small muted">Runs once, when the copy is made. An attack can’t call it.</p>
          ) : (
            !usable && <p className="small muted">An attack can’t call it, because Peira can’t fill in all of its values.</p>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Other bounties for exactly the same code. */
export function SameCode({ bounty: { id, offer } }: { bounty: Bounty }) {
  const { value: all } = useLoad(allBounties)
  const others = all?.filter((other) => other.offer.target === offer.target && other.id !== id) ?? []
  if (others.length === 0) return null
  // Open ones first: there an attack can still win something.
  const shown = others.toSorted((a, b) => Number(b.status === 'Open') - Number(a.status === 'Open') || b.id - a.id).slice(0, 5)
  return (
    <Card title="The same contract elsewhere">
      <p className="small muted">An attack that works on one of them often works on the others, if the scene and the rule are the same.</p>
      <ul className="tools-list">
        {shown.map((other) => (
          <li key={other.id}>
            <span>
              <a href={to.bounty(other.id)}>Bounty {other.id}</a> <StatusTag status={other.status} leaving={other.leavesAt > 0} />
            </span>
            <Reward amount={other.offer.reward} token={tokenSymbol(other.offer.token)} paid={other.status === 'Broken'} />
            <Different bounty={offer} other={other} id={id} />
          </li>
        ))}
      </ul>
      {others.length > shown.length && <a href={`${to.board}?q=${offer.target}`}>See all {others.length + 1} on the board</a>}
    </Card>
  )
}

function Different({ id, bounty, other }: { id: number; bounty: Bounty['offer']; other: Bounty }) {
  const found = differences(bounty, other.offer, (offer) => `${units(offer.reward)} ${tokenSymbol(offer.token)}`)
  if (found.length === 0) return <span className="small muted bounty-different">The same terms as here</span>
  return (
    <details className="small bounty-different">
      <summary>What differs from here</summary>
      <ul>
        {found.map(({ what, a, b }) => (
          <li key={what}>
            <strong>{what}</strong>
            <br />
            Bounty {id}: {a}
            <br />
            Bounty {other.id}: {b}
          </li>
        ))}
      </ul>
    </details>
  )
}

/** Whatever else this sponsor has posted. */
export function BySponsor({ bounty: { id, offer } }: { bounty: Bounty }) {
  const { value: all } = useLoad(allBounties)
  const others = all?.filter((other) => other.offer.sponsor === offer.sponsor && other.id !== id) ?? []
  if (others.length === 0) return null
  const shown = others.toSorted((a, b) => b.id - a.id).slice(0, 5)
  const count = (status: string) => others.filter((other) => other.status === status).length
  return (
    <Card title="Also by this sponsor">
      <p className="small muted">
        {others.length === 1 ? '1 other bounty' : `${others.length} other bounties`}: {count('Open')} open, {count('Broken')} broken, {count('Withdrawn')} withdrawn.
      </p>
      <ul className="tools-list">
        {shown.map((other) => (
          <li key={other.id}>
            <span>
              <a href={to.bounty(other.id)}>Bounty {other.id}</a> <StatusTag status={other.status} leaving={other.leavesAt > 0} />
            </span>
            <Reward amount={other.offer.reward} token={tokenSymbol(other.offer.token)} paid={other.status === 'Broken'} />
          </li>
        ))}
      </ul>
      {others.length > shown.length && <a href={`${to.board}?q=${offer.sponsor}`}>See all of them on the board</a>}
    </Card>
  )
}

export function PassOn({ bounty }: { bounty: Bounty }) {
  return (
    <Card title="Tell others">
      <p className="small muted">For a README, an issue or a message. Both show the bounty as it is now, and don’t change by themselves.</p>
      <div className="row">
        <CopyButton text={() => bountyMarkdown(bounty, fullUrl(to.bounty(bounty.id)))}>Copy a summary in Markdown</CopyButton>
        <Button quiet onClick={() => saveFile(`peira-bounty-${bounty.id}.svg`, badge(bounty), 'image/svg+xml')}>
          Save a badge
        </Button>
      </div>
    </Card>
  )
}

export function TermsCard({ bounty: { id, offer } }: { bounty: Bounty }) {
  return (
    <Card title="Use these terms">
      <p className="small muted">For a sponsor who repaired a contract, or wants a second try with another reward.</p>
      <div className="row">
        <ButtonLink quiet href={to.openLike(id)}>
          Open a bounty like this
        </ButtonLink>
        <Button quiet onClick={() => saveFile(`peira-terms-${id}.json`, writeTerms(termsOf(offer)), 'application/json')}>
          Save the terms to a file
        </Button>
      </div>
    </Card>
  )
}

export function Notes({ id }: { id: number }) {
  const [all, setAll] = useKept(notes)
  const [far, setFar] = useKept(states)
  return (
    <Card title="Your notes">
      <Field label="How far you are" hint="The board shows it to you.">
        {(p) => (
          <select
            {...p}
            value={far[id] ?? ''}
            onChange={(e) => {
              const next = e.target.value as ProgressName | ''
              setFar(({ [id]: _, ...others }) => (next ? { ...others, [id]: next } : others))
            }}
          >
            <option value="">Not said</option>
            {Object.entries(progress).map(([name, text]) => (
              <option key={name} value={name}>
                {text}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Notes about this bounty" hint="Only you see them. They stay on this device.">
        {(p) => (
          <textarea
            {...p}
            rows={4}
            maxLength={5000}
            value={all[id] ?? ''}
            onChange={(e) => {
              const text = e.target.value
              setAll(({ [id]: _, ...others }) => (text ? { ...others, [id]: text } : others))
            }}
          />
        )}
      </Field>
    </Card>
  )
}

/** The same rehearsal without this page. Names of functions can't hold anything that a shell would run, but this makes sure. */
export function CommandLine({ id, steps }: { id: number; steps: Step[] }): ReactNode {
  if (!steps.every((step) => /^\w+$/.test(step.func))) return null
  const command = `stellar contract invoke --network testnet --id ${ARENA} --source-account YOUR_ACCOUNT --send no -- rehearse --id ${id} --steps '${JSON.stringify(steps)}' --nonce $(openssl rand -hex 32)`
  return (
    <details>
      <summary>Rehearse it from the command line</summary>
      <div className="stack">
        <p className="small muted">With the Stellar CLI 30. Put the name of one of your testnet accounts where it says YOUR_ACCOUNT. Nothing is sent.</p>
        <pre className="bounty-command" tabIndex={0} aria-label="Command that rehearses this attack">
          {command}
        </pre>
        <div>
          <CopyButton text={command}>Copy the command</CopyButton>
        </div>
      </div>
    </details>
  )
}
