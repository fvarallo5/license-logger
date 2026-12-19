import { useCallback } from "react";
import en from "./en.json";

export type StringKey = keyof typeof en;

type Vars = Record<string, string | number>;

const messages: Record<string, string> = en;

/**
 * English copy. `{name}` placeholders are replaced from `vars`.
 * A missing key throws so a typo fails tests instead of reaching the screen.
 */
export function t(key: StringKey, vars?: Vars): string {
  const value = messages[key];
  if (value == null) throw new Error(`Missing string: ${key}`);
  if (!vars) return value;
  let text = value;
  for (const [name, replacement] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, String(replacement));
  }
  return text;
}

/** Same translator as `t`, for components. English only until `es.json` exists. */
export function useT(): typeof t {
  return useCallback(t, []);
}
