import { useId, type ReactNode } from 'react'

/** One radio button with a sentence below its name. */
export function Choice({
  group,
  checked,
  onChoose,
  title,
  children,
}: {
  group: string
  checked: boolean
  onChoose: () => void
  title: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="open-choice">
      <input type="radio" id={id} name={group} checked={checked} onChange={onChoose} aria-describedby={`${id}-text`} />
      <label htmlFor={id}>{title}</label>
      <p className="small muted" id={`${id}-text`}>
        {children}
      </p>
    </div>
  )
}
