/**
 * Regression checks for the scraper relevance/classification rules.
 *
 * Every case here is a REAL listing seen on a live marketplace — each one is
 * either a bug we fixed or a legitimate listing that a fix nearly broke. The
 * rules are heuristics over messy seller titles, so they are easy to regress
 * while chasing the next false positive; this pins the behaviour.
 *
 * Run with `npm run test:relevance` (no test framework needed).
 */
import {
  isRelevant,
  isSteamListing,
  classifyType,
  classifyTypeWithDescription,
  isSteamListingWithDescription,
  classifyRegion,
  classifyRegionWithDescription,
  regionCovers,
} from '../lib/scraping/relevance';
import { readCategory } from '../lib/scraping/ggsel';

let failures = 0;
function check(label: string, got: unknown, want: unknown, detail: string) {
  if (got !== want) {
    failures++;
    console.log(`  ✗ ${label}: expected ${want}, got ${got}\n      ${detail}`);
  }
}

// ── Is the listing actually this game? ──────────────────────────────────────
const relevance: [string, string, boolean][] = [
  // Generic names must not match a different game that merely contains the word.
  ['Grand Emprise 2: Portals Apart', 'Portal 2', false],
  ['✅Half-Life 2 + Episode 1 + 2 + Portal - Steam + 35 games', 'Portal 2', false],
  ['Hearts in Hades: Divine Passion', 'Hades', false],
  ['Orpheus: Echo of Hades', 'Hades', false],
  ['Portal Reloaded', 'Portal 2', false],
  ['Two World Portal', 'Portal 2', false],

  // …but seller boilerplate around the name is fine.
  ['Portal 2 (Steam Gift RU)', 'Portal 2', true],
  ['⭐️ All REGIONS⭐️ Hades Steam Gift 🟢', 'Hades', true],
  ['⚡️Steam gift Russia - Hades 1 | AUTODELIVERY', 'Hades', true],
  ['HADES・STEAM ACCOUNT + GAMES・', 'Hades', true],
  ['PowerWash Simulator +Portal 2', 'Portal 2', true],
  ['🔥 Portal 2 | Steam RU+UA+KZ+CIS 🔥', 'Portal 2', true],
  ['Portal 1 + Portal 2 / Rent an account Steam online / Without Guard', 'Portal 2', true],
  ['Cyberpunk2077 Steam', 'Cyberpunk 2077', true],
  ['The Last of Us Part I | Steam', 'The Last of Us Part I', true],
  ['CIS (NO RU) | HELLDIVERS 2 Steam Key', 'HELLDIVERS 2', true],
  ['The Witcher 3: Wild Hunt GOTY Edition', 'The Witcher 3: Wild Hunt', true],
  ['Mafia: Definitive Edition (Steam RU)', 'Mafia: Definitive Edition', true],

  // Wrong entry in the same series.
  ['HELLDIVERS Steam Key', 'HELLDIVERS 2', false],
  ['Mafia III Definitive Edition', 'Mafia: Definitive Edition', false],

  // Standalone DLC / season passes are not the base game.
  ['✅Cities Skylines - Snowfall DLC✔️Steam Key🔑RU-CIS-UA🎁', 'Cities: Skylines', false],
  ['Cities: Skylines - After Dark DLC', 'Cities: Skylines', false],
  ['Borderlands 2 Season Pass', 'Borderlands 2', false],
  ['Fallout 4 Season Pass', 'Fallout 4', false],
  ['Warhammer 40,000: Rogue Trader Season Pass', 'Warhammer 40,000: Rogue Trader', false],
  ['Fall Guys Ultimate Knockout Dragon Hugger Pack DLC KEY', 'Fall Guys', false],
  ['The Witcher 3 Wild Hunt - Hearts of Stone DLC', 'The Witcher 3: Wild Hunt', false],
  ['Elden Ring Shadow of the Erdtree DLC', 'Elden Ring', false],

  // …but "base game + all DLC" bundles and full editions are.
  ['✅DARK SOULS III + All DLC - Steam', 'DARK SOULS III', true],
  ['⭐️ Cities: Skylines Deluxe Edition +33DLC🔥STEAM GLOBAL', 'Cities: Skylines', true],
  ['🔥 BLACK MYTH: WUKONG — DELUXE ✅ALL DLC 🌎GLOBAL', 'Black Myth: Wukong', true],
  ['✅ARMA 3 | GOLD | PLATINUM | Ultimate Edition (+11 DLC) (Steam Key / Global)', 'Arma 3', true],
  ['FALLOUT 4・GAME OF THE YEAR EDITION + ВСЕ DLC ・STEAM・PC', 'Fallout 4', true],
  ['CYBERPUNK 2077 + DLC: PHANTOM LIBERTY | ALL DLC | STEAM', 'Cyberpunk 2077', true],

  // Not the game at all.
  ['Left 4 Dead 2 helper by BauntiCheats', 'Left 4 Dead 2', false],
  ['Left 4 Dead 2 | Steam | Global', 'Left 4 Dead 2', true],

  // One-word names: any other game containing the word looks like a match, so
  // the name has to lead the listing and stand alone in its segment.
  ['Rust Bucket', 'Rust', false],
  ['Cosmic Dust & Rust * STEAM RU АВТО', 'Rust', false],
  ['Ash & Rust', 'Rust', false],
  ['Nova | Rust Coat | Поношенное', 'Rust', false],
  ['Portal Knights', 'Portal', false],
  ['Tiny Robots: Portal Escape', 'Portal', false],
  ['The Forest Cathedral', 'The Forest', false],
  ['Obey the Rules: Forest', 'The Forest', false],
  // The cost of that rule: a bundle really does contain the game, but leading
  // with another game's name is indistinguishable from being another game.
  ['NieR Replicant ver.1.22474487139 +HADES [STEAM] account', 'Hades', false],
  // …and it must not eat ordinary listings for one-word titles.
  ['⭐️ STEAM RUST ONLINE (Region Free) + BONUS', 'Rust', true],
  ['Rust | Steam | Region Free', 'Rust', true],
  ['Valheim STEAM GIFT FOR RUSSIA', 'Valheim', true],
  ['DayZ Deluxe Edition', 'DayZ', true],
  ['DayZ КЛЮЧ STEAM Весь мир + РФ', 'DayZ', true],
  ['Palworld ROW AUTO', 'Palworld', true],
  ['Among Us Аккаунт ПОЛНЫЙ ДОСТУП + ПОЧТА', 'Among Us', true],
  ['Battlefield V Definitive Edition STEAM AUTODELIVERY', 'Battlefield™ V', true],
  ['Terraria общий доступ', 'Terraria', true],

  // Per-game currency, sold for a rouble or two. These undercut every real
  // listing, so they surface at the top of any "cheapest"/"biggest saving" view.
  ['Path of Exile 2 Сферы Стандарт', 'Path of Exile 2', false],
  ['Path of Exile 2 Runes of Aldur - Божественные сферы', 'Path of Exile 2', false],
  ['Path of Exile 2 Divine Orb Divine Orbs', 'Path of Exile 2', false],
  ['LAST EPOCH ЗОЛОТО', 'Last Epoch', false],
  ['Hogwarts Legacy + МНОГО ИГР ОПИСАНИЕ', 'Hogwarts Legacy', false],
  // Battlefield Coins, sold in stacks — currency, not the game.
  ['Battlefield 2042 • BFC 500-13000 • EA/STEAM', 'Battlefield™ 2042', false],
  ['・Battlefield 2042 - BFC・PC/ПК・500/1100/2400/5000/13000・STEAM・', 'Battlefield™ 2042', false],
  // A cosmetic outfit code, not the game — led Fall Guys' keys at 420 ₽.
  ['FALL GUYS Purple Hipster Costume CODE GLOBAL IN-GAME', 'Fall Guys', false],
  ['Path of Exile 2 | Steam | Global', 'Path of Exile 2', true],
  ['Last Epoch Steam Key RU', 'Last Epoch', true],
  ['Hogwarts Legacy (Steam Gift RU)', 'Hogwarts Legacy', true],

  // Twitch drop bundles: cosmetics earned by watching streams, resold as codes.
  // Nothing in the title says they aren't the game, and at 100 ₽ against 5002
  // for New World they head the ranking.
  ['New World: Aeternum ⚔️【TWITCH DROPS】🏺680+ REWARDS • SKINS • ITEMS', 'New World: Aeternum', false],
  ['HUNT: SHOWDOWN 1896 🔦【TWITCH DROPS】🎯30468+ REWARDS•SKINS•ITEMS', 'Hunt: Showdown 1896', false],
  ['🔥Rocket League🎖️Twitch Drops⭐133 items + 🎁', 'Rocket League®', false],

  // Add-ons Steam's own DLC list can't help with, so the word has to.
  // A chapter whose licence lapsed is delisted, so it is absent from Steam's
  // 38 DLC for Dead by Daylight — while resellers still sell the key.
  ['Dead by Daylight - Hellraiser Chapter', 'Dead by Daylight', false],
  // An upgrade is sold to someone who already owns the game. This one belongs
  // to the original game's app, not the Director's Cut, so no DLC list has it.
  ["DEATH STRANDING DIRECTOR'S CUT UPGRADE", "DEATH STRANDING DIRECTOR'S CUT", false],
  ['DEATH STRANDING DIRECTOR´S CUT UPGRADE STEAM KEY RU+CIS', "DEATH STRANDING DIRECTOR'S CUT", false],
  ['Fallout 4: Anniversary Upgrade', 'Fallout 4', false],
  // Steam calls it "Vault Hunter Upgrade Pack 2"; the seller writes "Hunters".
  // The list had it and the matcher missed by one letter — the word catches it.
  ['Borderlands 2: Ultimate Vault Hunters Upgrade Pack 2', 'Borderlands 2', false],

  // An upgrade is an add-on however grand it sounds, and it always names an
  // edition — which is what used to rescue it from the DLC rule. Steam calls
  // this one "Deluxe *Edition* Upgrade Pack" and the seller drops the middle
  // word, so the DLC list can't match it either. 346 ₽ beside a ~759 ₽ game.
  ['Cities: Skylines - Deluxe Upgrade Pack', 'Cities: Skylines', false],
  ['Last Epoch Ultimate Edition Upgrade · 🚀AUTO💳0% Cards', 'Last Epoch', false],

  // …and the full editions those words must not eat.
  ['⭐️ Cities: Skylines Deluxe Edition +33DLC🔥STEAM GLOBAL', 'Cities: Skylines', true],
  ['DayZ Deluxe Edition', 'DayZ', true],

  // A bundle of add-ons. Steam bundles carry their own id and never appear in
  // a game's DLC list, so only the word "bundle" gives them away. This one led
  // Cities: Skylines at 395 ₽, ahead of the 445 ₽ game.
  ['Cities: Skylines - Downtown Bundle', 'Cities: Skylines', false],
  ['Cities: Skylines: Downtown to Countryside Bundle', 'Cities: Skylines', false],
  ['Cities: Skylines - Shops of Shibuya Bundle', 'Cities: Skylines', false],
  ['Cities: Skylines - Mountain Village Bundle', 'Cities: Skylines', false],
  ['Euro Truck Simulator 2 Cargo Bundle', 'Euro Truck Simulator 2', false],
  ['Dead by Daylight - Resident Evil: Collaboration Bundle', 'Dead by Daylight', false],

  // …and the bundles that really do ship the game, which the rule must keep.
  // One says so in its name, the others add the extras to the game with an
  // operator that `normalize` would strip — so the raw title has to be read.
  ['Stellaris: Ultimate Bundle - Steam account offline💳', 'Stellaris', true],
  ['✅Left 4 Dead 2 + 1 Bundle✔️Steam⭐Rent⭐Online✔️GFN🌎', 'Left 4 Dead 2', true],
  ['✅ Cyberpunk 2077 & Phantom Liberty Bundle Steam Account', 'Cyberpunk 2077', true],
];

