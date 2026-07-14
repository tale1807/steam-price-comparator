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

// Words that may legitimately sit in front of the game's name in a listing —
// seller boilerplate rather than part of another game's title.
const BOILERPLATE_BEFORE = new Set([
  'buy', 'купить', 'steam', 'стим', 'gift', 'гифт', 'подарок', 'key', 'keys',
  'ключ', 'account', 'аккаунт', 'акк', 'аренда', 'rent', 'rental', 'offline',
  'оффлайн', 'online', 'онлайн', 'new', 'новый', 'all', 'regions', 'region',
  'регион', 'global', 'глобал', 'russia', 'россия', 'rus', 'cis', 'снг',
  'autodelivery', 'auto', 'delivery', 'доставка', 'автодоставка', 'license',
  'лицензия', 'sale', 'скидка', 'discount', 'best', 'лучший', 'game', 'games',
  'игра', 'игры', 'для', 'pc', 'пк', 'free', 'бесплатно', 'lifetime', 'навсегда',
  'warranty', 'гарантия', 'guard', 'mail', 'почта', 'нет', 'без', 'with',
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

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Match a token on word boundaries, treating a letter<->digit transition as a
// boundary so joined spellings ("cyberpunk2077") still match both "cyberpunk"
// and "2077" — but "portal" no longer matches "portals".
function hasToken(norm: string, token: string): boolean {
  const isNum = /^\d+$/.test(token);
  const before = isNum ? '(?<![0-9])' : '(?<![a-zа-яё])';
  const after = isNum ? '(?![0-9])' : '(?![a-zа-яё])';
  return new RegExp(`${before}${escapeRe(token)}${after}`, 'i').test(norm);
}

/**
 * A number in a game title belongs to the word right before it ("Portal 2",
 * "The Witcher 3"). Requiring that pair to stay adjacent in the listing rejects
 * titles that merely happen to contain both words somewhere, e.g.
 * "Half-Life 2 + Episode 1 + 2 + Portal" for the game "Portal 2".
 */
function keepsNumberAdjacency(norm: string, gameTitle: string): boolean {
  const gameToks = normalize(gameTitle).split(' ');
  const listToks = norm.split(' ');

  for (let i = 1; i < gameToks.length; i++) {
    const num = gameToks[i];
    if (!/^\d+$/.test(num)) continue;
    const prev = gameToks[i - 1];
    if (/^\d+$/.test(prev)) continue; // "1 2" — nothing meaningful to anchor to

    const adjacent = listToks.some(
      (t, j) =>
        (t === prev && listToks[j + 1] === num) || // "portal 2"
        t === `${prev}${num}` // "portal2"
    );
    if (!adjacent) return false;
  }
  return true;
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

/**
 * Split a listing on punctuation/emoji, which sellers use to separate the game
 * name from their own boilerplate ("⭐ All Regions ⭐ Hades | Steam Gift").
 * Spaces are kept, so each piece is a run of plain words.
 */
function segments(listingTitle: string): string[] {
  return listingTitle
    .toLowerCase()
    .replace(/[^a-z0-9а-яё ]+/gi, '|')
    .split('|')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Guard for short/generic names: a listing for a *different* game that merely
 * contains the word ("Orpheus: Echo of Hades" for "Hades") has real words in
 * front of the name inside the same punctuation-delimited segment. Seller
 * boilerplate ("Steam Gift Russia — Hades") does not.
 */
function nameIsNotBuriedInAnotherTitle(listingTitle: string, gameTitle: string): boolean {
  const first = titleTokens(gameTitle)[0];
  if (!first) return true;

  for (const seg of segments(listingTitle)) {
    const toks = seg.split(' ');
    const at = toks.findIndex((t) => hasToken(t, first));
    if (at === -1) continue;
    const intruder = toks
      .slice(0, at)
      .some((t) => /^[a-zа-яё]{3,}$/i.test(t) && !STOPWORDS.has(t) && !BOILERPLATE_BEFORE.has(t));
    if (!intruder) return true; // found a segment where the name stands on its own
  }
  return false;
}

export function isSteamListing(listingTitle: string): boolean {
  const norm = normalize(listingTitle);
  return !NON_STEAM_MARKERS.some((m) => norm.includes(m));
}

export function isRelevant(listingTitle: string, gameTitle: string): boolean {
  const norm = normalize(listingTitle);

  // 1. Every significant token of the game title must be present, and any
  //    number must still sit right after the word it belongs to.
  if (!titleTokens(gameTitle).every((tok) => hasToken(norm, tok))) return false;
  if (!keepsNumberAdjacency(norm, gameTitle)) return false;
  if (!nameIsNotBuriedInAnotherTitle(listingTitle, gameTitle)) return false;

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
    // "accaunt"/"akkaunt" are common misspellings on RU marketplaces.
    /(account|accaunt|akkaunt|аккаунт|аккаунтом|акк\.|акк |rent|аренда|rental|offline|оффлайн|gfn|geforce now|полный доступ|общий аккаунт|shared|доступ к аккаунт|на ваш аккаунт)/.test(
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
