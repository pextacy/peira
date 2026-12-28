// A bounty for a README or an issue tracker. No React here.
import { tokenSymbol } from '../../chain/config.ts'
import type { Bounty } from '../../chain/types.ts'
import { coins, units } from '../../ui/format.ts'
import { argText, callText, ruleText } from '../../ui/words.ts'

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** A small picture: the bounty, its reward and its state at this moment. */
export function badge({ id, status, offer }: Bounty): string {
  const left = `Peira bounty ${id}`
  const right = `${units(offer.reward)} test ${tokenSymbol(offer.token)}, ${status.toLowerCase()}`
  const width = (text: string) => Math.ceil(text.length * 6.7) + 16
  const [a, b] = [width(left), width(right)]
  const [fill, ink] = status === 'Broken' ? ['#f6c443', '#101b45'] : ['#eef1fb', '#101b45']
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${a + b}" height="22" role="img" aria-label="${escape(`${left}: ${right}`)}">
  <rect width="${a + b}" height="22" rx="4" fill="${fill}"/>
  <path d="M4 0h${a - 4}v22H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="#101b45"/>
  <g font-family="Verdana,Geneva,sans-serif" font-size="11">
    <text x="8" y="15" fill="#eef1fb" textLength="${a - 16}">${escape(left)}</text>
    <text x="${a + 8}" y="15" fill="${ink}" textLength="${b - 16}">${escape(right)}</text>
  </g>
</svg>
`
}

export function bountyMarkdown({ id, status, attempts, offer }: Bounty, url: string): string {
  return [
    `## Peira bounty ${id}`,
    '',
    `- **Reward:** ${units(offer.reward)} ${tokenSymbol(offer.token)} (test money, on Stellar testnet)`,
    `- **Status:** ${status}, ${attempts === 1 ? '1 attempt' : `${attempts} attempts`} sealed`,
    `- **Rule:** ${ruleText(offer.rule)}`,
    `- **Hunter and victim start with:** ${coins(offer.purse)} coins of play money each`,
    ...(offer.ctor.length ? [`- **Constructor:** ${offer.ctor.map(argText).join(', ')}`] : []),
    `- **Before the attack the victim calls:** ${offer.setup.map((step) => `\`${callText(step)}\``).join(', ') || 'nothing'}`,
    `- **Contract code:** \`${offer.target}\``,
    '',
    `${url}`,
    '',
    ...(status === 'Open' ? ['Nobody has broken this rule here yet. That doesn’t mean the contract is safe.', ''] : []),
  ].join('\n')
}