// ── KEY / GIFT / ACCOUNT from the title ─────────────────────────────────────
const types: [string, string][] = [
  // Shared accounts advertised only as "STEAM ONLINE".
  ['⭐️ Left 4 Dead 2 - STEAM ONLINE (Region Free)', 'ACCOUNT'],
  ['🔥 Euro Truck Simulator 2 - ONLINE STEAM (Region Free)', 'ACCOUNT'],
  ['Left 4 Dead 2 | Steam | Online | Region Free', 'ACCOUNT'],
  ['Terraria общий доступ', 'ACCOUNT'],
  ['Hades - Оффлайн', 'ACCOUNT'],
  ['Portal 2 (Steam accaunt + mail)', 'ACCOUNT'],
  // "Online" as a game mode, not an account.
  ['Grand Theft Auto V Enhanced+Legacy+Online ROW AUTO', 'KEY'],
  ['Grand Theft Auto V Enhanced Online (Ключ) Все регионы', 'KEY'],
  ['🔥Grand Theft Auto V Enhanced + Legacy + Online {Steam Gift/RU/All Countries} + Gift', 'GIFT'],
  // "Смена данных"/"data change"/"full access" — you get the login and change
  // its email, which only makes sense for an account, not a key.
  ['ARK: Survival Evolved | Смена Данных', 'ACCOUNT'],
  ['Half-Life 2: Deathmatch 🔫 Data Change 👑 Full Access', 'ACCOUNT'],
  ['Human: Fall Flat | Смена Данных', 'ACCOUNT'],
  ['Horizon Zero Dawn Complete Edition 🦖DataChange🌎Online', 'ACCOUNT'],
  // Plain cases.
  ['Portal 2 (Steam Gift RU)', 'GIFT'],
  ['Portal 2 ✅ STEAM KEY GLOBAL', 'KEY'],
];

