// Buttons that copy, save a file or read one.
import { type ReactNode, useEffect, useState } from 'react'
import { Button } from './parts'

/** Copies text. `text` can be a function, for text that is long or only known at the press. */
export function CopyButton({ text, children = 'Copy', label }: { text: string | (() => string); children?: ReactNode; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle')
  useEffect(() => {
    if (state !== 'copied') return
    const timer = setTimeout(() => setState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(typeof text === 'string' ? text : text())
      setState('copied')
    } catch {
      setState('refused')
    }
  }
  return (
    <>
      <Button quiet onClick={copy} aria-label={state === 'idle' ? label : undefined}>
        {state === 'copied' ? 'Copied' : children}
      </Button>
      <span className={state === 'refused' ? 'small field-error' : 'hidden'} role="status">
        {state === 'copied' ? 'Copied' : state === 'refused' ? 'The browser didn’t allow copying.' : ''}
      </span>
    </>
  )
}

/** Hands a file to the visitor. It is made here in the browser. */
export function saveFile(name: string, content: string | Uint8Array, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Reads a file that the visitor chooses. Looks like a button, and works with the keyboard like one. */
export function FileButton({ accept, onFile, disabled, children }: { accept: string; onFile: (file: File) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="button quiet file-button">
      {children}
      <input
        type="file"
        className="hidden"
        accept={accept}
        disabled={disabled}
        onClick={(e) => (e.currentTarget.value = '')} // so that the same file can be chosen again
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
        }}
      />
    </label>
  )
}
