/*
 * Locales the site is published in (FR-WEB-012 hreflang).
 *
 * The site is English only today. Every indexable page emits a self-referencing
 * `en` alternate and an `x-default`. To add a language, append an entry here with
 * its URL prefix (for example { lang: "fr", prefix: "/fr" }) and serve the pages
 * under that prefix: the alternates on every page follow from this list.
 */

export interface Locale {
  /** BCP 47 language tag, used for `<html lang>` and `hreflang`. */
  lang: string;
  /** Path prefix without a trailing slash. Empty for the default locale. */
  prefix: string;
}

export const locales: readonly [Locale, ...Locale[]] = [{ lang: "en", prefix: "" }];

/** The locale served at unprefixed paths, and the target of `x-default`. */
export const defaultLocale: Locale = locales[0];

/** The same page in a given locale. `path` is the default-locale path, starting with "/". */
export function localisedPath(path: string, locale: Locale): string {
  if (!locale.prefix) return path;
  return path === "/" ? locale.prefix : locale.prefix + path;
}