// ── Seller descriptions (real Plati text) ───────────────────────────────────
const descriptions: [string, string, string][] = [
  ['⭐️ Left 4 Dead 2 - STEAM ONLINE (Region Free)',
   'Вы покупаете общий STEAM аккаунт c игрой Left 4 Dead 2', 'ACCOUNT'],
  ['✅Left 4 Dead 2 - Steam - Rent Account Online',
   'После оплаты вы мгновенно получаете аккаунт Steam (логин и пароль) с игрой.', 'ACCOUNT'],
  // A key whose description merely explains Steam signup must stay a key.
  ['DEVIL MAY CRY 5 / STEAM KEY / RU+CIS',
   'Установить Steam - Зарегистрировать аккаунт Steam - Активировать через Steam - Вводим ключ', 'KEY'],
  ["No Man's Sky  / STEAM KEY / RU",
   'Для активации нужно зарегистрировать аккаунт Steam и ввести ключ активации.', 'KEY'],
  // Shared account whose title says only "ULTIMATE EDITION | ALL DLC | STEAM" —
  // no account marker at all, and "ALL DLC" keeps it past the DLC rule. Priced
  // at 100 RUB against 2406 for a real key, it took the game page's "Best"
  // badge. The description names it outright, with the adjective *after* the
  // noun ("Аккаунт общий") and credentials as "Login:Password".
  ['CYBERPUNK 2077 DLC: PHANTOM LIBERTY | ULTIMATE EDITION | ALL DLC | STEAM',
   'Покупая данный товар вы получаете аккаунт с игрой Cyberpunk 2077 для игры в оффлайн режиме. ' +
     'Аккаунт общий, в игре будет только ваш прогресс. После покупки вы сразу получите: ' +
     'Login:Password от аккаунта steam с игрой Cyberpunk 2077. ' +
     'Инструкция по активации игры: 1. Войти в аккаунт Steam под полученными данными;', 'ACCOUNT'],
  // Same seller template on another game — it is a template, not a one-off.
  ['🟢Cities Skylines 2 Ultimate Edition❤️STEAM❤️✅WARRANTY',
   '⭐️ Покупая данный товар вы получаете аккаунт Steam с игрой Cities Skyline II Ultimate Edition ' +
     'для игры в оффлайн режиме\r\nАккаунт общий, в игре будет только ваш прогресс, ' +
     'вам никто не помешает пройти игру', 'ACCOUNT'],
  // A shared account that never spells out the handover: no credentials, no
  // "общий" — the product is simply an offline account. It led Black Myth:
  // Wukong's Steam Keys at 100 RUB against real keys at 3093.
  ['Black Myth: Wukong Deluxe Edition / Auto Steam Guard',
   '✅ Мгновенная выдача товара сразу после покупки! ✅ Вы самостоятельно активируете оффлайн ' +
     'аккаунт на своем ПК в любое время дня и ночи без нашего участия. ✅ Возможность скачать ' +
     'игру с нашего аккаунта Steam напрямую. ✅ Наш аккаунт с игрой не имеет региональных ' +
     'ограничений.', 'ACCOUNT'],
  // Real listing, and the reason the pattern allows one or two "ф" and a
  // hyphen: sellers write оффлайн/офлайн and "офлайн-аккаунту" alike. Nothing
  // in this title hints at an account.
  ['God of WAR ❤️550 Games⭐Steam Deck',
   'Внимание! Вы приобретаете постоянный доступ к офлайн-аккаунту Steam. Аккаунт выдается ' +
     'в пользование сроком выбранным при оплате.', 'ACCOUNT'],
  // Russian declines "общий". This one says ОБЩЕМУ (dative) and nothing else —
  // 189 ₽ at the top of Detroit: Become Human's Steam Keys.
  ['Detroit: Become Human+Beyond: Two Souls+Heavy Rain🌐',
   '💠Сразу после оплаты вы получаете доступ к общему АККАУНТУ Detroit: Become Human+' +
     'Beyond: Two Souls+Heavy Rain🌐 🔥На игру будут выходить ПАТЧИ регулярно.', 'ACCOUNT'],
  // "Учётная запись" is just another word for account, and this seller uses no
  // other. The English line has a word inside "shared … account" too. 113 ₽ at
  // the top of Horizon Zero Dawn's Steam Keys.
  ['⭐️ Horizon Zero Dawn Complete Edition [Steam/Global]',
   '✅It is a SHARED STEAM account only used in offline mode! ✅Это ОБЩАЯ учетная запись ' +
     'STEAM, используемая только в автономном режиме! ✅МГНОВЕННАЯ ДОСТАВКА сразу после покупки!',
   'ACCOUNT'],
  // Never says "shared" or hands over credentials: the tell is that the
  // account's own mailbox ships with it. 4990 ₽, and still an account.
  ['EA SPORTS FIFA 23 STEAM',
   '🌀НАЗВАНИЕ: EA SPORTS FIFA 23 ⚡️ Готовый аккаунт Steam с игрой EA SPORTS FIFA 23 ' +
     '✅ На аккаунте уже приобретена FIFA 23. ✅ В комплекте идет почта от аккаунта. ' +
     '✅ Полная смена данных после покупки: • смена пароля', 'ACCOUNT'],
  // The trap these markers must not fall into: keys tell you to activate the
  // code on an account that already has the game. Real listings, both keys.
  ['🎮 Forza Horizon 5 🔑 OREO Pagani Zonda (STEAM DLC/KEY)',
   'https://store.steampowered.com/account/registerkey ключ активируется на аккаунтах ' +
     'с игрой, без игры будет ошибка!', 'KEY'],
  ['Helldivers 2 🔥【STEAM | REGION FREE】⚔️TR-117 Alpha Commander',
   '☝ активируйте полученный код на своём steam-аккаунте с игрой helldivers 2 сразу ' +
     'после покупки.', 'KEY'],
  // A key whose description mentions Steam Guard and accounts in passing must
  // not be dragged in by the offline-account rule.
  ['DEVIL MAY CRY 5 / STEAM KEY / RU+CIS',
   'Установить Steam - Зарегистрировать аккаунт Steam - Активировать через Steam - Вводим ключ. ' +
     'Отключите Steam Guard перед активацией.', 'KEY'],
];

