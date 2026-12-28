import { useEffect, useMemo, useRef, useState } from 'react'
import { ArgsBuilder, StepBuilder, stepProblem, suggestScene } from '../builder'
import {
  type Account, freshBounty, getBounty, type Offer, open, parseAmount, PeiraError, termsOf, tokenSymbol, type TokenSymbol, writeTerms,
} from '../chain'
import { parse, queryOf, setQuery, to, useHash } from '../router'
import { Button, Card, Facts, Field, Notice, Page, Reward, ruleText, saveFile, Spinner, units } from '../ui'
import { CodeFile } from './open/CodeFile'
import { Fit } from './open/Fit'
import { type Code, codeChanges, emptyForm, type Form, formFromTerms, loadForm, missing, readCode, readPurse, same, saveForm, tryOpening, writeForm } from './open/form'
import { AlreadyPosted, CommandLine, LeftAfter } from './open/Before'
import { Opened } from './open/Opened'
import { Payer } from './open/Payer'
import { RuleFields } from './open/RuleFields'
import { keptRun, type NotOpened, type Run } from './open/run'
import { Start } from './open/Start'
import { forgetBounties } from './shared/everything'
import { Failed, failure, useAction } from './shared/failure'
import { kept, useKept } from './shared/kept'
import { useWallet, WalletPicker } from './shared/wallet'
import './open/open.css'

// Kept, so that a look at another page loses neither the form nor an opening that is on its way. The
// form also survives a reload.
const keptForm = kept('open:form', loadForm() ?? emptyForm)
const keptAccount = kept<Account | null>('open:account', null)

function startOver() {
  keptForm.set(emptyForm)
  keptRun.set({ at: 'form' })
}

const reason = (error: unknown): NotOpened => ({ ...failure(error), pending: error instanceof PeiraError && error.pending })

function failureTitle(at: 'form' | 'ready', { pending }: NotOpened): string {
  if (pending) return 'The network didn’t confirm it. Look it up before you try again'
  return at === 'form' ? 'The opening doesn’t work yet' : 'The bounty wasn’t opened'
}

function ruleSentence({ rule, owes, owesArgs }: Form): string {
  if (rule === 'NoProfit') return ruleText('NoProfit')
  if (rule === 'Check') return ruleText({ Check: '' })
  return owes && owesArgs ? ruleText({ Solvent: [owes, owesArgs] }) : 'Not finished'
}

