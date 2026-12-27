// The record of a trial as a file, for an issue tracker or an archive. No React here.
import { txUrl, tokenSymbol } from '../../chain/config.ts'
import { termsOf } from '../../chain/terms.ts'
import type { Bounty, Trial } from '../../chain/types.ts'
import { coins, units } from '../../ui/format.ts'
import { callText as call } from '../../ui/words.ts'

export interface Links {
  open: string | null
  seal: string | null
  strike: string | null
}

/** `rule` and `why` are the sentences of the page. */
export function reportOf(bounty: Bounty, trial: Trial, words: { rule: string; why: string }, txs: Links | undefined, url: string): string {
  const { id, offer } = bounty
  const breakAt = trial.moments.map((m) => m.broken).lastIndexOf(false) + 1
  const link = (name: string, tx: string | null | undefined) => (tx ? [`- ${name}: [${tx.slice(0, 8)}](${txUrl(tx)})`] : [])
  return [
    `# Peira trial ${id}`,
    '',
    `The rule broke at step ${breakAt} of ${trial.steps.length}. The hunter was paid ${units(offer.reward)} ${tokenSymbol(offer.token)} on Stellar testnet, in the same transaction.`,
    '',
    `**Rule:** ${words.rule}`,
    '',
    words.why,
    '',
    '## Before the attack',
    '',
    `Hunter and victim started with ${coins(offer.purse)} coins of play money each.`,
    ...(offer.setup.length ? ['', 'The victim called:', '', ...offer.setup.map((step, i) => `${i + 1}. \`${call(step)}\``)] : []),
    '',
    '## The attack',
    '',
    '| Step | Call | Hunter | Contract | Victim | Rule |',
    '|---|---|---|---|---|---|',
    ...trial.moments.map((m, i) =>
      `| ${i || 'Start'} | ${i ? `\`${call(trial.steps[i - 1]!)}\`` : ''} | ${coins(m.hunter)} | ${coins(m.target)} | ${coins(m.victim)} | ${m.broken ? '**broken**' : 'holds'} |`,
    ),
    '',
    '## To check it',
    '',
    `- Contract code: \`${offer.target}\``,
    `- Paid to: \`${trial.hunter}\``,
    `- Sponsor: \`${offer.sponsor}\``,
    ...link('Opened', txs?.open),
    ...link('Sealed', txs?.seal),
    ...link('Run and paid', txs?.strike),
    `- This trial: ${url}`,
    '',
    'The record says that this rule was broken by this attack. It says nothing about other bugs.',
    '',
  ].join('\n')
}

export function recordOf(bounty: Bounty, trial: Trial, txs: Links | undefined): string {
  const moments = trial.moments.map(({ victim, hunter, target, broken }) => ({
    victim: String(victim), hunter: String(hunter), target: String(target), broken,
  }))
  const { open = null, seal = null, strike = null } = txs ?? {}
  return JSON.stringify(
    { peira: 'trial', bounty: bounty.id, sponsor: bounty.offer.sponsor, terms: termsOf(bounty.offer), hunter: trial.hunter, steps: trial.steps, scene: trial.scene, moments, transactions: { open, seal, strike } },
    null,
    2,
  )
}