// ── Non-Steam platform revealed only by the description ─────────────────────
const platforms: [string, string, boolean][] = [
  ['FORZA HORIZON 5 PREMIUM + FH4 UE + GAME PASS | ONLINE',
   'Состав комплекта: Forza Horizon 5: Premium Edition, Xbox Game Pass*', false],
  ['🔴FORZA HORIZON 5 PREMIUM +FH4 UE+GAME PASS | ONLINE🔥',
   'Данные от аккаунта Microsoft Store с игрой Forza Horizon 5 Premium', false],
  ['Portal 2 ✅ STEAM KEY GLOBAL', 'Вы получаете ключ активации для Steam.', true],
];

// ── Named DLC, caught only via Steam's own DLC list ─────────────────────────
// Nothing in these titles says "DLC" — they read exactly like the base game.
const skylinesDlc = [
  'Cities: Skylines - All That Jazz',
  'Cities: Skylines - Campus Radio',
  'Cities: Skylines - Content Creator Pack: Map Pack',
  'Cities: Skylines - Snowfall',
  'Cities: Skylines - After Dark',
  // Steam's real name — note the "Edition" that sellers drop.
  'Cities: Skylines - Deluxe Edition Upgrade Pack',
];
const cyberpunkDlc = ['Cyberpunk 2077: Phantom Liberty'];
const armaDlc = ['Arma 3 Apex', 'Arma 3 Laws of War', 'Arma 3 Helicopters', 'Arma 3 Creator Pack'];
// Real names from Steam's list. Note the category suffixes sellers drop.
const stellarisDlc = [
  'Stellaris: Synthetic Dawn Story Pack',
  'Stellaris: Humanoids Species Pack',
  'Stellaris: Leviathans Story Pack',
  'Stellaris: Galaxy Edition Upgrade Pack',
  'Stellaris: Nemesis',
];
const arkDlc = ['ARK: Scorched Earth - Expansion Pack', 'ARK: Aberration - Expansion Pack'];