export default function Open() {
  const [form, setForm] = useKept(keptForm)
  const [chosen, setAccount] = useKept(keptAccount)
  const { wallet } = useWallet()
  // It may have been disconnected or replaced on another page.
  const account = chosen?.kind === 'wallet' ? wallet : chosen
  const [last, setRun] = useKept(keptRun)
  // A try counts only for the account that it was made for.
  const run = useMemo<Run>(
    () => (last.at === 'ready' && last.offer.sponsor !== account?.address ? { at: 'form', failure: last.failure } : last),
    [last, account?.address],
  )
  const [editing, setEditing] = useState(false)
  const [changes, setChanges] = useState<string[] | null>(null)
  const [leaving, setLeaving] = useState(false)
  const summary = useRef<HTMLDivElement>(null)

  useEffect(() => saveForm(form), [form])

  // The address can name a bounty to start from.
  const filling = useAction()
  const like = Number(queryOf(useHash()).get('like')) || null
  useEffect(() => {
    if (!like || run.at === 'opening') return
    // Otherwise the page would go on saying that the earlier bounty is open.
    if (run.at === 'open') setRun({ at: 'form' })
    let current = true
    void filling.run('like', async () => {
      try {
        const { offer } = await getBounty(like)
        const next = await formFromTerms(termsOf(offer))
        if (current) fillIn(next)
      } catch (error) {
        if (current) throw error
      }
    })
    return () => {
      current = false
    }
  }, [like])

  // The pressed button was replaced or switched off, so a keyboard continues at the result.
  const result = run.at === 'ready' || (run.at === 'form' && run.failure) ? run : null
  useEffect(() => {
    if (result) summary.current?.focus({ preventScroll: true })
  }, [result])

  // Any change makes an earlier try worthless.
  function change(part: Partial<Form>) {
    setForm((old) => ({ ...old, ...part }))
    setRun({ at: 'form' })
  }

  /** What was still loading when the reward was sent off must not replace the form of that opening. */
  const tooLate = () => keptRun.get().at === 'opening'

  /** The whole form at once. */
  function fillIn(next: Form) {
    if (tooLate()) return
    setForm(next)
    setChanges(null)
    setRun({ at: 'form' })
    // So that a reload doesn't undo later changes. The visitor may be on another page by now.
    if (parse(window.location.hash).page === 'open') setQuery(new URLSearchParams())
  }

  const useCode = (code: Code) => {
    if (tooLate()) return
    setChanges(form.contract && codeChanges(form.contract, code))
    change({
      contract: code,
      ctor: null,
      ctorTexts: null,
      owes: '',
      owesArgs: null,
      owesTexts: null,
      // After a small repair the scene usually still fits.
      setup: form.setup.every((step) => !stepProblem(step, code.spec.functions)) ? form.setup : [],
    })
  }

  async function tryIt(payer: Account) {
    // Another form may be filled in meanwhile. Then this try says nothing about what is on the screen.
    const report: typeof setRun = (next) => keptForm.get() === form && setRun(next)
    setRun({ at: 'trying', doing: 'Starting' })
    try {
      const { offer, fee } = await tryOpening(payer, form, (doing) => report({ at: 'trying', doing }))
      report({ at: 'ready', offer, fee })
    } catch (error) {
      report({ at: 'form', failure: reason(error) })
    }
  }

  async function openIt(payer: Account, offer: Offer, fee: bigint) {
    setRun({ at: 'opening', offer, fee })
    // The browser asks before the tab is closed, also while the visitor looks at another page.
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    try {
      const { value: id, tx } = await open(payer, offer)
      forgetBounties()
      setRun({ at: 'open', done: { id, tx, reward: offer.reward, token: tokenSymbol(offer.token), payer: payer.kind, rule: ruleText(offer.rule) } })
      setForm(emptyForm)
      setChanges(null)
      saveForm(emptyForm) // this page may be gone by now
    } catch (error) {
      const failed = reason(error)
      // With a transaction on its way, a second press could lock a second reward.
      setRun(failed.pending ? { at: 'form', failure: failed } : { at: 'ready', offer, fee, failure: failed })
    } finally {
      window.removeEventListener('beforeunload', ask)
    }
  }

  if (run.at === 'open') return <Opened {...run.done} onAgain={startOver} />

  const { contract } = form
  const busy = run.at === 'trying' || run.at === 'opening'
  const todo = missing(form, account)
  if (editing) todo.push('Save or cancel the step that is open in the scene.')
  const reward = parseAmount(form.reward)
  const purse = readPurse(form.purse)
  const suggested = contract && purse && form.setup.length === 0 && !editing ? suggestScene(contract.spec.functions, purse) : null

  // Only with the code on testnet can a file name it, so this works after a try.
  const terms = run.at === 'ready' ? writeTerms(termsOf(run.offer)) : null

  return (
    <Page
      title="Open a bounty"
      lead="Upload a contract, say what must never happen to it, and lock a reward. Whoever makes it happen is paid by the network, without anyone deciding."
    >
      <Notice title="Before you post a contract">
        <ul className="open-warnings">
          <li>
            <strong>Never post a contract that already holds real money.</strong> The code and every attack on it are
            public.
          </li>
          <li>
            A bounty can’t be changed. You can take the reward back a day after announcing it. Without notice it comes back
            only if you break the rule yourself, and hunters are told so.
          </li>
          <li>Only your rule counts. A bug that doesn’t break it is not paid, and an unbroken bounty doesn’t prove that the contract is safe.</li>
          <li>
            The contract has to work alone, with one coin. Its constructor can take only the addresses of the trial, amounts
            (<code>i128</code>) and numbers (<code>u32</code>). Attacks that need time to pass can’t be shown here.
          </li>
        </ul>
      </Notice>

      <div className="split">
        <fieldset className="open-form stack" disabled={busy}>
          <legend className="hidden">The bounty</legend>

          <Card title="1. The contract">
            <CodeFile
              label="Contract code"
              hint={
                <>
                  The .wasm file that <code>stellar contract build</code> writes, usually to{' '}
                  <code>target/wasm32v1-none/release</code>. It is read in your browser and sent only when you try the opening.
                </>
              }
              code={contract}
              read={readCode}
              onChange={useCode}
            />
            <Start open={!contract} onForm={fillIn} onCode={useCode} />
            {like && filling.busy && <Spinner label={`Filling in the terms of bounty ${like}`} />}
            <Failed title="The terms couldn’t be filled in" failure={filling.failed} />
            {changes && (
              <Notice title={changes.length ? 'Compared with the file before' : 'The same code as before'}>
                {changes.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </Notice>
            )}
            {contract && (
              <div className="stack">
                <Fit code={contract} />
                <AlreadyPosted code={contract} />
                <h3>Constructor</h3>
                <p className="small muted">
                  Every attack gets a new copy of the contract, created with these values. The coin is play money, made for
                  that one trial.
                </p>
                <ArgsBuilder
                  key={contract.nr}
                  params={contract.spec.constructor?.params ?? []}
                  start={form.ctorTexts ?? undefined}
                  onChange={(ctor, ctorTexts) => same(ctorTexts, form.ctorTexts) || change({ ctor, ctorTexts })}
                />
              </div>
            )}
          </Card>

          {contract && (
            <>
              <Card title="2. The opening scene">
                <p className="muted">
                  What has happened before the attacker arrives? Usually a victim has put coins into the contract. Without that
                  there is nothing to take.
                </p>
                <Field
                  label="Starting coins"
                  hint="The victim and the attacker each get this much play money."
                  error={readPurse(form.purse) ? undefined : 'Enter a whole number above 0, for example 1000.'}
                >
                  {(p) => (
                    <input {...p} value={form.purse} inputMode="numeric" autoComplete="off" onChange={(e) => change({ purse: e.target.value })} />
                  )}
                </Field>
                <h3>What the victim does</h3>
                {suggested && (
                  <div className="row">
                    <Button quiet onClick={() => change({ setup: suggested })}>
                      Let the victim {suggested[0]!.func} all their coins
                    </Button>
                    <span className="small muted">A usual scene. You can change it.</span>
                  </div>
                )}
                <StepBuilder
                  key={contract.nr}
                  funcs={contract.spec.functions}
                  steps={form.setup}
                  onChange={(setup) => change({ setup })}
                  onEditing={(now) => {
                    setEditing(now)
                    if (now) setRun({ at: 'form' })
                  }}
                  actor="Victim"
                  purse={purse ?? undefined}
                  disabled={busy}
                />
              </Card>

              <Card title="3. The rule">
                <p className="muted">It has to hold after the opening scene. An attack wins if it is broken at the end.</p>
                <RuleFields form={form} contract={contract} change={change} />
              </Card>

              <Card title="4. The reward">
                <div className="open-reward">
                  <Field label="Reward" error={reward ? undefined : 'Enter an amount above 0, for example 50 or 2.5.'}>
                    {(p) => (
                      <input {...p} value={form.reward} inputMode="decimal" autoComplete="off" onChange={(e) => change({ reward: e.target.value })} />
                    )}
                  </Field>
                  <Field label="Token">
                    {(p) => (
                      <select {...p} value={form.token} onChange={(e) => change({ token: e.target.value as TokenSymbol })}>
                        <option>XLM</option>
                        <option>USDC</option>
                      </select>
                    )}
                  </Field>
                </div>
                <p className="small muted">The reward stays locked until somebody wins it or you take it back.</p>
                <Payer
                  account={account}
                  token={form.token}
                  onChange={(next) => {
                    setAccount(next)
                    setRun({ at: 'form' })
                  }}
                />
              </Card>
            </>
          )}
        </fieldset>

        {!contract && (
          <Card title="What comes next">
            <ol className="help-steps" start={2}>
              <li>
                <strong>The opening scene.</strong> What a victim has done before the attacker arrives, for example a deposit.
              </li>
              <li>
                <strong>The rule.</strong> No profit for the attacker, enough coins for what the contract owes, or a check that you wrote.
              </li>
              <li>
                <strong>The reward.</strong> Any amount of XLM or USDC, from a throwaway account or your wallet.
              </li>
              <li>
                <strong>Try it, then open it.</strong> The opening is simulated first. Nothing is locked before you confirm it.
              </li>
            </ol>
            <p className="small muted">
              To see one that is finished, look at <a href={to.bounty(freshBounty('vault'))}>bounty {freshBounty('vault')}</a>.
            </p>
          </Card>
        )}
        {contract && (
          <div className="open-summary target" ref={summary} tabIndex={-1}>
            <Card title="5. Try it, then open it">
              <Facts
                items={[
                  ['Contract', contract.name],
                  ['Scene', form.setup.length ? form.setup.map((step) => step.func).join(', ') : 'Nothing happens'],
                  ['Rule', ruleSentence(form)],
                  ['Reward', reward ? <Reward amount={reward} token={form.token} /> : 'Not set'],
                ]}
              />

              {todo.length > 0 ? (
                <div className="stack small">
                  <p>Still to do:</p>
                  <ul className="open-warnings">
                    {todo.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                (run.at === 'form' || run.at === 'trying') && (
                  <p className="small muted">
                    Trying locks nothing and needs no signature. It puts your code on the network, where everyone can read it, and
                    simulates the opening. A throwaway account pays for that with its own XLM.
                  </p>
                )
              )}

              {(run.at === 'form' || run.at === 'trying') && (
                <Button busy={run.at === 'trying'} disabled={todo.length > 0} onClick={() => account && tryIt(account)}>
                  Try the opening
                </Button>
              )}
              {run.at === 'trying' && <Spinner label={run.doing} />}
              {terms && (
                <Button quiet onClick={() => saveFile('peira-terms.json', terms, 'application/json')}>
                  Save the terms to a file
                </Button>
              )}
              {run.at === 'form' && (
                <div className="row">
                  <Button quiet onClick={() => saveFile('peira-unfinished.json', writeForm(form), 'application/json')}>
                    Save it unfinished
                  </Button>
                  <Button quiet onClick={() => setLeaving(true)}>
                    Start over
                  </Button>
                </div>
              )}
              {run.at === 'form' && leaving && (
                <Notice title="Empty the whole form?">
                  <div className="row">
                    <Button
                      quiet
                      onClick={() => {
                        setLeaving(false)
                        setChanges(null)
                        startOver()
                      }}
                    >
                      Empty it
                    </Button>
                    <Button quiet onClick={() => setLeaving(false)}>
                      Keep it
                    </Button>
                  </div>
                </Notice>
              )}

              {(run.at === 'ready' || run.at === 'opening') && (
                <>
                  {run.offer.setup.length > 0 ? (
                    <Notice kind="done" title="The opening works">
                      <p>The scene ran on a fresh copy, and the rule holds after it. Nothing is locked yet.</p>
                    </Notice>
                  ) : (
                    <Notice kind="done" title="It can be opened, but the scene is empty">
                      <p>
                        The contract could be created, and the rule holds. But nothing happens before the attack, so there may be
                        nothing to win. Usually a victim puts coins into the contract first. Nothing is locked yet.
                      </p>
                    </Notice>
                  )}
                  <p className="small muted">The network fee is about {units(run.fee)} XLM, on top of the reward.</p>
                  <LeftAfter offer={run.offer} fee={run.fee} />
                  <CommandLine offer={run.offer} />
                  <Button busy={run.at === 'opening'} onClick={() => account && openIt(account, run.offer, run.fee)}>
                    Open and lock {units(run.offer.reward)} {tokenSymbol(run.offer.token)}
                  </Button>
                </>
              )}
              {run.at === 'opening' && (
                <>
                  <Spinner label="Opening the bounty" />
                  <p className="small muted">
                    Usually a few seconds, up to a minute if many people open one now.
                    {account?.kind === 'wallet' && ' Your wallet asks again if somebody else’s bounty came first. Only one reward is locked.'}
                  </p>
                </>
              )}

              {(run.at === 'form' || run.at === 'ready') && run.failure && (
                <Failed title={failureTitle(run.at, run.failure)} failure={run.failure} />
              )}
            </Card>
          </div>
        )}
      </div>
      <WalletPicker />
    </Page>
  )
}
