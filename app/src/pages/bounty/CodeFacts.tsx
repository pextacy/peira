import { useCallback } from 'react'
import { getWasm, inspect, PeiraError } from '../../chain'
import { Button, Facts, Spinner } from '../../ui'
import { Failed } from '../shared/failure'
import { useLoad } from '../shared/load'

/** What the compiled code says about itself. */
export function CodeFacts({ hash }: { hash: string }) {
  const load = useCallback(async () => {
    const code = await getWasm(hash)
    if (!code) throw new PeiraError('The code of this contract isn’t on the network (any more).')
    return inspect(code)
  }, [hash])
  const { value, failed, again } = useLoad(load)
  if (failed) {
    return (
      <Failed title="The code couldn’t be read" failure={failed}>
        <Button quiet onClick={again}>
          Try again
        </Button>
      </Failed>
    )
  }
  if (!value) return <Spinner label="Reading the compiled code" />
  const { bytes, rust, sdk, cli, reaches, errors } = value
  return (
    <>
      <h3>How it was built</h3>
      <Facts
        items={[
          ['Size', `${(bytes / 1024).toFixed(1)} KiB`],
          ['Rust', rust ?? 'Not said'],
          ['Soroban SDK', sdk ?? 'Not said'],
          ['Stellar CLI', cli ?? 'Not said'],
        ]}
      />
      <p className="small muted">The builder writes this into the file, so it is a claim and not a proof.</p>
      <h3>What it can use</h3>
      {reaches.length === 0 && <p>None of the things that Peira looks for.</p>}
      {reaches.length > 0 && (
        <ul className="bounty-reaches">
          {reaches.map(({ what, matters }) => (
            <li key={what}>
              {what}
              {matters && <strong>. A strike can end differently than your rehearsal</strong>}
            </li>
          ))}
        </ul>
      )}
      {errors.length > 0 && (
        <>
          <h3>Its own errors</h3>
          <ul className="bounty-reaches">
            {errors.map(({ code, name, doc }) => (
              <li key={code}>
                {code}: <code>{name}</code> {doc && <span className="muted">{doc}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
