import { isValidElement, type ReactNode, useEffect, useRef, useState } from 'react'
import { MAX_STEPS } from '../chain/config'
import { fullUrl, queryOf, to, useHash } from '../router'
import { ButtonLink, Card, CopyButton, Field, Page } from '../ui'

const parts: [title: string, text: ReactNode][] = [
  ['Open', 'A sponsor posts a contract, a rule that must never break, and a reward. They also describe the opening scene: who deposits what before the attack. The arena plays the scene once. If it fails, or the rule is broken already, the bounty is refused.'],
  ['Rehearse', 'A hunter builds an attack from the contract’s own functions and tries it for free. Nothing is recorded, and nobody is paid.'],
  ['Seal', 'The hunter records a fingerprint of the attack. It proves later that the attack was fixed at this moment, and it doesn’t show the attack.'],
  ['Strike', 'The hunter reveals the attack. In one transaction the arena makes a fresh copy of the contract, plays the scene, runs the attack and checks the rule. If the rule is broken, the reward is paid. If not, everything is undone.'],
  ['Leave', 'A sponsor can take the reward back a day after announcing it. Attacks count until then.'],
]

const words: [word: string, meaning: ReactNode][] = [
  ['Arena', 'The contract that holds the rewards, runs the attacks and pays. Nobody can change it.'],
  ['Attack', `A list of up to ${MAX_STEPS} steps that the hunter carries out.`],
  ['Attempt', 'An attack that somebody sealed, whether or not it worked. One person can make several.'],
  ['Bounty', 'A contract, a rule and a locked reward.'],
  ['Coin', 'Play money, made for one trial. It has nothing to do with the reward.'],
  ['Constructor', 'What a contract runs once, when it is created. Its values belong to the terms of a bounty.'],
  ['Fingerprint', 'A short number computed from a text. The same text always gives the same one, and nobody can work back from it to the text. Also called a hash.'],
  ['Fresh copy', 'A new contract with the same code, made for one trial and never used before.'],
  ['Hunter', 'Whoever looks for a way to break the rule.'],
  ['Ledger', 'One round of Stellar, about five seconds. A seal counts from the next one on.'],
  ['Rehearsal', 'A trial that only a server computes. It records nothing and pays nothing.'],
  ['Rule', 'What must never happen. It is checked by the network at the end of an attack, and nothing else counts.'],
  ['Sponsor', 'Whoever opened the bounty and locked the reward.'],
  ['Testnet', 'Stellar’s network for trying things. Its money has no value.'],
  ['Throwaway account', 'A testnet account that this page makes for you, so that you need no wallet.'],
  ['Trial', 'One run of an attack on a fresh copy, with the balances after every step.'],
  ['Trustline', 'The permission to hold a token such as USDC. On Stellar an account has to give it first.'],
  ['Wasm', 'The compiled code of a contract, the file that is put on the network.'],
]

const questions: [question: string, answer: ReactNode][] = [
  ['Who decides whether an attack counts?', 'Nobody. The arena checks the rule on the network, and that is all there is.'],
  ['Can I post a contract that is in use?', <><strong>No.</strong> Every attack is public the moment it is sent, so it could be used against the real one. Peira is for contracts before launch.</>],
  ['Is a contract safe if nobody breaks it?', 'That isn’t proven. It only means that nobody has broken this rule here.'],
  ['Can somebody copy my attack?', 'Not while it is sealed. A strike shows it, and once the strike has worked, a copy is too late for that bounty. A strike that fails shows the attack as well, and then somebody else can seal and send it.'],
  ['Can the sponsor cheat?', 'They can’t change the terms or refuse to pay. But a contract can be built so that a strike fails after a good rehearsal, and a sponsor can break their own bounty with a flaw only they know. So read the code first.'],
  ['Why does my step fail?', 'The rehearsal says why under the result: usually the contract refused the call, or it took a different number of coins than the step allows. Under “More” you can also rehearse up to a step, or without it.'],
  ['Which contracts fit?', <>One contract that works alone, with one coin. Its constructor can take only the addresses of the trial, amounts (<code>i128</code>) and numbers (<code>u32</code>). If yours needs a text or a list there, post a thin version with those values fixed in the code. Attacks that need days to pass can’t be shown.</>],
  ['What does it cost?', 'Peira takes no fee. The network takes a small one in test XLM.'],
  ['What is kept in my browser?', <>Your throwaway accounts and sealed attacks stay in the tab, and are gone when you close it. You can save them to a file under <a href={to.yours}>Yours</a>, also with a password. Notes, names for addresses, saved attacks, watched and hidden bounties, and settings stay on this device. You can take them to another one, or delete them, on the same page.</>],
  ['How do I check that my repair works?', 'The page of a trial can save the attack as a Rust test for your own repository. It fails while the attack works. Then open a new bounty with the repaired contract, because one attack that fails says nothing about others.'],
  ['Does Peira tell me when a bounty changes?', 'Watch it. While the app is open, every page says so within about a minute. Peira has no server, so it can’t send you anything when it is closed.'],
]

/** The words inside an answer, for the search. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : ''
}

/** A keyboard types ' where the texts have ’. */
const plain = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'")

const nameOf = (question: string) => question.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')

export default function Help() {
  const [text, setText] = useState('')
  const linked = queryOf(useHash()).get('question')
  const found = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (linked) setText('') // a search could leave the linked answer out
    // After the frame of the app has gone to the top of the new page.
    const timer = setTimeout(() => found.current?.scrollIntoView({ block: 'center' }))
    return () => clearTimeout(timer)
  }, [linked])

  const wanted = plain(text.trim())
  const fits = ([title, body]: [string, ReactNode]) => plain(`${title} ${textOf(body)}`).includes(wanted)
  const [asked, meant] = [questions.filter(fits), words.filter(fits)]
  return (
    <Page title="How it works" lead="An attack proves itself: the network runs it, checks the rule and pays, in one transaction.">
      <search className="stack">
        <Field label="Search the questions and words">
          {(p) => <input {...p} type="search" value={text} autoComplete="off" onChange={(e) => setText(e.target.value)} />}
        </Field>
        <p className="small muted" role="status">
          {wanted && `${asked.length === 1 ? '1 question' : `${asked.length} questions`} and ${meant.length === 1 ? '1 word' : `${meant.length} words`}`}
        </p>
      </search>
      {!wanted && (
        <Card title="From the bounty to the payout">
          <ol className="help-steps">
            {parts.map(([title, text]) => (
              <li key={title}>
                <strong>{title}.</strong> {text}
              </li>
            ))}
          </ol>
        </Card>
      )}
      {asked.length > 0 && (
        <Card title="Questions">
          {asked.map(([question, answer]) => {
            const name = nameOf(question)
            return (
              <details key={`${question} ${linked === name}`} ref={linked === name ? found : undefined} open={linked === name || undefined}>
                <summary>{question}</summary>
                <div className="stack">
                  <p>{answer}</p>
                  <div>
                    <CopyButton text={() => fullUrl(`${to.help}?question=${name}`)} label={`Copy a link to: ${question}`}>
                      Copy a link to this answer
                    </CopyButton>
                  </div>
                </div>
              </details>
            )
          })}
        </Card>
      )}
      {meant.length > 0 && (
        <Card title="Words">
          <dl className="help-words">
            {meant.map(([word, meaning]) => (
              <div key={word}>
                <dt>{word}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      <div className="row">
        <ButtonLink href={to.home}>Break a vault</ButtonLink>
        <ButtonLink quiet href={to.levels}>
          Find a bug yourself
        </ButtonLink>
      </div>
    </Page>
  )
}
