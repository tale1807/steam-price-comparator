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
  'gog', 'epic games', 'epic key', 'egs', 'origin', 'uplay', 'ubisoft connect',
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
  // Per-game currencies, sold for a rouble or two. These undercut every real
  // listing, so they head straight to the top of any "cheapest" ranking:
  // "Path of Exile 2 Сферы" (orbs), "LAST EPOCH ЗОЛОТО" (gold).
  'сфер', 'divine orb', 'exalted orb', 'chaos orb', 'золото', 'кредит', 'монет',
  'много игр',
  // Companion products that share a game's name but aren't the game
  'final hours', 'soundtrack', 'саундтрек', 'artbook', 'artbук', 'ost ',
  // Cheat software sold alongside the game ("Left 4 Dead 2 helper by BauntiCheats")
  'cheat', 'чит', 'helper', 'aimbot', 'wallhack',
  // Twitch drop bundles: cosmetics earned by watching streams, resold as codes.
  // Nothing in the title says they aren't the game, and at 100 ₽ against 5002
  // for New World they head the ranking — "New World: Aeternum ⚔️【TWITCH
  // DROPS】🏺680+ REWARDS • SKINS • ITEMS".
  'twitch',
  // A cosmetic outfit code, not the game — "FALL GUYS Purple Hipster Costume
  // CODE GLOBAL IN-GAME" led Fall Guys' keys.
  'costume',
  // Battlefield Coins, sold in stacks ("BFC 500-13000") — in-game currency
  // priced like a cheap key.
  'bfc',
];

// Add-on / expansion indicators…
const DLC_MARKERS = [
  'dlc', 'дополнение', 'expansion', 'add-on', 'addon', 'аддон',
  'season pass', 'сезонный пропуск', 'season-pass',
  // An add-on Steam's own DLC list can't tell us about, so the word has to:
  // Dead by Daylight sells its add-ons as chapters, and Steam lists 38 DLC for
  // it without "Hellraiser Chapter" among them — a chapter whose licence lapsed
  // is delisted, but resellers still sell the key. It led Steam Keys at 369 ₽.
  'chapter', 'глава',
  // A cosmetic mask. PAYDAY 2 alone has ~100 DLC — more than Steam's list
  // returns (it caps at 64) — so its masks aren't all catalogued, and one led
  // PAYDAY 2's Steam Keys at 9 ₽ against a ~184 ₽ game. No game we track is
  // named for a mask, so the word is safe to reject on.
  'mask', 'маска',
];

/**
 * An upgrade is sold to someone who already owns the game, so it is an add-on
 * whatever edition it names — and it always names one, which is why the full
 * edition rescue in rule 4 let these through.
 *
 * Kept apart from DLC_MARKERS for exactly that reason: these are not rescued by
 * "deluxe" or "edition", only by the base game being explicitly bundled in.
 *
 * "DEATH STRANDING DIRECTOR'S CUT UPGRADE" belongs to the original game's app
 * rather than the Director's Cut we track, and Steam calls Cities: Skylines'
 * one "Deluxe *Edition* Upgrade Pack" while the seller drops the middle word —
 * so no DLC list catches either. The word has to.
 */
const UPGRADE_MARKERS = ['upgrade', 'апгрейд', 'улучшение до'];
// …unless one of these shows the base game is included. Bare 'ultimate' is
// deliberately absent: it shows up inside game names ("Fall Guys: Ultimate
// Knockout"), where it would wrongly rescue that game's cosmetic DLC.
const FULL_GAME_MARKERS = [
  'edition', 'издание', 'standard', 'стандарт', 'ultimate edition', 'deluxe',
  'complete', 'goty', 'game of the year', 'all dlc', 'все dlc', 'base game',
  'полн',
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
  'warranty', 'гарантия', 'guard', 'mail', 'почта', 'нет', 'без', 'with', 'for',
]);

// Only these prove the base game ships with the add-ons.
const BASE_INCLUDED_MARKERS = [
  'all dlc', 'все dlc', 'goty', 'game of the year', 'complete edition',
  'base game', 'полное издание', 'все части', 'все дополнения',
];

// Fold Latin diacritics to ASCII so "Ragnarök" and "Ragnarok" are one token —
// sellers type whichever their keyboard gives them. Done with an explicit map
// rather than NFD-strip because that would also decompose the Cyrillic "ё" into
// "е" + a combining mark, collapsing two distinct Russian letters the rest of
// this file keeps apart.
const DIACRITICS: [RegExp, string][] = [
  [/[àáâãäåā]/g, 'a'], [/[èéêëē]/g, 'e'], [/[ìíîïī]/g, 'i'],
  [/[òóôõöō]/g, 'o'], [/[ùúûüū]/g, 'u'], [/ñ/g, 'n'], [/ç/g, 'c'],
  [/[ýÿ]/g, 'y'], [/æ/g, 'ae'], [/œ/g, 'oe'], [/ß/g, 'ss'],
];

