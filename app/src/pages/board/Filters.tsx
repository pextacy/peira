import { type Bounty, parseAmount } from '../../chain'
import { fullUrl, to } from '../../router'
import { Button, CopyButton, Field, saveFile, Spinner } from '../../ui'
import { everything, type Filter, narrows, toCsv, toJson, toMarkdown, writeFilter } from './filter'
import { Views } from './Views'

interface Props {
  filter: Filter
  onChange: (filter: Filter) => void
  found: Bounty[]
  all: number
  /** Older bounties are still being read, so `found` isn't complete. */
  reading: boolean
  /** Which bounties were read, if not all. */
  part?: string
  /** Whether everything beyond searching and ordering is shown. */
  more: boolean
  onMore: (open: boolean) => void
}

export function Filters({ filter, onChange, found, all, reading, part, more, onMore }: Props) {
  const set = (part: Partial<Filter>) => onChange({ ...filter, ...part })
  return (
    <search className="board-filters">
      <div className="board-fields">
        <Field label="Search">
          {(p) => (
            <input {...p} type="search" value={filter.q} placeholder="Number, sponsor…" autoComplete="off" spellCheck={false} onChange={(e) => set({ q: e.target.value })} />
          )}
        </Field>
        <Field label="Order">
          {(p) => (
            <select {...p} value={filter.sort} onChange={(e) => set({ sort: e.target.value as Filter['sort'] })}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="reward">Highest reward first</option>
              <option value="attempts">Fewest attempts first</option>
            </select>
          )}
        </Field>
      </div>
      {narrows(filter) && (
        <div className="row">
          <span role="status">
            {found.length} of {all} fit{part && ' so far'}
          </span>
          <Button quiet onClick={() => onChange({ ...everything, sort: filter.sort })}>
            Show all again
          </Button>
        </div>
      )}
      <details open={more} onToggle={(event) => event.target === event.currentTarget && onMore(event.currentTarget.open)}>
        <summary>More choices</summary>
        <div className="stack">
          <div className="board-fields">
            <Field label="Rule">
              {(p) => (
                <select {...p} value={filter.rule} onChange={(e) => set({ rule: e.target.value as Filter['rule'] })}>
                  <option value="">Any</option>
                  <option value="NoProfit">No profit</option>
                  <option value="Solvent">Solvent</option>
                  <option value="Check">Own check</option>
                </select>
              )}
            </Field>
            <Field label="Token">
              {(p) => (
                <select {...p} value={filter.token} onChange={(e) => set({ token: e.target.value as Filter['token'] })}>
                  <option value="">Any</option>
                  <option>XLM</option>
                  <option>USDC</option>
                </select>
              )}
            </Field>
            <Field label="Contracts">
              {(p) => (
                <select {...p} value={filter.code} onChange={(e) => set({ code: e.target.value as Filter['code'] })}>
                  <option value="">All</option>
                  <option value="practice">Peira’s practice contracts</option>
                  <option value="others">Other contracts</option>
                </select>
              )}
            </Field>
            <Field label="Reward of at least" error={filter.min.trim() && !parseAmount(filter.min) ? 'Enter an amount, for example 5 or 2.5.' : undefined}>
              {(p) => <input {...p} value={filter.min} inputMode="decimal" autoComplete="off" onChange={(e) => set({ min: e.target.value })} />}
            </Field>
            <Field label="Status">
              {(p) => (
                <select {...p} value={filter.status} onChange={(e) => set({ status: e.target.value as Filter['status'] })}>
                  <option value="">Any</option>
                  <option>Open</option>
                  <option>Broken</option>
                  <option>Withdrawn</option>
                </select>
              )}
            </Field>
            <Field label="Notice of the sponsor">
              {(p) => (
                <select {...p} value={filter.notice} onChange={(e) => set({ notice: e.target.value as Filter['notice'] })}>
                  <option value="">Any</option>
                  <option value="none">Not given</option>
                  <option value="given">Given, so they may leave</option>
                </select>
              )}
            </Field>
          </div>
          <div className="row">
            <label className="check">
              <input type="checkbox" checked={filter.untried} onChange={(e) => set({ untried: e.target.checked })} />
              Without attempts
            </label>
            <label className="check">
              <input type="checkbox" checked={filter.watched} onChange={(e) => set({ watched: e.target.checked })} />
              Only watched
            </label>
            <label className="check">
              <input type="checkbox" checked={filter.others} onChange={(e) => set({ others: e.target.checked })} />
              Without your own
            </label>
          </div>
          <Views filter={filter} />
          <details>
            <summary>Share or save this list</summary>
            {reading && <Spinner label="Reading the older bounties too" />}
            {!reading && part && <p className="board-note">A copy or file holds only what was read so far: {part}.</p>}
            {!reading && <div className="row">
              <CopyButton text={() => fullUrl(`#/board?${writeFilter(filter)}`)}>Copy a link to this view</CopyButton>
              <CopyButton text={() => toMarkdown(found, (id) => fullUrl(to.bounty(id)))}>Copy as Markdown</CopyButton>
              <Button quiet onClick={() => saveFile('peira-bounties.csv', toCsv(found), 'text/csv')}>
                Save as CSV
              </Button>
              <Button quiet onClick={() => saveFile('peira-bounties.json', toJson(found), 'application/json')}>
                Save as JSON
              </Button>
            </div>}
          </details>
        </div>
      </details>
    </search>
  )
}
