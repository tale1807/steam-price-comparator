import { cookies } from 'next/headers';
import { messages, type Locale, type Messages, type RegionName } from './messages';

export type { Locale, Messages, RegionName };
export const LOCALE_COOKIE = 'lang';
export const DEFAULT_LOCALE: Locale = 'ru';

const LOCALES = Object.keys(messages) as Locale[];

function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as string[]).includes(value);
}

/**
 * Resolve the visitor's language: the switcher's cookie, or Russian.
 *
 * Deliberately does NOT sniff Accept-Language. The site is Russian — nearly
 * everyone reading it is in Russia — and a browser set to en-US is a weak
 * signal about what its owner reads, especially here, where plenty of Russian
 * speakers run an English-locale machine. Sniffing would also make the default
 * the browser's language rather than Russian, which is not the same thing.
 *
 * English is one click away in the header and the choice sticks for a year.
 */
export function getLocale(): Locale {
  const override = cookies().get(LOCALE_COOKIE)?.value?.toLowerCase();
  return isLocale(override) ? override : DEFAULT_LOCALE;
}

/** The strings for this request's language. */
export function t(): Messages {
  return messages[getLocale()];
}

/**
 * A region's name in every case the copy needs. Falls back to the nominative
 * (and then to the config's own English label) so an unlisted region degrades
 * to something readable rather than to `undefined`.
 */
export function regionName(region: { code: string; label: string; flag: string }): RegionName {
  const m = t();
  const nom = m.regions[region.code] ?? region.label;
  return {
    flag: region.flag,
    nom,
    gen: m.regionsGen[region.code] ?? nom,
    prep: m.regionsPrep[region.code] ?? nom,
  };
}

export function listLocales(): { code: Locale; label: string }[] {
  return [
    { code: 'ru', label: 'Русский' },
    { code: 'en', label: 'English' },
  ];
}
