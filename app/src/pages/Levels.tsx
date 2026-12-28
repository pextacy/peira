import { exampleOf, getExample, TRY_REWARD } from '../chain'
import { to } from '../router'
import { ButtonLink, Card, coins, Emblem, Facts, Page, Reward, ruleName, ruleText, StepList } from '../ui'
import { Attack } from './levels/Attack'
import { Hints } from './levels/Hints'
import { NormalUse } from './levels/NormalUse'
import { Source, sources } from './levels/source'
import { allBounties } from './shared/everything'
import { useKept } from './shared/kept'
import { useLoad } from './shared/load'
import { solved } from './shared/tryout'
import './levels/levels.css'

const levels = [
  // The harder it is, the fewer cracks show.
  { name: 'level1', difficulty: 'Easy', crack: 0.32 },
  { name: 'level2', difficulty: 'Medium', crack: 0.16 },
  { name: 'level3', difficulty: 'Hard', crack: 0 },
] as const

export default function Levels({ level }: { level?: number }) {
  return level ? <Level level={level} /> : <Overview />
}

function Overview() {
  const [done] = useKept(solved)
  const { value: all } = useLoad(allBounties)
  const broken = (name: string) => all?.filter(({ status, offer }) => status === 'Broken' && exampleOf(offer.target)?.name === name).length
  return (
    <Page
      title="Three contracts to break"
      lead="Each one has a bug, planted on purpose. Read the code, build an attack from the contract’s own functions, and get paid. You need no wallet."
    >
      <div className="grid levels-cards">
        {levels.map(({ name, difficulty, crack }, i) => {
          const { title, description, rule } = getExample(name)
          return (
            <Card key={name} title={title} aside={<span className="muted">{difficulty}</span>}>
              <div className="levels-stone">
                <Emblem to={done[name] ? 1 : crack} />
              </div>
              <p>{description}</p>
              <Facts
                items={[
                  ['Rule', ruleName(rule)],
                  ['Reward', <Reward amount={TRY_REWARD} token="XLM" />],
                  ['Length', `${sources[name].trim().split('\n').length} lines of Rust`],
                  ['Broken', all ? `${broken(name)} ${broken(name) === 1 ? 'time' : 'times'} so far` : '…'],
                ]}
              />
              {done[name] && (
                <p>
                  You broke it: <a href={to.trial(done[name])}>trial {done[name]}</a>
                </p>
              )}
              <ButtonLink quiet={i > 0} href={to.level(i + 1)}>
                Start level {i + 1}
              </ButtonLink>
            </Card>
          )
        })}
      </div>
      <div className="split">
        <Card title="How to go about it">
          <ol className="help-steps">
            <li>
              <strong>Read the code.</strong> Ask of every function: who may call it, and what does it forget to check?
            </li>
            <li>
              <strong>Build the attack.</strong> Press the functions you want to call, in order, and fill in who and how much.
            </li>
            <li>
              <strong>Rehearse it.</strong> You see the balances after every step. If the rule holds, change a step and try again.
            </li>
            <li>
              <strong>Strike.</strong> Once a rehearsal breaks the rule, the same steps bring you the reward.
            </li>
          </ol>
        </Card>
        <Card title="The three rules">
          <dl className="help-words one">
            <div>
              <dt>No profit</dt>
              <dd className="muted">The attacker must not end up with more coins than they came with.</dd>
            </div>
            <div>
              <dt>Solvent</dt>
              <dd className="muted">The contract must hold at least as many coins as it says it owes.</dd>
            </div>
            <div>
              <dt>Own check</dt>
              <dd className="muted">A small contract of the sponsor looks at the end and says whether it is broken.</dd>
            </div>
          </dl>
        </Card>
      </div>
    </Page>
  )
}

function Level({ level }: { level: number }) {
  const { name, difficulty } = levels[level - 1]!
  const example = getExample(name)
  const { title, description, rule, purse, setup } = example
  const ownCheck = typeof rule === 'object' && 'Check' in rule

  return (
    <Page title={`Level ${level}: ${title}`} lead={description}>
      <Card title="Break this rule" aside={<span className="muted">{difficulty}</span>}>
        <p>
          {ruleText(rule)}
          {ownCheck && ' It answers “broken” if the victim, leaving now, would go home with less than they came with.'}
        </p>
        <Facts
          items={[
            ['You', `The hunter. You start with ${coins(purse)} coins of play money, and so does the victim.`],
            ['Before you', <Setup steps={setup} />],
          ]}
        />
      </Card>

      <Card title="The contract">
        <p className="muted">
          Unchanged, except that the opening comment is left out: it gives the bug away.
        </p>
        <Source code={sources[name]} label={`Source code of ${title}`} file={`${name}.rs`} />
        {ownCheck && (
          <details>
            <summary>Read the sponsor’s check</summary>
            <Source code={sources.checker} label="Source code of the sponsor’s check" file="checker.rs" />
          </details>
        )}
      </Card>

      <div className="split">
        <Attack level={level} name={name} example={example} />
        <div className="stack">
          <Hints name={name} example={example} />
          <NormalUse name={name} steps={example.honest} />
        </div>
      </div>
    </Page>
  )
}

function Setup({ steps }: { steps: ReturnType<typeof getExample>['setup'] }) {
  return (
    <>
      The victim calls
      <StepList steps={steps} />
    </>
  )
}
