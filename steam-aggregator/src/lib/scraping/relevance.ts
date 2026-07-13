/**
 * Relevance filtering shared by the store scrapers.
 *
 * Reseller search results are noisy: they include the wrong game (Helldivers 1
 * for a "Helldivers 2" query), non-game products (in-game currency, boosting),
 * standalone DLC priced like the base game, and non-Steam platforms. These
 * helpers keep only listings that plausibly ARE the base game on Steam PC.
 */

// Listing is for a non-Steam-PC platform.
const NON_STEAM_MARKERS = [
  'xbox', 'ps3', 'ps4', 'ps5', 'playstation', 'psn', 'ps4/ps5', 'ps4|ps5',
  'gog', 'epic games', 'epic key', 'origin', 'uplay', 'ubisoft connect',
  'nintendo', 'switch', 'rockstar', 'ea app', 'battle.net', 'battlenet',
];

// Listing sells something other than the game itself.
const NON_GAME_MARKERS = [
  'super credit', 'supercredit', 'recharge', 'пополнение', 'валюта', 'currency',
  'coins', 'gold bars', 'gift card', 'giftcard', 'подарочная карта', 'wallet',
  'boost', 'буст', 'прокачка', 'leveling', 'услуга', 'gamepack', 'immerse',
  'random key', 'рандом', 'mystery',
  // Russian-language in-game currency / items / boosting (common on GGSel/Plati)
  'суперкредит', 'по коду', 'образц', 'медали', 'опыт по', 'кредиты по', 'донат',
];

// Add-on / expansion indicators…
const DLC_MARKERS = ['dlc', 'дополнение', 'expansion', 'add-on', 'addon', 'аддон'];
// …unless one of these shows the base game is included.
const FULL_GAME_MARKERS = [
  'edition', 'издание', 'standard', 'стандарт', 'ultimate', 'deluxe', 'complete',
  'goty', 'all dlc', '+ dlc', 'game+dlc', 'base game', 'полн',
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Significant tokens of the game title: any number, or any word >= 3 chars.
function titleTokens(gameTitle: string): string[] {
  return normalize(gameTitle)
    .split(' ')
    .filter((t) => /^\d+$/.test(t) || t.length >= 3);
}

function hasToken(norm: string, token: string): boolean {
  // Short numbers (e.g. the "2" in "Helldivers 2") must match as a whole word so
  // they don't accidentally match "2077", "PS2", etc. Everything else is a
  // substring match so joined spellings ("cyberpunk2077") still count.
  if (/^\d+$/.test(token) && token.length <= 2) {
    return ` ${norm} `.includes(` ${token} `);
  }
  return norm.includes(token);
}

export function isSteamListing(listingTitle: string): boolean {
  const norm = normalize(listingTitle);
  return !NON_STEAM_MARKERS.some((m) => norm.includes(m));
}

export function isRelevant(listingTitle: string, gameTitle: string): boolean {
  const norm = normalize(listingTitle);

  // 1. Every significant token of the game title must be present.
  if (!titleTokens(gameTitle).every((tok) => hasToken(norm, tok))) return false;

  // 2. Reject non-game products (currency, boosting, gift cards, …).
  if (NON_GAME_MARKERS.some((m) => norm.includes(m))) return false;

  // 3. Reject standalone DLC/expansions, but keep full editions and
  //    base-game + DLC bundles.
  const hasDlc = DLC_MARKERS.some((m) => norm.includes(m));
  const hasFullGame = FULL_GAME_MARKERS.some((m) => norm.includes(m));
  if (hasDlc && !hasFullGame) return false;

  return true;
}

/** Classify a listing as KEY / GIFT / ACCOUNT from its title. */
export function classifyType(title: string): string {
  const s = title.toLowerCase();
  if (/(account|аккаунт|акк |rent|аренда|rental|оффлайн|offline activation)/.test(s)) return "ACCOUNT";
  if (/(gift|гифт|подарок)/.test(s)) return "GIFT";
  return "KEY";
}

/** Classify a listing's region (RU / CIS / GLOBAL) from its title. */
export function classifyRegion(title: string): string {
  const s = title.toLowerCase();
  if (/(global|worldwide|\brow\b)/.test(s)) return "GLOBAL";
  if (/(cis|снг)/.test(s)) return "CIS";
  return "RU";
}
