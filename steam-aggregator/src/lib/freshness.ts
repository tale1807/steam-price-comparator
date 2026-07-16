import type { Messages } from './i18n/messages';

/**
 * How stale the prices on screen are.
 *
 * Offers are scraped on demand and then cached, so what a visitor sees can be
 * hours old. A price comparison that doesn't say when it last looked is asking
 * to be trusted more than it deserves — a stale "395 ₽" is indistinguishable
 * from a live one.
 *
 * Takes the strings rather than building them: "2 hours ago" is "2 часа назад",
 * and Russian chooses between час/часа/часов by the number in front of it.
 */
export function describeAge(
  checkedAt: Date,
  strings: Messages['age'],
  now: Date = new Date()
): string {
  const minutes = Math.floor((now.getTime() - checkedAt.getTime()) / 60000);
  if (minutes < 1) return strings.justNow;
  if (minutes < 60) return strings.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return strings.hours(hours);
  return strings.days(Math.floor(hours / 24));
}
