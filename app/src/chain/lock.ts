// A backup behind a password. The browser's own cryptography does the work; nothing leaves the page.
import { fromHex, toHex } from "./encode.ts";
import { PeiraError } from "./errors.ts";

/** Slow on purpose, so that guessing passwords is slow too. */
const ROUNDS = 600_000;

async function keyFrom(password: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: rounds }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function lockText(text: string, password: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new PeiraError("This browser can't use a password here. Open the app over https.");
  const [salt, iv] = [16, 12].map((size) => crypto.getRandomValues(new Uint8Array(size))) as [Uint8Array, Uint8Array];
  const key = await keyFrom(password, salt, ROUNDS);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(text));
  return JSON.stringify({ peira: "locked", rounds: ROUNDS, salt: toHex(salt), iv: toHex(iv), data: toHex(new Uint8Array(data)) }, null, 2);
}

/** Whether this file needs a password. */
export function isLocked(text: string): boolean {
  try {
    return JSON.parse(text)?.peira === "locked";
  } catch {
    return false;
  }
}

export async function unlockText(text: string, password: string): Promise<string> {
  const { rounds, salt, iv, data } = JSON.parse(text);
  // More rounds than we ever wrote would only keep the browser busy.
  if (rounds !== ROUNDS || ![salt, iv, data].every((part) => typeof part === "string")) throw new PeiraError("This locked file is damaged.");
  try {
    const key = await keyFrom(password, fromHex(salt), rounds);
    const open = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(iv) as BufferSource }, key, fromHex(data) as BufferSource);
    return new TextDecoder().decode(open);
  } catch {
    throw new PeiraError("The password is wrong, or the file is damaged.");
  }
}
