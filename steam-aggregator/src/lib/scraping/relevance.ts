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
  // Companion products that share a game's name but aren't the game
  'final hours', 'soundtrack', 'саундтрек', 'artbook', 'artbук', 'ost ',
];

// Add-on / expansion indicators…
const DLC_MARKERS = ['dlc', 'дополнение', 'expansion', 'add-on', 'addon', 'аддон'];
// …unless one of these shows the base game is included.
const FULL_GAME_MARKERS = [
  'edition', 'издание', 'standard', 'стандарт', 'ultimate', 'deluxe', 'complete',
  'goty', 'all dlc', '+ dlc', 'game+dlc', 'base game', 'полн',
];

// Articles/prepositions that listings often drop; not required for a match.
const STOPWORDS = new Set(['the', 'a', 'an', 'of', 'and']);

// Multi-character roman numerals only (single i/v/x are too ambiguous). Used to
// tell entries in a series apart (Mafia vs Mafia III).
const ROMAN: Record<string, number> = {
  ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9,
};
// Words that mean a trailing number is a quantity, not a sequel ("2 DLC").
const QUANTITY_AFTER = new Set([
  'dlc', 'dlcs', 'key', 'keys', 'ключ', 'ключа', 'ключей', 'игр', 'игры',
  'games', 'game', 'pack', 'packs', 'шт', 'штук', 'аккаунт', 'бонус', 'bonus',
  'copies', 'копий', 'копии',
]);

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Significant tokens of the game title: any number, or any word >= 3 chars
// that isn't a stopword.
function titleTokens(gameTitle: string): string[] {
  return normalize(gameTitle)
    .split(' ')
    .filter((t) => (/^\d+$/.test(t) || t.length >= 3) && !STOPWORDS.has(t));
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

// Sequel/series numbers present in a title (roman numerals + small integers),
// excluding years and quantities.
function sequelNumbers(title: string): Set<number> {
  const toks = normalize(title).split(' ');
  const nums = new Set<number>();
  toks.forEach((t, i) => {
    if (ROMAN[t] !== undefined) {
      nums.add(ROMAN[t]);
      return;
    }
    if (/^\d{1,2}$/.test(t)) {
      const n = Number(t);
      if (n < 2) return; // "1" rarely marks a sequel; avoids false splits
      if (QUANTITY_AFTER.has(toks[i + 1])) return; // "2 DLC", "3 keys"
      nums.add(n);
    }
  });
  return nums;
}

export function isSteamListing(listingTitle: string): boolean {
  const norm = normalize(listingTitle);
  return !NON_STEAM_MARKERS.some((m) => norm.includes(m));
}

export function isRelevant(listingTitle: string, gameTitle: string): boolean {
  const norm = normalize(listingTitle);

  // 1. Every significant token of the game title must be present.
  if (!titleTokens(gameTitle).every((tok) => hasToken(norm, tok))) return false;

  // 2. Reject a different entry in the same series: the listing must not carry a
  //    sequel number the game doesn't (e.g. "Mafia III" for "Mafia").
  const gameNums = sequelNumbers(gameTitle);
  for (const n of Array.from(sequelNumbers(listingTitle))) {
    if (!gameNums.has(n)) return false;
  }

  // 3. Reject non-game products (currency, boosting, gift cards, …).
  if (NON_GAME_MARKERS.some((m) => norm.includes(m))) return false;

  // 3b. Reject multi-game bundles ("… + 35 games", "40 в 1").
  if (/\d{2,}\s*(games|игр)|\b\d+\s*(в\s*1|in\s*1)\b/.test(norm)) return false;

  // 4. Reject standalone DLC/expansions, but keep full editions and
  //    base-game + DLC bundles.
  const hasDlc = DLC_MARKERS.some((m) => norm.includes(m));
  const hasFullGame = FULL_GAME_MARKERS.some((m) => norm.includes(m));
  if (hasDlc && !hasFullGame) return false;

  return true;
}

/** Classify a listing as KEY / GIFT / ACCOUNT from its title. */
export function classifyType(title: string): string {
  const s = title.toLowerCase();
  if (
    /(account|аккаунт|акк\.|акк |rent|аренда|rental|offline|оффлайн|gfn|geforce now|полный доступ|общий аккаунт|shared|доступ к аккаунт|на ваш аккаунт)/.test(
      s
    )
  )
    return "ACCOUNT";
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
