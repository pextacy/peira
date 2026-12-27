import { type ReactNode, useRef, useState } from 'react'
import { Button, CopyButton, Field, saveFile } from '../../ui'
import { kept, useKept } from '../shared/kept'
import checker from '../../../../examples/checker/src/lib.rs?raw'
import level1 from '../../../../examples/level1/src/lib.rs?raw'
import level2 from '../../../../examples/level2/src/lib.rs?raw'
import vault from '../../../../examples/vault/src/lib.rs?raw'
import fixed from '../../../../examples/fixed/src/lib.rs?raw'
import level3 from '../../../../examples/level3/src/lib.rs?raw'

/** The comment at the top of each file (`//!`) names the bug, so it is never shown. */
const withoutHeader = (code: string) => code.replace(/^\/\/!.*\n/gm, '').trimEnd()

export const sources = {
  vault: withoutHeader(vault),
  level1: withoutHeader(level1),
  level2: withoutHeader(level2),
  level3: withoutHeader(level3),
  checker: withoutHeader(checker),
  fixed: withoutHeader(fixed),
}

const wrap = kept('wrap', false, { device: true })

/** Contract code to read, with line numbers and a way to each function. It scrolls inside its own box, also with the keyboard. */
export function Source({ code, label, file = 'lib.rs' }: { code: string; label: string; file?: string }) {
  const box = useRef<HTMLPreElement>(null)
  const lines = code.split('\n')
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const [wrapped, setWrapped] = useKept(wrap)
  const wanted = text.trim().toLowerCase()
  const hits = wanted ? lines.flatMap((line, i) => (line.toLowerCase().includes(wanted) ? [i] : [])) : []
  const funcs = lines.flatMap((line, i) => {
    const name = /^\s*pub fn (?!__)(\w+)/.exec(line)?.[1]
    return name ? [{ name, i }] : []
  })

  function find(next: number) {
    if (!hits.length) return
    const nr = (next + hits.length) % hits.length
    setAt(nr)
    go(hits[nr]!, false)
  }

  function go(i: number, focus = true) {
    const line = box.current?.querySelector<HTMLElement>(`[data-line="${i}"]`)
    if (!box.current || !line) return
    // Only the box moves, not the page.
    box.current.scrollTop = line.offsetTop - box.current.offsetTop - 12
    if (focus) box.current.focus({ preventScroll: true })
  }
  return (
    <div className="stack">
      <div className="row levels-jumps" role="group" aria-label="Go to a function">
        {funcs.map(({ name, i }) => (
          <Button key={name} quiet onClick={() => go(i)}>
            {name}
          </Button>
        ))}
        <CopyButton text={code}>Copy the code</CopyButton>
        <Button quiet onClick={() => saveFile(file, code + '\n')}>
          Save the code
        </Button>
      </div>
      <form
        className="tools-name levels-find"
        onSubmit={(event) => {
          event.preventDefault()
          find(at + 1)
        }}
      >
        <Field label="Find in the code">
          {(p) => (
            <input
              {...p}
              type="search"
              value={text}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setText(e.target.value)
                setAt(-1) // the first press goes to the first place
              }}
            />
          )}
        </Field>
        <Button quiet type="submit" disabled={!hits.length}>
          Next place
        </Button>
        <label className="check">
          <input type="checkbox" checked={wrapped} onChange={(e) => setWrapped(e.target.checked)} />
          Wrap long lines
        </label>
        <span className="small muted" role="status">
          {wanted && (hits.length === 0 ? 'Not in this code' : at < 0 ? `In ${hits.length === 1 ? '1 line' : `${hits.length} lines`}` : `${at + 1} of ${hits.length}, line ${hits[at]! + 1}`)}
        </span>
      </form>
      <pre ref={box} className={wrapped ? 'levels-source wrapped' : 'levels-source'} tabIndex={0} role="region" aria-label={label}>
        <code>
          {lines.map((line, i) => (
            <span key={i} data-line={i} className={line.trimStart().startsWith('//') ? 'muted' : undefined}>
              {marked(line, wanted)}
              {'\n'}
            </span>
          ))}
        </code>
      </pre>
    </div>
  )
}

/** The line with every place marked where `wanted` stands. */
function marked(line: string, wanted: string): ReactNode {
  if (!wanted) return line
  const parts: ReactNode[] = []
  let from = 0
  for (let i = line.toLowerCase().indexOf(wanted); i >= 0; i = line.toLowerCase().indexOf(wanted, from)) {
    parts.push(line.slice(from, i), <mark key={i}>{line.slice(i, i + wanted.length)}</mark>)
    from = i + wanted.length
  }
  return parts.length ? [...parts, line.slice(from)] : line
}