const namedDlc: [string, string, string[], boolean][] = [
  ['CITIES: SKYLINES - ALL THAT JAZZ ✅STEAM + BONUS', 'Cities: Skylines', skylinesDlc, false],
  ['Cities: Skylines – Content Creator Pack: Map Pack 4', 'Cities: Skylines', skylinesDlc, false],
  ['Cities: Skylines - Campus Radio', 'Cities: Skylines', skylinesDlc, false],
  ['Cities Skylines Deluxe Upgrade Pack Steam Global', 'Cities: Skylines', skylinesDlc, false],
  ['Cyberpunk 2077: Phantom Liberty Steam Gift / Russia + WORLD / AUTO', 'Cyberpunk 2077', cyberpunkDlc, false],
  ['Arma 3 Apex', 'Arma 3', armaDlc, false],
  ['Arma 3 Laws of War', 'Arma 3', armaDlc, false],

  // Sellers drop Valve's category suffix — Steam calls it "Synthetic Dawn Story
  // Pack", Steampay sells it as "Stellaris - Synthetic Dawn". Requiring the
  // suffix left this in Steam Keys at 255 ₽ with the Best badge, against the
  // real 595 ₽ game.
  ['Stellaris - Synthetic Dawn', 'Stellaris', stellarisDlc, false],
  ['Stellaris - Humanoids Species Pack', 'Stellaris', stellarisDlc, false],
  ['Stellaris Leviathans', 'Stellaris', stellarisDlc, false],
  ['ARK: Scorched Earth', 'ARK', arkDlc, false],
  // The suffix still isn't required when it's the distinctive part.
  ['Stellaris: Galaxy Edition Upgrade Pack', 'Stellaris', stellarisDlc, false],

  // The base game itself, and boilerplate around it, must survive.
  ['Cities: Skylines', 'Cities: Skylines', skylinesDlc, true],
  ['Cities: Skylines + Подарки', 'Cities: Skylines', skylinesDlc, true],
  ['⭐️ Cities: Skylines Deluxe Edition +33DLC🔥STEAM GLOBAL', 'Cities: Skylines', skylinesDlc, true],
  ['Arma 3 - Steam key Global💳0% fees Card', 'Arma 3', armaDlc, true],
  ['Cyberpunk 2077 ⚡️AUTODELIVERY 💳0%', 'Cyberpunk 2077', cyberpunkDlc, true],
  // Stripping the category suffix must not swallow the game. "Stellaris" alone
  // carries no add-on's distinctive word, and an edition of the base game is
  // still the base game.
  ['Stellaris', 'Stellaris', stellarisDlc, true],
  ['Stellaris / Steam АВТО / РУ + МИР', 'Stellaris', stellarisDlc, true],
  ['Stellaris (РФ/СНГ/LATAM/TR) STEAM КЛЮЧ', 'Stellaris', stellarisDlc, true],
  ['ARK: Survival Evolved Steam Key Global', 'ARK', arkDlc, true],
  // "base game + all DLC" bundles may name the add-ons.
  ['CYBERPUNK 2077 + DLC: PHANTOM LIBERTY | ALL DLC | STEAM', 'Cyberpunk 2077', cyberpunkDlc, true],
  ['✅ARMA 3 | Ultimate Edition (+11 DLC) | ALL DLC (Steam Key)', 'Arma 3', armaDlc, true],
];