function foldDiacritics(s: string): string {
  let out = s;
  for (const [re, to] of DIACRITICS) out = out.replace(re, to);
  return out;
}

function normalize(s: string): string {
  return foldDiacritics(s.toLowerCase())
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

/**
 * Match a marker phrase at a word start. Plain `includes` matched markers in the
 * middle of unrelated words — "snowf(all dlc)" tripped the 'all dlc' marker and
 * rescued a standalone DLC from rejection. The right-hand side stays open so
 * deliberate prefixes still work ('полн' → "полное издание").
 */
function hasMarker(norm: string, marker: string): boolean {
  return new RegExp(`(?<![a-z0-9а-яё])${escapeRe(normalize(marker))}`, 'i').test(norm);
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
    const intruder = toks.slice(0, at).some(isContentWord);
    if (!intruder) return true; // found a segment where the name stands on its own
  }
  return false;
}

// A real word, as opposed to seller boilerplate, a number, or a short token.
function isContentWord(t: string): boolean {
  return /^[a-zа-яё]{3,}$/i.test(t) && !STOPWORDS.has(t) && !BOILERPLATE_BEFORE.has(t);
}

// Everything above, plus the edition and delivery vocabulary sellers wrap a
// title in. Only the one-word-name rule uses this: that rule demands the name
// stand alone, so it needs to recognise "DayZ Deluxe Edition" and "Palworld ROW
// AUTO" as still being the game. Drawn from real listings — measured against the
// scraped offers, not guessed.
const PACKAGING_WORDS = new Set([
  // edition / product naming
  'edition', 'издание', 'издания', 'изданий', 'definitive', 'deluxe', 'делюкс',
  'standard', 'стандарт', 'premium', 'премиум', 'ultimate', 'gold', 'золотое',
  'platinum', 'complete', 'полное', 'полная', 'goty', 'digital', 'цифровая',
  'standalone', 'enhanced', 'legacy', 'remastered', 'ремастер', 'upgrade',
  // delivery / region blurb
  'авто', 'автовыдача', 'автоактивация', 'моментально', 'мгновенно', 'instant',
  'мир', 'весь', 'вся', 'все', 'страны', 'страна', 'регионы', 'регионов',
  'любой', 'выбор', 'выбором', 'select', 'row', 'world', 'worldwide', 'код',
  'коды', 'карты', 'картой', 'почта', 'почтой', 'доступ', 'полный', 'общий',
  'бонус', 'бонусом', 'промокод', 'подарки', 'подарком', 'гарантия', 'гарантией',
  'активация', 'активацией', 'ключом', 'аккаунтом', 'навсегда', 'forever',
]);

// Used only by the one-word-name rule — see `oneWordNameLeadsTitle`.
function isSubstantiveWord(t: string): boolean {
  return isContentWord(t) && !PACKAGING_WORDS.has(t);
}

/**
 * Extra guard for one-word game names ("Rust", "Hades", "Terraria"), where any
 * other game whose title merely contains the word looks like a match:
 * "Cosmic Dust & Rust" and "Rust Bucket" are both their own games, not Rust.
 *
 * For these, the name has to lead the listing — the first thing the seller names
 * that isn't boilerplate — and stand on its own within its segment. That does
 * reject multi-game bundles ("NieR Replicant + HADES"), which do contain the
 * game; the trade is deliberate, since showing a price for the wrong game is
 * worse than missing a bundle.
 */
function oneWordNameLeadsTitle(listingTitle: string, gameTitle: string): boolean {
  const toks = titleTokens(gameTitle);
  if (toks.length !== 1) return true; // only ambiguous for single-word names
  const name = toks[0];

  for (const seg of segments(listingTitle)) {
    const words = seg.split(' ');
    if (!words.some((w) => hasToken(w, name))) {
      if (words.every((w) => !isSubstantiveWord(w))) continue; // seller boilerplate
      return false; // another game's name is announced first
    }
    // The name's own segment must hold nothing else of substance.
    return words.every((w) => hasToken(w, name) || !isSubstantiveWord(w));
  }
  return false;
}

/**
 * Valve's category suffix on a DLC name — "Synthetic Dawn **Story Pack**",
 * "Humanoids **Species Pack**". It's taxonomy, not part of what anyone calls
 * the thing, so sellers routinely drop it: Steam's name is "Stellaris:
 * Synthetic Dawn Story Pack" and the listing says "Stellaris - Synthetic Dawn".
 * Requiring the suffix meant that add-on sat in Steam Keys at 255 ₽ wearing the
 * Best badge, against the real 595 ₽ game.
 *
 * Only the trailing "<category> Pack" is stripped, and only to decide what a
 * listing must carry. "Deluxe Upgrade Pack" and "Content Creator Pack" don't
 * match — their distinctive word isn't the category.
 */
