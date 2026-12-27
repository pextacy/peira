import { getExample } from '../chain'
import { to } from '../router'
import { ButtonLink, Card, coins, Facts, Page, ruleText, StepList } from '../ui'
import { Attack } from './levels/Attack'
import { Hints } from './levels/Hints'
import { NormalUse } from './levels/NormalUse'
import { Source, sources } from './levels/source'
import { useKept } from './shared/kept'
import { solved } from './shared/tryout'
import './levels/levels.css'

const levels = [
  { name: 'level1', difficulty: 'Easy' },
  { name: 'level2', difficulty: 'Medium' },
  { name: 'level3', difficulty: 'Hard' },
] as const

export default function Levels({ level }: { level?: number }) {
  return level ? <Level level={level} /> : <Overview />
}

function Overview() {
  const [done] = useKept(solved)
  return (
    <Page
      title="Three contracts to break"
      lead="Each one has a bug, planted on purpose. Read the code, build an attack from the contract’s own functions, and get paid in test money. You need no wallet."
    >
      <div className="grid">
        {levels.map(({ name, difficulty }, i) => {
          const { title, description } = getExample(name)
          return (
            <Card key={name} title={title} aside={<span className="muted">{difficulty}</span>}>
              <p>{description}</p>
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
          The file’s opening comment gives the bug away, so it is left out here. Nothing else is changed.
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