// ── Two whole games bundled into one listing ────────────────────────────────
// Both games are real, so every other rule waves them through, but the price is
// for the pair — priced against one game's Steam page it looks like a deep
// discount and heads the ranking. The catalog of other titles is the only
// dictionary that tells a second game from "+MAIL"/"+BONUS" boilerplate.
const CATALOG = [
  'ELDEN RING', 'Black Myth: Wukong', 'God of War', 'Human: Fall Flat',
  'Counter-Strike: Source', 'Silent Hill 2', 'Left 4 Dead 2', 'Elden Ring',
  'Baldur\'s Gate 3', 'Portal', 'Portal 2',
];
const multiGame: [string, string, string[], boolean][] = [
  // Genuine two-game bundles — reject.
  ['👑 BALDUR\'S GATE 3 🎀 +ELDEN RING💠AUTO STEAM GUARD💠', "Baldur's Gate 3", CATALOG, false],
  ['Garry\'s Mod +Human: Fall Flat (Region Free)(GLOBAL)🌍', "Garry's Mod", CATALOG, false],
  ['Marvel’s Spider-Man Remastered + GOD OF WAR | STEAM 🕷', 'Marvel’s Spider-Man Remastered', CATALOG, false],
  ['BLACK MYTH WUKONG + ELDEN RING 🟢STEAM - NO QUEUE', 'Black Myth: Wukong', CATALOG, false],
  ['Shared account BLACK MYTH:WUKONG + ELDEN RING (ALL DLC)', 'ELDEN RING', CATALOG, false],

  // "Counter-Strike: Source" is not a two-game *bundle* — it names one game —
  // but it is a more specific product than "Counter-Strike", so rule 2c rejects
  // it (see the `variants` suite). Not a bundle, still not the base game.
  ['Counter-Strike: Source | Steam Gift | Автодоставка', 'Counter-Strike', CATALOG, false],
  // An edition named after a crossover is not a bundle of that other game.
  ['Dead by Daylight - Silent Hill Edition', 'Dead by Daylight', CATALOG, true],
  // Bonuses and regions after a "+" are not a second game.
  ['Baldur\'s Gate 3 + SELECT REGION · STEAM RU · AUTO', "Baldur's Gate 3", CATALOG, true],
  ['Among Us (Steam Key) RU-CIS-WORLDWIDE + GIFT', 'Among Us', CATALOG, true],
  // The base game plus its own DLC (same franchise) is still the game.
  ['Portal 1 + Portal 2 / Steam', 'Portal 2', CATALOG, true],
  // Without the catalog the rule can't fire — the game still passes.
  ['👑 BALDUR\'S GATE 3 🎀 +ELDEN RING💠', "Baldur's Gate 3", [], true],
];

// ── A more specific product sharing the game's name ─────────────────────────
// A sequel or expansion that carries the whole base name reads as the base game
// to rules 1–2, but it's a separate Steam app priced nothing like it. Rule 2
// catches a differing number ("Mafia III"); this catches a differing word.
// Every out-specifying title here is a tracked catalog game — the follow-ons
// (Nightreign, Silksong, Alyx, Ragnarök) are now discovered like any other, so
// the catalog does the work a hand-kept list used to.
const VARIANT_CATALOG = [
  'Counter-Strike', 'Counter-Strike: Source', 'Counter-Strike: Condition Zero',
  'Half-Life', 'Half-Life 2', 'Half-Life 2: Deathmatch', 'Half-Life: Alyx',
  'The Forest', 'Sons Of The Forest', 'ELDEN RING', 'ELDEN RING NIGHTREIGN',
  'God of War', 'God of War Ragnarök',
];
const variants: [string, string, string[], boolean][] = [
  // Tracked catalog game out-specifies the base — reject the specific one.
  ['Counter-Strike: Source · Steam · Регион на выбор!', 'Counter-Strike', VARIANT_CATALOG, false],
  ['Counter-Strike: Condition Zero (Steam Gift RU)', 'Counter-Strike', VARIANT_CATALOG, false],
  ['Half-Life 2: Deathmatch [SteamGift/Region Free]', 'Half-Life 2', VARIANT_CATALOG, false],
  ['The Forest + Sons Of The Forest + ПОДАРОК', 'The Forest', VARIANT_CATALOG, false],
  // Follow-ons now carry their own catalog rows; the catalog out-specifies.
  ['ELDEN RING NIGHTREIGN: The Forsaken Hollows 🔑Steam key', 'ELDEN RING', VARIANT_CATALOG, false],
  ['ELDEN RING NIGHTREIGN 🔑 Steam Key 0% RU+CIS', 'ELDEN RING', VARIANT_CATALOG, false],
  // Both spellings resolve to the same tokens now that diacritics fold, so the
  // catalog's "Ragnarök" out-specifies a listing typed "Ragnarok" too.
  ['God of War Ragnarök (Steam key | CIS without RU)', 'God of War', VARIANT_CATALOG, false],
  ['God of War Ragnarok/Deluxe (Steam) 🔵 CIS-KZ-UA', 'God of War', VARIANT_CATALOG, false],
  ['Half-Life: Alyx 💎 STEAM GIFT RU', 'Half-Life', VARIANT_CATALOG, false],

  // The base game's own listings must survive — they lack the extra word.
  ['Counter-Strike (Steam Gift RU)', 'Counter-Strike', VARIANT_CATALOG, true],
  ['Half-Life 2 STEAM KEY GLOBAL', 'Half-Life 2', VARIANT_CATALOG, true],
  ['ELDEN RING: DELUXE EDITION 🌍GLOBAL', 'ELDEN RING', VARIANT_CATALOG, true],
  ['God of War (Steam Gift RU) AUTO', 'God of War', VARIANT_CATALOG, true],
  // The specific game's own page keeps its own listings: nothing in the catalog
  // out-specifies "Counter-Strike: Source", so it survives on its own page.
  ['Counter-Strike: Source | Steam Gift | Автодоставка', 'Counter-Strike: Source', VARIANT_CATALOG, true],
  // Without the catalog there's nothing to out-specify against, so the rule
  // can't fire — it degrades to a pass like every other catalog-backed rule.
  ['Counter-Strike: Source · Steam', 'Counter-Strike', [], true],
];

