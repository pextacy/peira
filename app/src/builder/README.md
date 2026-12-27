# Builder

`import { ArgsBuilder, StepBuilder, stepProblem } from '../builder'`

| Component | Props |
|---|---|
| `StepBuilder` | `funcs: FuncSpec[]`, `steps: Step[]`, `onChange(steps)`, `actor?: 'Hunter' \| 'Victim'` (default Hunter; Victim for the opening scene), `disabled?` (while sending), `onEditing?(boolean)`, `purse?`, `held?` (balances after the last rehearsal), `onRehearseTo?(count)`, `onRehearseWithout?(at)` |
| `ArgsBuilder` | `params: ParamSpec[]`, `onChange(args \| null, texts)` (null as long as something is missing or wrong; `texts` is what was typed), `start?: string[]` (such texts, read once). For the constructor and for the function of a Solvent rule |

- The page keeps `steps`. A step that is still being edited is not in it; `onEditing` says when that is so.
- `StepBuilder` brings no card, heading or "rehearse" button. The page adds them.
- When another contract is chosen, give both a new `key` (the wasm hash) and empty `steps`. Steps that no longer fit are marked; `stepProblem(step, funcs)` says why, or returns null.
- Functions starting with `__` are left out, so the full function list can be passed. A constructor's `params` go to `ArgsBuilder`; without a constructor, pass `[]`.
