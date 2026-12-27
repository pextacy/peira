/** Texts that a sponsor can pass on. `reward` is for example "50 XLM". */
export const invitation = (id: number, reward: string, rule: string, url: string) =>
  `Break this contract and get paid ${reward} (test money). ${rule} The network checks it and pays in the same transaction. Peira bounty ${id}, on Stellar testnet: ${url}`

export const markdown = (id: number, reward: string, url: string) => `[Peira bounty ${id}: ${reward} on Stellar testnet](${url})`