// Payday cosmetics and Epic listings that used to lead the ranking.
const paydayLeaks: [string, string, boolean][] = [
  // A mask is a cosmetic DLC; PAYDAY 2 has more DLC than Steam's list returns,
  // so the word has to catch it. This one led Steam Keys at 9 ₽.
  ['PAYDAY 2:F*ck Cancer - Big Mike Mask (STEAM KEY/GLOBAL)', 'PAYDAY 2', false],
  ['PAYDAY 2 Lycanwulf and The One Below Mask steam key💳0%', 'PAYDAY 2', false],
  // Epic Games Store, not Steam.
  ['PayDay 2 (EGS)', 'PAYDAY 2', false],
  // The base game itself stays.
  ['PAYDAY 2 · Steam · Регион на выбор!', 'PAYDAY 2', true],
];

// ── GGSel's own category (its `search_title`) ───────────────────────────────
// Real values from the API. The category and the listing title disagree, and
// the category is right: GGSel files "Left 4 Dead 2 | Steam | Global" — a title
// with no hint of an account — under "оффлайн аккаунты Steam".
const ggselCategories: [string, string][] = [
  ['Left 4 Dead 2 ключи Steam', 'KEY_OR_GIFT'],
  ['Cyberpunk 2077 ключи и гифты Steam', 'KEY_OR_GIFT'],
  ['Left 4 Dead 2 оффлайн аккаунты Steam', 'ACCOUNT'],
  ['Portal 2 аккаунты Steam', 'ACCOUNT'],
  ['Hades аренда аккаунтов Steam', 'ACCOUNT'],
  // Not the game, or not Steam.
  ['ELDEN RING DLC Steam', 'REJECT'],
  ['Rust Валюта', 'REJECT'],
  ['Cyberpunk 2077 ключи GOG Ultimate Edition', 'REJECT'],
  ['Cyberpunk 2077 ключи Xbox', 'REJECT'],
  ['Among Us аккаунты iOS и Android', 'REJECT'],
  ['Elden Ring аккаунты PlayStation', 'REJECT'],
];

// ── Which regions a listing actually covers ─────────────────────────────────
// Real titles. The old rule returned RU for anything it didn't recognise, so a
// Kazakh/Ukrainian key led the Russian page at 30 ₽ while keys that work in
// Russia start at 200.
const regions: [string, string][] = [
  // Explicitly not Russia — the bug this fixes.
  ['Max Payne 2: The Fall of Max Payne⚡️•KZ/UA🎁STEAM AUTO', 'KZ,UA'],
  ['Arma 3 - Steam KZ / UA', 'KZ,UA'],
  ['EA SPORTS FC™ 25 | STEAM GIFT China - Китай', 'CN'],
  ['Terraria - STEAM Gift 🚚Instant delivery🚚 (For Turkey)', 'TR'],
  ['CIS (NO RU) | HELLDIVERS 2 Steam Key', 'BY,KZ,UA'],

  // Belarus carved out alongside Russia — "кроме РФ+РБ" excludes both, so BY
  // must drop out of the CIS list too, not just RU.
  ['God of War (steam ключ, СНГ, кроме РФ+РБ) + ПОДАРОК', 'KZ,UA'],
  ['Hogwarts Legacy (Выбор Издания) | Steam Ключ СНГ (КРОМЕ РФ,РБ)', 'KZ,UA'],
  ['Marvel’s Spider-Man Remastered (steam ключ, СНГ, кроме РФ+РБ)', 'KZ,UA'],
  // …but "кроме РФ" alone must not touch Belarus.
  ['Fallout 4 Steam Ключ СНГ кроме РФ', 'BY,KZ,UA'],

  // Global, in every spelling sellers use. The old rule only knew "worldwide",
  // so these were filed as Russian.
  ['Max Payne 2: The Fall of Max Payne / Steam AUTO / WORLD', 'GLOBAL'],
  ['Max Payne 2: The Fall of Max Payne / Steam АВТО / МИР', 'GLOBAL'],
  ['Portal 2 ✅ STEAM KEY GLOBAL', 'GLOBAL'],
  ['Rust | Steam | Region Free', 'GLOBAL'],
  ['Palworld ROW AUTO', 'GLOBAL'],

  // Includes Russia.
  ['Portal 2 (Steam Gift RU)', 'RU'],
  ['🔥 Portal 2 | Steam RU+UA+KZ+CIS 🔥', 'BY,KZ,RU,UA'],
  ['Devil May Cry 5 + Vergil🔑Steam Key RU+CIS', 'BY,KZ,RU,UA'],

  // Says nothing — which is NOT the same as "Russia".
  ['Max Payne 2: The Fall of Max Payne СТИМ Steam Gift', 'UNKNOWN'],
  ['Dead by Daylight', 'UNKNOWN'],
];

