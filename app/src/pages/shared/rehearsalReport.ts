// A rehearsal as a file, to pass on or to keep. No React here.
import type { Moment, Step } from '../../chain/types.ts'
import type { Inside } from '../../chain/story.ts'
import { coins } from '../../ui/format.ts'
import { callText } from '../../ui/words.ts'

/** A reason can quote text that the contract wrote. It must stay text. */
const plain = (text: string) => text.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>|#!~]/g, '\\$&')

export function rehearsalReport({ id, rule, steps, moments, failedStep, broken, inside }: {
  id: number; rule: string; steps: Step[]; moments: Moment[]; failedStep: number | null; broken: boolean; inside: Inside[]
}, at: Date): string {
  const end = failedStep !== null ? `Step ${failedStep + 1} failed.` : broken ? '**The rule broke.**' : 'The rule held.'
  const reason = failedStep !== null && inside[failedStep]?.reason
  return [
    `# Rehearsal against Peira bounty ${id}`,
    '',
    `${end}${reason ? ` ${plain(reason)}` : ''} Nothing was sent or paid. Run on ${at.toISOString()} on Stellar testnet.`,
    '',
    `**Rule:** ${rule}`,
    '',
    '| Step | Call | May take | Hunter | Contract | Victim | Rule |',
    '|---|---|---|---|---|---|---|',
    ...moments.map((m, i) => {
      const step = steps[i - 1]
      return `| ${i || 'Start'} | ${step ? `\`${callText(step)}\`` : ''} | ${step ? coins(step.spend) : ''} | ${coins(m.hunter)} | ${coins(m.target)} | ${coins(m.victim)} | ${m.broken ? '**broken**' : 'holds'} |`
    }),
    ...(failedStep !== null ? [`| ${failedStep + 1} | \`${callText(steps[failedStep]!)}\` | ${coins(steps[failedStep]!.spend)} | failed | | | |`] : []),
    '',
    'The steps, to load them into Peira again:',
    '',
    '```json',
    JSON.stringify(steps),
    '```',
    '',
  ].join('\n')
}
