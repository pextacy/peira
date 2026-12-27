// Where Peira lives on testnet, and small helpers for links and tokens.
import deployment from "../../../deployments/testnet.json" with { type: "json" };

export { deployment };
export const ARENA = deployment.arena;
export const PASSPHRASE = deployment.passphrase;
export const MAX_STEPS = 12;
/** Both reward tokens have 7 decimals. */
const UNIT = 10_000_000n;

export type TokenSymbol = "XLM" | "USDC";
export const TOKENS: Record<TokenSymbol, string> = deployment.tokens;
/** Circle's testnet issuer. scripts/prove.ts checks that it belongs to TOKENS.USDC. */
export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export function tokenSymbol(address: string): TokenSymbol | "unknown token" {
  if (address === TOKENS.XLM) return "XLM";
  return address === TOKENS.USDC ? "USDC" : "unknown token";
}

const EXPLORER = "https://stellar.expert/explorer/testnet";
export const txUrl = (tx: string) => `${EXPLORER}/tx/${tx}`;
export const addressUrl = (address: string) =>
  `${EXPLORER}/${address.startsWith("C") ? "contract" : "account"}/${address}`;

/** "50.5" -> 505000000n. null if it isn't a positive amount with at most 7 decimals. */
export function parseAmount(text: string): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) return null;
  const units = BigInt(match[1]!) * UNIT + BigInt((match[2] ?? "").padEnd(7, "0"));
  return units > 0n ? units : null;
}
