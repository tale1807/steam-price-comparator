/**
 * How stale the prices on screen are.
 *
 * Offers are scraped on demand and then cached, so what a visitor sees can be
 * hours old. A price comparison that doesn't say when it last looked is asking
 * to be trusted more than it deserves — a stale "395 ₽" is indistinguishable
 * from a live one.
 */
export function describeAge(checkedAt: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - checkedAt.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
