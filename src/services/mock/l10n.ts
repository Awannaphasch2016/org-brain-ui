/**
 * MOCK ONLY — bilingual scenario text.
 *
 * Simulated factory output (AI messages, questions, documents, generated
 * website text) is stored in both Thai and English and resolved to the
 * selected UI language when a mock service returns data. A real backend
 * would generate content in the project's working language instead.
 *
 * `L()` returns an object at runtime but is typed as `string`, so bilingual
 * values can sit in domain-typed records. Never use string operations on a
 * value that may be bilingual — use `mapL`, `tx` or `LL` instead.
 */
export type Lang = "th" | "en";

export interface LText {
  $l: 1;
  th: string;
  en: string;
}

export function L(th: string, en: string): string {
  return { $l: 1, th, en } as unknown as string;
}

/** Builds a bilingual value by rendering a template once per language. */
export function LL(render: (lang: Lang) => string): string {
  return L(render("th"), render("en"));
}

export function isL(v: unknown): v is LText {
  return typeof v === "object" && v !== null && (v as LText).$l === 1;
}

/** Text in one language (plain strings are returned unchanged). */
export function tx(v: unknown, lang: Lang): string {
  if (isL(v)) return v[lang] || v.en;
  return v == null ? "" : String(v);
}

/** Applies a transformation to each language of a possibly bilingual value. */
export function mapL(v: string, fn: (s: string, lang: Lang) => string): string {
  if (isL(v)) return L(fn(v.th, "th"), fn(v.en, "en"));
  return fn(v, "en");
}

/** True when the value equals the target in any language. */
export function sameText(a: unknown, b: unknown): boolean {
  const as = isL(a) ? [a.th, a.en] : [String(a)];
  const bs = isL(b) ? [b.th, b.en] : [String(b)];
  return as.some((x) => bs.includes(x));
}

/** Recursively resolves bilingual values (mutates and returns the clone it is given). */
export function localizeDeep<T>(value: T, lang: Lang): T {
  if (isL(value)) return tx(value, lang) as unknown as T;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = localizeDeep(value[i], lang);
    return value;
  }
  if (value && typeof value === "object" && !(value instanceof Blob)) {
    const o = value as Record<string, unknown>;
    for (const k of Object.keys(o)) o[k] = localizeDeep(o[k], lang);
  }
  return value;
}

export function currentLang(): Lang {
  try {
    return window.localStorage.getItem("wewebplus.locale") === "th" ? "th" : "en";
  } catch {
    return "en";
  }
}
