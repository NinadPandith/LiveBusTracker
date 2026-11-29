import en from '../i18n/en.json';

/**
 * All user-facing strings live in i18n/en.json (Content Guidelines:
 * "no text hard-coded in components"). Placeholders use {name}; never build a
 * sentence by joining pieces, because word order changes between languages.
 */
export type MessageKey = keyof typeof en;
export type Vars = Record<string, string | number>;

const catalogs: Record<string, Record<string, string>> = { en };
let current: Record<string, string> = en;

export function setLocale(locale: string): void {
  current = catalogs[locale] ?? en;
}

export function t(key: MessageKey, vars?: Vars): string {
  const template = current[key] ?? (en as Record<string, string>)[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}
