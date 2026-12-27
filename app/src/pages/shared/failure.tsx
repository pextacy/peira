import { type ReactNode, useState } from 'react'
import { explain, PeiraError } from '../../chain'
import { Notice, TxLink } from '../../ui'

export interface Failure {
  text: string
  /** The transaction, if one was sent before it went wrong. */
  tx?: string
  /** The arena's error number, if the arena refused. */
  code?: number
}

export const failure = (error: unknown): Failure => {
  const more = error instanceof PeiraError ? error : undefined
  return { text: explain(error), tx: more?.tx, code: more?.code }
}

/** Says what went wrong. Shows nothing as long as nothing did. */
export function Failed({ title, failure, children }: { title: ReactNode; failure?: Failure | null; children?: ReactNode }) {
  if (!failure) return null
  return (
    <Notice kind="error" title={title}>
      <p>{failure.text}</p>
      {failure.tx && (
        <p>
          <TxLink hash={failure.tx}>Look up the transaction</TxLink>
        </p>
      )}
      {children}
    </Notice>
  )
}

/** Runs one thing at a time and keeps the reason if it fails. `busy` is the name of what runs, `failed.at` of what failed. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<(Failure & { at: string }) | null>(null)

  async function run(name: string, work: () => Promise<unknown>) {
    setBusy(name)
    setFailed(null)
    try {
      await work()
    } catch (error) {
      setFailed({ ...failure(error), at: name })
    }
    setBusy(null)
  }

  return { busy, failed, run }
}