// Does a listing reach the visitor? Unknown counts as yes — the title just
// didn't say, and hiding every unlabelled listing would empty the site.
const coverage: [string, string, boolean][] = [
  ['KZ,UA', 'RU', false],
  ['CN', 'RU', false],
  ['BY,KZ,UA', 'RU', false],
  ['GLOBAL', 'RU', true],
  ['UNKNOWN', 'RU', true],
  ['BY,KZ,RU,UA', 'RU', true],
  ['KZ,UA', 'KZ', true],
  // "Everywhere except Russia" — a real shape a code list can't express.
  ['GLOBAL!RU', 'RU', false],
  ['GLOBAL!RU', 'KZ', true],
];

// ── The seller's terms beat the title ───────────────────────────────────────
// Real listing: titled WORLD, 31 ₽, and its description refuses Russia. Keys
// that work in Russia start around 200 ₽, so this took the Best badge for
// precisely the reason it was useless.
const NO_RU_DESC =
  'Автоматическая доставка 24/7. Инструкция где проверить регион аккаунта. ' +
  'игра не отправляется на данные регионы🚫: россия. возможна отправка на следующие ' +
  'регионы: - беларусь - снг (азербайджан...)';
const regionsWithDesc: [string, string | null, string][] = [
  ['Max Payne 2: The Fall of Max Payne / Steam AUTO / WORLD', NO_RU_DESC, 'GLOBAL!RU'],
  // Same title, no such clause → still global.
  ['Max Payne 2: The Fall of Max Payne / Steam AUTO / WORLD', 'Моментальная доставка ключа.', 'GLOBAL'],
  // A description that merely mentions Russia must not exclude it.
  ['Portal 2 (Steam Gift RU)', 'Подарок для России и СНГ. Активация в Steam.', 'RU'],
  ['Portal 2 ✅ STEAM KEY GLOBAL', null, 'GLOBAL'],
];

console.log('region from description…');
for (const [title, desc, want] of regionsWithDesc) {
  check('classifyRegionWithDescription', classifyRegionWithDescription(title, desc), want, title);
}

console.log('region parsing…');
for (const [title, want] of regions) {
  check('classifyRegion', classifyRegion(title), want, title);
}
console.log('region coverage…');
for (const [region, country, want] of coverage) {
  check('regionCovers', regionCovers(region, country), want, `${region} → ${country}`);
}

console.log('ggsel category…');
for (const [searchTitle, want] of ggselCategories) {
  check('readCategory', readCategory(searchTitle)?.type ?? 'null', want, searchTitle);
}

console.log('relevance…');
for (const [listing, game, want] of relevance) {
  check('isRelevant', isRelevant(listing, game), want, `[${game}] ${listing}`);
}
console.log('named DLC via Steam list…');
for (const [listing, game, dlc, want] of namedDlc) {
  check('isRelevant+dlc', isRelevant(listing, game, dlc), want, `[${game}] ${listing}`);
}
console.log('two-game bundles…');
for (const [listing, game, others, want] of multiGame) {
  check('isRelevant+catalog', isRelevant(listing, game, [], others), want, `[${game}] ${listing}`);
}
console.log('more-specific variants…');
for (const [listing, game, others, want] of variants) {
  check('isRelevant+variant', isRelevant(listing, game, [], others), want, `[${game}] ${listing}`);
}
console.log('payday cosmetics / epic…');
for (const [listing, game, want] of paydayLeaks) {
  // Mirror the scrapers: a listing must be a Steam listing AND relevant.
  check('payday', isSteamListing(listing) && isRelevant(listing, game), want, listing);
}
console.log('type from title…');
for (const [listing, want] of types) {
  check('classifyType', classifyType(listing), want, listing);
}
console.log('type from description…');
for (const [title, desc, want] of descriptions) {
  check('classifyTypeWithDescription', classifyTypeWithDescription(title, desc), want, title);
}
console.log('platform from description…');
for (const [title, desc, want] of platforms) {
  check('isSteamListingWithDescription', isSteamListingWithDescription(title, desc), want, title);
}

const total =
  relevance.length +
  namedDlc.length +
  multiGame.length +
  variants.length +
  paydayLeaks.length +
  types.length +
  descriptions.length +
  platforms.length +
  ggselCategories.length +
  regions.length +
  regionsWithDesc.length +
  coverage.length;
if (failures) {
  console.log(`\n${failures}/${total} FAILED`);
  process.exit(1);
}
console.log(`\nAll ${total} relevance checks passed.`);