const DLC_CATEGORY_SUFFIX =
  /\s+(story|species|content|music|scenario|expansion|character|weapon|mission|map|skin|costume|quest)\s+pack$/i;

/**
 * The words of a DLC's name that aren't the base game's — "Cities: Skylines -
 * Campus Radio" → ["campus", "radio"]. Those are what a reseller's title has to
 * carry to be selling the add-on rather than the game.
 *
 * Returns null when the remainder proves nothing: empty, or only packaging
 * words (a "Deluxe Edition" DLC entry would otherwise reject every listing
 * that says "deluxe").
 */
function dlcSuffixTokens(dlcName: string, gameTitle: string): string[] | null {
  const gameToks = new Set(titleTokens(gameTitle));

  // Prefer the name without Valve's category suffix, but only if something
  // distinctive survives it — a hypothetical "Stellaris: Story Pack" would
  // otherwise strip down to nothing and stop proving anything at all.
  const stripped = dlcName.replace(DLC_CATEGORY_SUFFIX, '');
  const strippedRest = titleTokens(stripped).filter((t) => !gameToks.has(t));
  const rest = strippedRest.length
    ? strippedRest
    : titleTokens(dlcName).filter((t) => !gameToks.has(t));
  if (!rest.length) return null;

  const distinctive = rest.some(
    (t) => /^[a-zа-яё]{4,}$/i.test(t) && !BOILERPLATE_BEFORE.has(t)
  );
  return distinctive ? rest : null;
}

/**
 * Reject a named add-on. Steam DLC are named after their base game plus a
 * suffix, and nothing in the title says "DLC" — "Cyberpunk 2077: Phantom
 * Liberty" or "Cities: Skylines - Campus Radio" read exactly like the game.
 * Steam's own DLC list (cached on the Game row) is the only reliable way to
 * tell, so a listing carrying a DLC's distinctive suffix is not the base game.
 */
function isNamedDlc(norm: string, gameTitle: string, dlcNames: string[]): boolean {
  // A listing that bundles the base game in may legitimately name its add-ons.
  if (BASE_INCLUDED_MARKERS.some((m) => hasMarker(norm, m))) return false;

  return dlcNames.some((dlc) => {
    const suffix = dlcSuffixTokens(dlc, gameTitle);
    // Every distinctive word of the add-on's name is here → it's that add-on.
    // Token-wise rather than as a phrase, since sellers drop the small words
    // ("Arma 3 Laws of War" is listed as "Arma 3 Laws War" just as often).
    return suffix != null && suffix.every((t) => hasToken(norm, t));
  });
}

export function isSteamListing(listingTitle: string): boolean {
  const norm = normalize(listingTitle);
  return !NON_STEAM_MARKERS.some((m) => hasMarker(norm, m));
}

/**
 * @param dlcNames Steam's DLC names for this game, when the caller has them
 *   (see `Game.dlcNames`). Without them, named add-ons can't be detected.
 */
