import { useState } from 'react'
import { addressNames, Button, Field } from '../../ui'
import { useKept } from './kept'

/** Lets the visitor call an address by a name, on this device only. */
export function NameAddress({ address, who }: { address: string; who: string }) {
  const [names, set] = useKept(addressNames)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const name = names[address]
  if (!open) {
    return (
      <Button
        quiet
        onClick={() => {
          setText(name ?? '')
          setOpen(true)
        }}
      >
        {name ? `Change the name of the ${who}` : `Name the ${who}`}
      </Button>
    )
  }
  return (
    <form
      className="tools-name"
      onSubmit={(event) => {
        event.preventDefault()
        const wanted = text.trim()
        set(({ [address]: _, ...others }) => (wanted ? { ...others, [address]: wanted } : others))
        setOpen(false)
      }}
    >
      <Field label={`Your name for the ${who}`} hint="Only you see it. Leave it empty to see the address again.">
        {(p) => <input {...p} value={text} maxLength={40} autoComplete="off" autoFocus onChange={(e) => setText(e.target.value)} />}
      </Field>
      <Button quiet type="submit">
        Keep the name
      </Button>
    </form>
  )
}
