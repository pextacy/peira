import { useState, type ReactNode } from 'react'
import { explain } from '../../chain'
import { Field } from '../../ui'
import type { Code } from './form'

/** A field for a .wasm file. The file is read here in the browser; nothing is sent yet. */
export function CodeFile({
  label,
  hint,
  code,
  read,
  onChange,
}: {
  label: string
  hint: ReactNode
  code: Code | null
  read: (file: File) => Promise<Code>
  onChange: (code: Code) => void
}) {
  const [error, setError] = useState<string>()
  const [over, setOver] = useState(false)

  async function choose(file: File | undefined) {
    if (!file) return
    setError(undefined)
    try {
      onChange(await read(file))
    } catch (reason) {
      // The field now shows the name of the wrong file, but the earlier one stays.
      setError(`${file.name}: ${explain(reason)}${code ? ` Still using ${code.name}.` : ''}`)
    }
  }

  return (
    <div
      className={over ? 'stack open-drop over' : 'stack open-drop'}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault() // otherwise the browser would open the file and leave the page
        setOver(false)
        void choose(e.dataTransfer.files[0])
      }}
    >
      <Field label={label} hint={hint} error={error && <span role="alert">{error}</span>}>
        {(p) => (
          <input
            {...p}
            type="file"
            accept=".wasm,application/wasm"
            className="open-file"
            // Without this, a browser ignores the same file after it was built again.
            onClick={(e) => (e.currentTarget.value = '')}
            onChange={(e) => choose(e.target.files?.[0])}
          />
        )}
      </Field>
      {code && (
        <p role="status">
          <strong>{code.name}</strong>{' '}
          <span className="muted">
            read, {code.spec.functions.length} {code.spec.functions.length === 1 ? 'function' : 'functions'}
          </span>
        </p>
      )}
    </div>
  )
}