export function isRelevant(
  listingTitle: string,
  gameTitle: string,
  dlcNames: string[] = [],
  otherGameTitles: string[] = []
): boolean {
  const norm = normalize(listingTitle);

  // 1. Every significant token of the game title must be present, and any
  //    number must still sit right after the word it belongs to.
  if (!titleTokens(gameTitle).every((tok) => hasToken(norm, tok))) return false;
  if (!keepsNumberAdjacency(norm, gameTitle)) return false;
  if (!nameIsNotBuriedInAnotherTitle(listingTitle, gameTitle)) return false;
  if (!oneWordNameLeadsTitle(listingTitle, gameTitle)) return false;

  // 2. Reject a different entry in the same series: the listing must not carry a
  //    sequel number the game doesn't (e.g. "Mafia III" for "Mafia").
  const gameNums = sequelNumbers(gameTitle);
  for (const n of Array.from(sequelNumbers(listingTitle))) {
    if (!gameNums.has(n)) return false;
  }

  // 2b. Reject a named add-on that reads like the base game.
  if (isNamedDlc(norm, gameTitle, dlcNames)) return false;

  // 2c. Reject a listing that is really a *more specific* product sharing this
  //     game's name — a standalone sequel or expansion. "Counter-Strike:
  //     Source" and "ELDEN RING NIGHTREIGN" both contain the base game's whole
  //     name, so rules 1–2 pass them, yet they are separate Steam apps priced
  //     nothing like the base. Rule 2 only catches a differing *number*
  //     ("Mafia III"); this catches a differing *word*.
  if (matchesMoreSpecificTitle(listingTitle, gameTitle, otherGameTitles)) return false;

  // 3. Reject non-game products (currency, boosting, gift cards, …).
  if (NON_GAME_MARKERS.some((m) => hasMarker(norm, m))) return false;

  // 3b. Reject multi-game bundles ("… + 35 games", "40 в 1").
  if (/\d{2,}\s*(games|игр)|\b\d+\s*(в\s*1|in\s*1)\b/.test(norm)) return false;

  // 4. Reject standalone DLC/expansions, but keep full editions and
  //    base-game + DLC bundles.
  const hasDlc = DLC_MARKERS.some((m) => hasMarker(norm, m));
  const hasFullGame = FULL_GAME_MARKERS.some((m) => hasMarker(norm, m));
  if (hasDlc && !hasFullGame) return false;

  // 4b. …except that an upgrade is an add-on however grand it sounds. An
  // upgrade is sold to someone who already owns the game, so the edition it
  // upgrades *to* is not what's on offer — but naming that edition is exactly
  // what rescued it above: "Cities: Skylines - Deluxe Upgrade Pack" (346 ₽ next
  // to a ~759 ₽ game) and "Last Epoch Ultimate Edition Upgrade" were kept by
  // "deluxe" and "edition".
  //
  // The DLC list can't be relied on here either: Steam calls that one "Deluxe
  // *Edition* Upgrade Pack" and the seller drops the middle word, so the names
  // never match.
  if (UPGRADE_MARKERS.some((m) => hasMarker(norm, m)) && !isBaseIncluded(norm)) return false;

  // 4c. Reject a bundle of add-ons. A Steam bundle is a storefront product with
  // its own id, so it never appears in the game's `dlc` array and rule 2b is
  // blind to it: "Cities: Skylines - Downtown Bundle" took Best at 395 ₽ over
  // the 445 ₽ game. Nor does rule 4 see it — a bundle names no edition, so
  // there is nothing for FULL_GAME_MARKERS to rescue and nothing to reject.
  //
  // But "bundle" alone can't be banned: some bundles do ship the base game
  // (Stellaris' "Ultimate Bundle", "Left 4 Dead 2 + 1 Bundle"), and those are
  // honest listings. Only the two ways a title says so are trusted.
  if (hasMarker(norm, 'bundle') && !bundleIncludesBase(listingTitle, norm)) return false;

  // 4d. Reject a bundle of two whole games. "👑 BALDUR'S GATE 3 +ELDEN RING",
  // "Garry's Mod +Human: Fall Flat" — both games are real, so every earlier
  // rule waves them through, yet the price is for the pair. Priced against one
  // game's Steam page they look like a deep discount and head the ranking.
  //
  // The tell is another *tracked* game named alongside this one — the catalog
  // is the only dictionary that separates a second game from the "+MAIL",
  // "+BONUS", "+RU" boilerplate that fills these titles. Without the catalog
  // (an empty list) the rule can't fire, exactly like `dlcNames`.
  if (namesRivalGame(listingTitle, gameTitle, otherGameTitles)) return false;

  return true;
}

// A second game's name, right after this one, is followed by one of these — so
// it's an edition label, not a co-bundled game. "Dead by Daylight - Silent Hill
// Edition" is a DbD edition, not a Silent Hill 2 bundle.
const EDITION_SUFFIX = new Set([
  'edition', 'издание', 'deluxe', 'ultimate', 'goty', 'collection', 'коллекция',
  'chapter', 'глава',
]);

/**
 * Does the listing bundle this game with another game we track?
 *
 * The catalog of other titles is the dictionary: a reseller title is full of
 * "+" ("+MAIL", "+BONUS", "+RU+CIS", "+3DLC"), so a bare operator means nothing
 * — only a second *known game name* does. Four guards keep it from firing on
 * things that merely look like two games:
 *
 *  - a joiner (`+`/`&`) must be present: a real two-game bundle joins them, and
 *    requiring it drops "Dead by Daylight - Silent Hill Edition" (a DbD edition
 *    named for a crossover, punctuated with "-", not "+").
 *  - the other game's whole name must appear as a token run, and this game must
 *    still be named *outside* that run — otherwise "Counter-Strike: Source"
 *    (which merely contains the tracked "Counter-Strike") looks like a bundle
 *    of itself.
 *  - the other title must not be a sub/superset of this one, so a franchise
 *    sibling ("Portal" vs "Portal 2") isn't read as a second game.
 *  - the other name must not be immediately followed by an edition word.
 *
 * Measured over the live catalogue and the 2874-listing Plati corpus: it newly
 * rejects only genuine two-game bundles, and no single-game listing.
 */
