import { useState } from 'react'
import { queryOf, setQuery, useHash } from '../../router'
import { Button, Field } from '../../ui'
import { kept, useKept } from '../shared/kept'
import { type Filter, narrows, writeFilter } from './filter'

const views = kept<Record<string, string>>('views', {}, { device: true })

/** The visitor's own choices of bounties, under a name. */
export function Views({ filter }: { filter: Filter }) {
  const [all, set] = useKept(views)
  const [name, setName] = useState('')
  const now = queryOf(useHash()).toString()
  const wanted = name.trim()
  return (
    <details>
      <summary>Your saved views{Object.keys(all).length > 0 && ` (${Object.keys(all).length})`}</summary>
      <div className="stack">
        {Object.keys(all).length > 0 && (
          <ul className="tools-list">
            {Object.entries(all).map(([title, query]) => (
              <li key={title}>
                <Button quiet aria-pressed={query === now} onClick={() => setQuery(new URLSearchParams(query))}>
                  {title}
                </Button>
                <Button quiet aria-label={`Forget the view ${title}`} onClick={() => set(({ [title]: _, ...others }) => others)}>
                  Forget
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="tools-name"
          onSubmit={(event) => {
            event.preventDefault()
            if (!wanted) return
            set((before) => ({ ...before, [wanted]: writeFilter(filter).toString() }))
            setName('')
          }}
        >
          <Field label="Keep this view as" hint={narrows(filter) ? undefined : 'Nothing is chosen above, so it would show everything.'}>
            {(p) => <input {...p} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Button quiet type="submit" disabled={!wanted}>
            Keep the view
          </Button>
        </form>
      </div>
    </details>
  )
}
