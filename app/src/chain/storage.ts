// sessionStorage for what belongs to this tab, localStorage for what belongs to this device, or plain
// memory where they are missing or blocked (Node, strict private windows).
import { ARENA } from "./config.ts";

export type Place = "tab" | "device";
const memory = new Map<string, string>();

// Bounty numbers start again with every new arena, so what is kept on a device names its arena.
const nameOf = (key: string, place: Place) => (place === "tab" ? `peira:${key}` : `peira:${ARENA.slice(0, 8)}:${key}`);
const storage = (place: Place) => (place === "tab" ? sessionStorage : localStorage);

export function save(key: string, value: unknown, place: Place = "tab"): void {
  const text = JSON.stringify(value);
  const name = nameOf(key, place);
  memory.set(name, text);
  try {
    storage(place).setItem(name, text);
  } catch {
    // Kept in memory: it lasts until the page is reloaded.
  }
}

/** Everything that this app keeps on the device for this arena: key and text. */
export function deviceItems(): [key: string, text: string][] {
  const start = nameOf("", "device");
  try {
    return Object.entries({ ...localStorage })
      .filter(([name]) => name.startsWith(start))
      .map(([name, text]): [string, string] => [name.slice(start.length), String(text)])
      .sort(([a], [b]) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/** Deletes one of them, or all. */
export function removeFromDevice(keys = deviceItems().map(([key]) => key)): void {
  for (const key of keys) {
    memory.delete(nameOf(key, "device"));
    try {
      localStorage.removeItem(nameOf(key, "device"));
    } catch {
      // Then it wasn't kept there either.
    }
  }
}

export function load<T>(key: string, place: Place = "tab"): T | null {
  const name = nameOf(key, place);
  let text = memory.get(name) ?? null;
  try {
    text = storage(place).getItem(name) ?? text;
  } catch {
    // Same as above.
  }
  try {
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null; // Somebody else wrote it.
  }
}
