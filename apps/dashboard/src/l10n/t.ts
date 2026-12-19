import en from "./en.json";

export type StringKey = keyof typeof en;

/** English copy. `{name}` placeholders are replaced from `vars`. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let text: string = en[key];
  if (!vars) return text;
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}
