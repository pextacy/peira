// Who signs: a throwaway account kept in this browser tab, or the visitor's own wallet.
import { Asset, Keypair, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { accountExists, balanceOf, sendClassic, sleep } from "./client.ts";
import { PASSPHRASE, TOKENS, USDC_ISSUER } from "./config.ts";
import { PeiraError } from "./errors.ts";
import { load, save } from "./storage.ts";
import type { Account } from "./types.ts";

/** Show this wherever a throwaway account is used. */
export const THROWAWAY_WARNING =
  "The secret key of a throwaway account is kept unprotected in this browser tab, and is gone when you close the tab. Such an account is for test money only. Never send real money to it.";

export type Role = "sponsor" | "hunter";

/** The throwaway account for this role in this tab. Made on first use; fund it before using it. */
export function throwaway(role: Role): Account {
  const key = `throwaway:${role}`;
  const secret = load<string>(key);
  const keypair = secret ? Keypair.fromSecret(secret) : Keypair.random();
  if (!secret) save(key, keypair.secret());
  return {
    kind: "throwaway",
    address: keypair.publicKey(),
    async sign(xdr) {
      const tx = TransactionBuilder.fromXDR(xdr, PASSPHRASE);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
}

const funding = new Map<string, Promise<void>>();

/** Gives a new account 10,000 test XLM from friendbot. Does nothing if the account already exists. */
export function fund(address: string): Promise<void> {
  // One page may call this at load and again on a press: both wait for the same request.
  const running = funding.get(address) ?? askFriendbot(address).finally(() => funding.delete(address));
  funding.set(address, running);
  return running;
}

async function askFriendbot(address: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (await accountExists(address)) return;
    const response = await fetch(`https://friendbot.stellar.org/?addr=${address}`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    // The server we read from can be a moment behind friendbot.
    for (let i = 0; response?.ok && i < 15; i++) {
      if (await accountExists(address)) return;
      await new Promise((done) => setTimeout(done, 700));
    }
    await new Promise((done) => setTimeout(done, 1500 * (attempt + 1)));
  }
  throw new PeiraError("Friendbot, the service that hands out test money, didn't answer. Try again in a minute.");
}

export interface Wallet {
  name: string;
  /** Where to get it. */
  url: string;
  /** Installed, or needs no installation. */
  available: boolean;
  /** Asks the wallet for its address. */
  connect(): Promise<Account>;
}

/** Wallets that ask in a window of their own, and may wait forever if it was blocked or closed. */
const WINDOWED = ["albedo", "xbull"];
/** A little less than the five minutes for which a transaction is valid. */
const PATIENCE = 290_000;

/**
 * Waits for a wallet's answer, but not forever. `windowed`: also notices that its window is blocked
 * or closed. `so` is what that means for the visitor.
 */
export async function answer<T>(ask: () => Promise<T>, windowed: boolean, so = ""): Promise<T> {
  let limit: ReturnType<typeof setTimeout> | undefined;
  let look: ReturnType<typeof setInterval> | undefined;
  let restore = () => {};
  const noWindow = () => new PeiraError(`The wallet's window didn't open or was closed${so}. Allow pop-ups for this site, then try again.`);
  const given = new Promise<never>((_, reject) => {
    limit = setTimeout(() => reject(new PeiraError(`The wallet didn't answer within five minutes${so}. Try again.`)), PATIENCE);
    if (!windowed) return;
    const open = window.open;
    const watched: typeof open = (...args) => {
      const opened = open.apply(window, args);
      if (!opened) reject(noWindow());
      clearInterval(look);
      // The answer arrives just before the wallet closes its window, so it gets a moment more.
      look = setInterval(() => opened?.closed && setTimeout(() => reject(noWindow()), 1000), 500);
      return opened;
    };
    window.open = watched;
    restore = () => {
      if (window.open === watched) window.open = open;
    };
  });
  try {
    return await Promise.race([ask(), given]);
  } catch (error) {
    // What xBull says when its window was closed. It is often faster than we are.
    if (windowed && (error as { message?: unknown } | null)?.message === "no elements in sequence") throw noWindow();
    throw error;
  } finally {
    clearTimeout(limit);
    clearInterval(look);
    restore();
  }
}

/** The wallets of Stellar Wallets Kit, usable ones first. Loaded only when needed, because the code is large. */
export async function listWallets(): Promise<Wallet[]> {
  const { walletModules } = await import("./wallets.ts");
  const wallets = await Promise.all(
    walletModules().map(async (module): Promise<Wallet> => ({
      name: module.productName,
      url: module.productUrl,
      // A missing extension may never answer.
      available: await Promise.race([module.isAvailable(), sleep(1000).then(() => false)]).catch(() => false),
      async connect() {
        const windowed = WINDOWED.includes(module.productId);
        const { address } = await answer(() => module.getAddress(), windowed);
        return {
          kind: "wallet",
          address,
          sign: async (xdr) =>
            (await answer(() => module.signTransaction(xdr, { networkPassphrase: PASSPHRASE, address }), windowed, ", so nothing was sent")).signedTxXdr,
        };
      },
    })),
  );
  return wallets.sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
}

/** Whether this account could be paid in this token: it exists and, for USDC, has a trustline. */
export const canReceive = async (address: string, token: string) => (await balanceOf(address, token)) !== null;

/** An account's address, and not a contract's or a secret key. */
export const isAccount = (text: string) => StrKey.isValidEd25519PublicKey(text);

/** Sends test XLM. An account that isn't on testnet yet is made by the payment. Returns the transaction. */
export async function sendXlm(from: Account, to: string, amount: bigint): Promise<string> {
  if (!isAccount(to)) throw new PeiraError("Enter the address of an account. It starts with G and has 56 characters.");
  if (to === from.address) throw new PeiraError("This is the same account.");
  const holds = await balanceOf(from.address, TOKENS.XLM);
  // The network wants an account to keep a little, and the fee comes on top.
  if (holds === null || holds < amount + 20_000_000n) throw new PeiraError("The account doesn't hold that much. It has to keep 2 XLM.");
  const plain = `${amount / 10_000_000n}.${String(amount % 10_000_000n).padStart(7, "0")}`;
  const exists = await accountExists(to);
  if (!exists && amount < 10_000_000n) throw new PeiraError("This account isn't on testnet yet. Its first payment has to be at least 1 XLM.");
  const { tx } = await sendClassic(
    from,
    exists ? Operation.payment({ destination: to, asset: Asset.native(), amount: plain }) : Operation.createAccount({ destination: to, startingBalance: plain }),
  );
  return tx;
}

/** Lets an account hold testnet USDC. */
export async function trustUsdc(account: Account): Promise<string> {
  if (await canReceive(account.address, TOKENS.USDC)) return "";
  const { tx } = await sendClassic(account, Operation.changeTrust({ asset: new Asset("USDC", USDC_ISSUER) }));
  return tx;
}
