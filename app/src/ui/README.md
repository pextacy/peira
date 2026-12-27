# Shared components

`import { Button, Page, TrialRecord } from '../ui'`. Links between pages: `import { to } from '../router'`, then `<a href={to.bounty(3)}>`.

| Component | Props |
|---|---|
| `Page` | `title`, `lead?`, children. Every page starts with it (the only `h1`) |
| `Card` | `title?` (an `h2`), `aside?` (top right), children |
| `Facts` | `items: [label, value][]` |
| `Button` | all button props, `quiet?` (secondary), `big?`, `busy?` (disables and shows a wheel). In a form, add `type="submit"` |
| `ButtonLink` | `href`, `quiet?`, `big?` |
| `Field` | `label`, `hint?`, `error?`, children as a function: `{(p) => <input {...p} value=… />}` |
| `Notice` | `kind?: 'info' \| 'done' \| 'error'`, `title?`, children |
| `Spinner` | `label?` |
| `Arrived` | `scroll?` (`'start'`, `'center'` …), children. Takes the focus when it appears; for results that replace a pressed button |
| `Prose` | `text`. Shows `` `names` `` in backticks as code |
| `Progress` | `items: { label, state: 'waiting' \| 'now' \| 'done' \| 'failed', tx?, note? }[]` |
| `TxLink` | `hash`, children? (default "Transaction") |
| `AddressLink` | `address` (G… or C…), children? (default the visitor's name for it, or the short address) |
| `Reward` | `amount` (7 decimals: `500000000n` is 50), `token`, `big?`, `paid?` (gold) |
| `Balance` | `who`, `amount: bigint`, `before?: bigint`. Play coins in a trial |
| `StatusTag` | `status: 'Open' \| 'Broken' \| 'Withdrawn'`, `leaving?` |
| `StepList` | `steps`, `notes?` (one per step) |
| `StepRow` | `step`, `number?`, children? (buttons on the right) |
| `TrialRecord` | `steps`, `moments`, `failedStep?` (from 0), `play?` (steps appear one by one), `brokenText?`. For trials and rehearsals. Give it a new `key` to play it again |
| `RecordViews` | like `TrialRecord`, with a choice of four forms, and `start?` and `linkTo?` for a link to one step |
| `BalanceChart` | `steps`, `moments`, `breakAt?`. Already inside `RecordViews` |
| `CopyButton` | `text` (or a function), children?, `label?` |
| `FileButton` | `accept`, `onFile`, `disabled?`, children. Reads a file |
| `Dialog` | `title`, `onClose`, children. Open for as long as it is drawn |
| `Crack` | children? (text). Already inside `TrialRecord`; rarely needed alone |

`saveFile(name, content, type)` hands a file to the visitor.

Text helpers: `span(seconds)` "2 hours 5 minutes" · `ago(unixSeconds)` · `coins(1000n)` "1,000" · `coinCount(1n)` "1 coin" · `units(500000000n)` "50" · `date(unixSeconds)` · `short(address)` · `argText(arg)` · `ruleText(rule)` (one plain sentence) · `ruleName(rule)` · `callText(step)` · `sentences(steps)`.

The `Progress` component shares its name with a type in `../chain`: rename one of them when you import both.

**Classes:** `stack` (column with gaps), `row` (wraps), `grid` (equal cards), `split` (content and a narrower column), `muted`, `small`, `mono`, `hidden` (screen readers only). Plain `input`, `select`, `textarea`, `code` and `pre` are styled already. If a page needs its own CSS, put it in `pages/<name>/` (what several pages use is in `pages/shared/`) with class names that start with the page's name, and use the variables from `styles.css`.

**Rules of the look**
- Gold means one thing: the rule broke, and the reward that followed. Never for buttons, links or decoration.
- One main `Button` on a screen; the rest are `quiet`.
- Pages get their props from the route: `Levels({ level?: number })`, `Bounty({ id: number })`, `Trial({ id: number })`; `Home`, `Board` and `Open` get none. They are mounted afresh when the address changes.
- Check at 360px wide and with the keyboard only. New motion goes inside `@media (prefers-reduced-motion: no-preference)`.