function namesRivalGame(
  listingTitle: string,
  gameTitle: string,
  otherGameTitles: string[]
): boolean {
  if (!/[+&]/.test(listingTitle)) return false;

  // Tokenise the listing the same stopword-free way as the names, so a rival
  // whose name carries a stopword ("God of War" → god, war) still matches as a
  // contiguous run — the listing's "god of war" would otherwise keep the "of"
  // between them.
  const hay = titleTokens(listingTitle);
  const mine = titleTokens(gameTitle);
  const mineSet = new Set(mine);

  for (const other of otherGameTitles) {
    if (other === gameTitle) continue;
    const rival = titleTokens(other);
    // A one-token name ("Rust", "Hades") is too generic to be a reliable second
    // game; the two-token minimum keeps false positives out.
    if (rival.length < 2) continue;
    const rivalSet = new Set(rival);
    // Franchise siblings: one name contained in the other is the same series,
    // not a second game.
    if (rival.every((t) => mineSet.has(t))) continue;
    if (mine.every((t) => rivalSet.has(t))) continue;

    const span = firstTokenRun(hay, rival);
    if (!span) continue;
    // This game must be named somewhere outside the rival's span, or the rival
    // is the only game in the title.
    const mineOutside = mine.some((t) =>
      hay.some((h, i) => h === t && (i < span[0] || i >= span[1]))
    );
    if (!mineOutside) continue;
    // "<Rival> Edition" is an edition label for this game, not a bundle.
    if (span[1] < hay.length && EDITION_SUFFIX.has(hay[span[1]])) continue;

    return true;
  }
  return false;
}

