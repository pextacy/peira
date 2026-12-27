// sessionStorage for what belongs to this tab, localStorage for what belongs to this device, or plain
// memory where they are missing or blocked (Node, strict private windows).
import { ARENA } from "./config.ts";

export type Place = "tab" | "device";
const memory = new Map<string, string>();

// Bounty numbers start again with every new arena, so what is kept names its arena. Only a tab's
// accounts and its unfinished bounty are of use with any arena.
const nameOf = (key: string, place: Place) =>
  place === "tab" && /^(throwaway|open):/.test(key) ? `peira:${key}` : `peira:${ARENA.slice(0, 8)}:${key}`;
const storage = (place: Place) => (place === "tab" ? sessionStorage : localStorage);

export function save(key: string, value: unknown, place: Place = "tab"): void {
  const text = JSON.stringify(value);
  const name = nameOf(key, place);
  try {
    storage(place).setItem(name, text);
    memory.delete(name); // or it would come back after another tab has deleted it
  } catch {
    memory.set(name, text); // it lasts until the page is reloaded
  }
}

/** Whether this browser really stores something here. If not, everything is lost when the page is reloaded. */
export function canKeep(place: Place): boolean {
  const name = nameOf("test", place);
  try {
    storage(place).setItem(name, "1");
    storage(place).removeItem(name);
    return true;
  } catch {
    return false;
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