/** First [start, end) index run where `needle` appears contiguously in `hay`. */
function firstTokenRun(hay: string[], needle: string[]): [number, number] | null {
  if (needle.length === 0) return null;
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (hay[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return [i, i + needle.length];
  }
  return null;
}

/**
 * Is the listing really a more specific product than the game we're matching —
 * a sequel or expansion that carries the base game's whole name?
 *
 * The test is out-specification: some *other* catalog game has all of this
 * game's significant tokens **and more**, and the listing spells that longer
 * title out in full. "Counter-Strike: Source" out-specifies "Counter-Strike";
 * "ELDEN RING NIGHTREIGN" out-specifies "ELDEN RING". A plain "Counter-Strike"
 * listing can't match "…: Source" — it lacks the extra word — so the base
 * game's own listings are untouched.
 *
 * These follow-ons used to live in a hand-kept KNOWN_VARIANTS list because the
 * catalog didn't carry them; now that they are tracked games (Nightreign,
 * Silksong, Alyx, Ragnarök all have catalog rows), the catalog out-specifies
 * the base on its own — structured data replacing the heuristic.
 *
 * Reuses `otherGameTitles` (the catalog), already passed for the two-game-bundle
 * rule; without it the rule can't fire, degrading like every other rule.
 */
function matchesMoreSpecificTitle(
  listingTitle: string,
  gameTitle: string,
  otherGameTitles: string[]
): boolean {
  const mine = titleTokens(gameTitle);
  if (mine.length === 0) return false;
  const listing = new Set(titleTokens(listingTitle));

  for (const candidate of otherGameTitles) {
    const cand = titleTokens(candidate);
    // Must be strictly more specific: every token of this game, plus at least
    // one more. (Equal-length titles are a different game, not a more specific
    // one, and are handled by the name/number rules above.)
    if (cand.length <= mine.length) continue;
    if (!mine.every((t) => cand.includes(t))) continue;
    // …and the listing must actually name that longer title in full.
    if (cand.every((t) => listing.has(t))) return true;
  }
  return false;
}

// A bundle's own name says it carries everything; these are the words for it.
// Kept apart from BASE_INCLUDED_MARKERS because that list also guards rule 4b,
// where a bare "ultimate" must keep rescuing nothing — an "Ultimate Edition
// Upgrade" is still an upgrade.
const WHOLE_BUNDLE_MARKERS = [
  'ultimate', 'anthology', 'complete', 'goty', 'game of the year', 'all dlc',
  'все dlc', 'полное издание', 'everything', 'все части', 'все дополнения',
];

/**
 * Does this bundle ship the base game?
 *
 * Two tells, and only two. The bundle names itself complete ("Stellaris:
 * Ultimate Bundle"), or the title adds the extras to the game with an explicit
 * operator ("Left 4 Dead 2 + 1 Bundle", "Cyberpunk 2077 & Phantom Liberty
 * Bundle") — which has to be read off the raw title, since `normalize` strips
 * punctuation to spaces and would eat the operator that carries the meaning.
 *
 * "and" is deliberately not an operator here: it joins two add-ons at least as
 * often as it adds one to a game ("Beyond Earth and Starships bundle").
 */
function bundleIncludesBase(listingTitle: string, norm: string): boolean {
  if (WHOLE_BUNDLE_MARKERS.some((m) => hasMarker(norm, m))) return true;
  return /[+&]/.test(listingTitle);
}

// "accaunt"/"akkaunt" are common misspellings on RU marketplaces.
//
// "смена данных"/"data change" and "full access" are account tells that don't
// say the word "account": you are handed the login and change its email/data,
// which only makes sense for an account, never a key. "ARK: Survival Evolved |
// Смена Данных" and "Half-Life 2: Deathmatch 🔫 Data Change 👑 Full Access" sat
// in Steam Keys because nothing else in the title named an account.
const ACCOUNT_RE =
  /(account|accaunt|akkaunt|аккаунт|аккаунтом|акк\.|акк |rent|аренда|rental|offline|оффлайн|gfn|geforce now|полный доступ|full\s+access|общий доступ|общий аккаунт|shared|доступ к аккаунт|на ваш аккаунт|смена\s+данных|смена\s+почты|data\s*change)/;
const GIFT_RE = /(gift|гифт|подарок)/;

/**
 * Sellers describe a shared account as "ОНЛАЙН"/"ONLINE" with no other hint —
 * "⭐️ Left 4 Dead 2 - STEAM ONLINE (Region Free)" is an account, not a key.
 * Only the online-next-to-Steam phrasing means that; a bare "online" elsewhere
 * usually names a game mode ("GTA V + Online"), so it must not count.
 */
const ONLINE_ACCOUNT_RE = /(steam\s*(онлайн|online)|(онлайн|online)\s*steam)/;

/** Classify a listing as KEY / GIFT / ACCOUNT from its title. */
export function classifyType(title: string): string {
  const s = title.toLowerCase();
  if (ACCOUNT_RE.test(s)) return "ACCOUNT";
  // Gift and key markers are explicit, so they win over the weaker "online"
  // signal — "GTA V + Online {Steam Gift}" is a gift whose game mode is online.
  if (GIFT_RE.test(s)) return "GIFT";
  if (/(\bkey\b|ключ)/.test(s)) return "KEY";
  // Normalized so the separators sellers love ("L4D2 | Steam | Online") don't
  // hide the adjacency.
  if (ONLINE_ACCOUNT_RE.test(normalize(title))) return "ACCOUNT";
  return "KEY";
}

/**
 * The seller spelling out an account handover: credentials, shared access, or
 * renting for a number of days. Deliberately narrow — a bare "аккаунт Steam"
 * does NOT qualify, because key listings say it too in their activation steps
 * ("Зарегистрировать аккаунт Steam"), which would flip every key to ACCOUNT.
 *
 * "аккаунт … общий" carries the word order both ways round. Russian lets the
 * adjective follow the noun, and a seller who writes "Аккаунт общий" one line
 * after "получаете аккаунт с игрой" is describing the same shared account as
 * one who writes "получаете общий аккаунт" — the reversed form used to slip
 * through and be sold as a key. The bounded gap covers the copula and the like
 * ("аккаунт является общим") without reaching across a sentence.
 *
 * Credential handover is matched on the separator rather than a fixed phrase:
 * sellers write "логин и пароль", "логин/пароль" and "Login:Password" for the
 * same handover.
 *
 * "оффлайн аккаунт" is the whole product for a class of sellers who never spell
 * out the handover at all: "вы самостоятельно активируете оффлайн аккаунт на
 * своем ПК". Nothing about a key or a gift is an offline account, so the phrase
 * is safe on its own — and without it, Black Myth: Wukong's Steam Keys section
 * led with a 100 ₽ shared account against real keys at 3093 ₽.
 *
 * What is deliberately NOT here: "наш аккаунт". Measured over 2874 real Plati
 * listings it would move three, all of them non-Steam products that should be
 * rejected outright rather than re-typed — an Epic account sold under Hogwarts
 * Legacy, and Forza/Game Pass. Typing them ACCOUNT would only move them to a
 * different section of a page they don't belong on at all.
 *
 * Russian endings are spelled [а-яё], never \w: JavaScript's \w is ASCII-only,
 * so "общ\w+" matches nothing in "общим".
 */
const ACCOUNT_DESCRIPTION_RE = new RegExp(
  [
    // Credentials handed over.
    '(логин|login)\\s*(и|and|[:/])\\s*(пароль|password)',
    'данные\\s+от\\s+аккаунт',
    // "почта от аккаунта" — the account's own mailbox comes with it, which is
    // only true when the account itself is the product. A key never ships one.
    'почт[а-яё]*\\s+от\\s+аккаунт',
    // Shared, in any case Russian declines it into: общий / общим / общему /
    // общая. The old rule spelled out "общий" and "общим" and so missed
    // "доступ к ОБЩЕМУ аккаунту" — Detroit: Become Human, 189 ₽, in Steam Keys.
    'общ[а-яё]+\\s+(\\S+\\s+)?аккаунт',
    'аккаунт[а-яё]*\\s+(\\S+\\s+){0,2}общ[а-яё]+',
    // "учётная запись" is simply another word for "account", and sellers who
    // use it never use the other one: "это ОБЩАЯ УЧЕТНАЯ ЗАПИСЬ steam" —
    // Horizon Zero Dawn, 113 ₽, in Steam Keys.
    'общ[а-яё]+\\s+учетн[а-яё]+\\s+запис',
    'аренда\\s+аккаунт',
    'оф+лайн[\\s-]*аккаунт',
    // English. One word may sit between: sellers write "shared STEAM account".
    'shared\\s+(\\S+\\s+)?account',
    'rent(al)? account',
    'account rental',
    'offline account',
  ].join('|'),
  'i'
);

/**
 * Sold on another platform even though the title never says so. "FORZA HORIZON 5
 * PREMIUM + FH4 UE + GAME PASS | ONLINE" reads like a Steam listing until the
 * description offers "данные от аккаунта Microsoft Store".
 */
const NON_STEAM_DESCRIPTION_RE = /(microsoft store|xbox game pass|epic games store)/;

/** Does the listing say the base game ships with it? */
function isBaseIncluded(norm: string): boolean {
  return BASE_INCLUDED_MARKERS.some((m) => hasMarker(norm, m));
}

/** Reject listings whose description reveals a non-Steam platform. */
export function isSteamListingWithDescription(
  listingTitle: string,
  description?: string | null
): boolean {
  if (!isSteamListing(listingTitle)) return false;
  if (description && NON_STEAM_DESCRIPTION_RE.test(description.toLowerCase())) return false;
  return true;
}

/**
 * Classify using the seller's own description when a store gives us one. A
 * title stuffed with emoji and SEO keywords hides what is really being sold,
 * while the description says it outright ("вы покупаете общий STEAM аккаунт").
 * Only used to catch accounts — gift-vs-key is already explicit in titles.
 */
export function classifyTypeWithDescription(title: string, description?: string | null): string {
  if (description && ACCOUNT_DESCRIPTION_RE.test(description.toLowerCase())) return "ACCOUNT";
  return classifyType(title);
}

/**
 * A listing that works everywhere. "world" and "мир" belong here as much as
 * "global": sellers write all of them, and the old rule matched only
 * "worldwide", so "Steam AUTO / WORLD" and "Steam АВТО / МИР" were filed as
 * Russian keys.
 */
// Cyrillic word boundaries. JavaScript's \b is ASCII-only — it sees every
// Russian letter as a non-word character, so /\bмир\b/ matches nothing at all
// and "Steam АВТО / МИР" reads as having no region. Same trap as \w, which is
// why the account rules spell endings [а-яё] by hand.
const RU_ = '(?<![а-яё])';
const _RU = '(?![а-яё])';
const cyr = (word: string) => new RegExp(`${RU_}${word}${_RU}`, 'i');

const GLOBAL_RE = new RegExp(
  [
    'global|глобал|worldwide|world wide|\\bworld\\b|\\brow\\b',
    `${RU_}мир${_RU}`,
    'region\\s*free|регион\\s*фри|без\\s+региональн|no\\s+region\\s+lock',
    'все\\s+регион|all\\s+countries|любой\\s+стране',
  ].join('|'),
  'i'
);

/**
 * Country words → the ISO code the region config uses.
 *
 * Bare "by" and "us" are deliberately absent: they are English words. /\bby\b/
 * reads "Dead by Daylight" as a Belarus listing, and /\bus\b/ would do the same
 * to "Among Us". A two-letter code is only safe when it isn't also a word.
 */
const COUNTRY_WORDS: [RegExp, string][] = [
  [/(\bru\b|\brus\b|\brf\b|russia)|росси|рф(?![а-яё])/i, 'RU'],
  [/(\bblr\b|belarus)|беларус|белорус/i, 'BY'],
  [/(\bkz\b|\bkaz\b|kazakh)|казахст|кз(?![а-яё])/i, 'KZ'],
  [/(\bua\b|\bukr\b|ukrain)|украин|укр(?![а-яё])/i, 'UA'],
  [/(\btr\b|turkey|turkiye)|турци/i, 'TR'],
  [/(\bar\b|\barg\b|argentin)|аргентин/i, 'AR'],
  [/(\bcn\b|china)|китай/i, 'CN'],
  [/(\busa\b|united states)|сша/i, 'US'],
];

/** The CIS countries this app has regions for. */
const CIS_CODES = ['RU', 'BY', 'KZ', 'UA'];

/**
 * Russia carved out of an otherwise-CIS listing. Sellers are explicit about it
 * because it's the whole point of the listing — "CIS (NO RU)", "кроме РФ".
 */
const EXCLUDES_RU_RE =
  /(no\s*ru\b|without\s+ru\b|except\s+ru|кроме\s+(рф|росси)|без\s+(рф|росси)|не\s+для\s+(рф|росси)|исключая\s+(рф|росси)|ru\s*-\s*no|нет\s+рф)/i;

/**
 * Belarus carved out alongside Russia. Sellers pair the two — "СНГ, кроме
 * РФ+РБ", "(КРОМЕ РФ,РБ)" — because the same distributor blocks both, so a CIS
 * listing that names РБ in a carve-out doesn't cover Belarus. Kept separate from
 * the RU carve-out so "кроме РФ" alone never touches BY. Runs on normalized
 * text, where "РФ+РБ" is already "рф рб", hence РБ within a few words of the
 * exclusion verb rather than glued to it.
 */
const EXCLUDES_BY_RE =
  /(no\s*by\b|without\s+by\b|(кроме|без|не\s+для|исключая)(\s+\S+){0,3}\s+(рб(?![а-яё])|белорус|беларус))/i;

/** A listing whose title says nothing about where it works. */
export const REGION_UNKNOWN = 'UNKNOWN';

/**
 * Which regions a listing actually covers, as "GLOBAL", "UNKNOWN", or a
 * comma-separated list of ISO codes ("KZ,UA").
 *
 * This used to be three lines that returned GLOBAL for "global", CIS for "cis",
 * and **RU for everything else**. Defaulting to Russia meant a key sold for
 * Kazakhstan and Ukraine — "Max Payne 2 ⚡️•KZ/UA🎁STEAM AUTO", 30 ₽ — was filed
 * as Russian and took the Best badge, while keys that work in Russia start at
 * 200 ₽. Nineteen live listings claimed RU while their own titles said KZ, UA,
 * TR, China or Argentina.
 *
 * UNKNOWN is deliberately distinct from RU. Most sellers say nothing at all,
 * and guessing "Russia" is what caused this; guessing "not Russia" would hide
 * most of the catalogue. Unknown listings are still shown — we just no longer
 * claim to know something we don't.
 */
export function classifyRegion(title: string): string {
  const s = normalize(title);

  const codes = new Set<string>();
  for (const [re, code] of COUNTRY_WORDS) if (re.test(s)) codes.add(code);
  if (/\bcis\b/i.test(s) || cyr('снг').test(s)) for (const c of CIS_CODES) codes.add(c);

  // An explicit carve-out beats any list that would otherwise include Russia.
  const excludesRu = EXCLUDES_RU_RE.test(s);
  if (excludesRu) codes.delete('RU');
  // Belarus is carved out the same way, usually in the same breath as Russia.
  if (EXCLUDES_BY_RE.test(s)) codes.delete('BY');

  // "Global" wins only when nothing narrows it: "Steam Gift RU / World" is a
  // seller listing both, but "CIS (NO RU) / Region Free" is a carve-out and the
  // carve-out is the informative half.
  if (GLOBAL_RE.test(s) && !excludesRu) return 'GLOBAL';

  if (!codes.size) return REGION_UNKNOWN;
  return Array.from(codes).sort().join(',');
}

/**
 * The seller refusing a region in the description, whatever the title claims.
 *
 * This is not a corner case — it's the listing that led the page. "Max Payne 2
 * / Steam AUTO / WORLD" costs 31 ₽ and its description reads "игра не
 * отправляется на данные регионы🚫: россия". The title says WORLD; the seller
 * means the world except the one country we serve. Keys that do work in Russia
 * start around 200 ₽, so the excluded ones took the Best badge by being
 * cheaper for exactly the reason they were useless.
 *
 * Matched as a refusal verb near "россия"/"РФ" within one clause, rather than
 * as fixed phrases, because sellers write "не отправляется на", "не
 * активируется в", "не работает в" for the same thing.
 */
const DESCRIPTION_EXCLUDES_RU_RE =
  /не\s+(отправля|высыла|активиру|работа|подход|принима)[а-яё]*[^.!?;]{0,80}(росси|рф(?![а-яё]))/i;

/**
 * Region for a listing, preferring what the seller says over what the title
 * advertises. Same principle as `classifyTypeWithDescription`: the title is
 * marketing, the description is the terms.
 *
 * "GLOBAL!RU" means everywhere except Russia — a real and common shape that a
 * plain code list can't express, since we don't enumerate the world.
 */
export function classifyRegionWithDescription(
  title: string,
  description?: string | null
): string {
  const base = classifyRegion(title);
  if (!description || !DESCRIPTION_EXCLUDES_RU_RE.test(description.toLowerCase())) return base;

  if (base === 'GLOBAL' || base === REGION_UNKNOWN) return 'GLOBAL!RU';
  const kept = base.split(',').filter((c) => c !== 'RU');
  return kept.length ? kept.join(',') : 'GLOBAL!RU';
}

/**
 * Does a listing reach this visitor?
 *
 * UNKNOWN counts as yes: the title simply didn't say, and refusing to rank
 * every unlabelled listing would empty the site. Only an explicit list that
 * leaves the country out — or an explicit refusal — is treated as "not for you".
 */
export function regionCovers(region: string, country: string): boolean {
  const code = country.toUpperCase();
  if (region.startsWith('GLOBAL')) {
    const [, excluded] = region.split('!');
    return !excluded || !excluded.split(',').includes(code);
  }
  if (region === REGION_UNKNOWN || !region) return true;
  return region.split(',').includes(code);
}
