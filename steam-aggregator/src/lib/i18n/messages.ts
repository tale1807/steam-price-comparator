/**
 * Every string the interface shows, in each language it shows it in.
 *
 * Russian is not a translation of the English here — it's the primary language.
 * Nearly every visitor is in Russia, and English is the fallback for the rest.
 *
 * Kept as TypeScript rather than JSON so `ru` must satisfy the shape of `en`:
 * a missing or misspelled key fails `npm run typecheck` instead of rendering
 * `undefined` at someone. Strings with values are functions for the same
 * reason — the compiler checks the arguments.
 *
 * Russian plurals are not English plurals. "1 предложение, 2 предложения,
 * 5 предложений" needs three forms where English needs two, so anything
 * counted goes through `plural` below rather than a `n === 1` ternary.
 */

/**
 * A region's name in the cases the copy needs. Russian nouns decline, so
 * "Россия" is only correct standing alone: it's "для России" (genitive) and
 * "в России" (prepositional). Passing a single label and interpolating it gave
 * "для 🇷🇺 Россия", which reads exactly as machine-translated as it is.
 *
 * English fills all three with the same word, which is what English does.
 */
export interface RegionName {
  flag: string;
  /** Россия — standing alone. */
  nom: string;
  /** России — after "для", "нет". */
  gen: string;
  /** России / Казахстане — after "в". */
  prep: string;
}

/** one / few / many, chosen by Russian's rules. */
function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const en = {
  siteName: 'SteamPrices',
  nav: {
    allGames: 'All games',
    backToSearch: 'Back to Search',
  },
  header: {
    region: 'Region',
    regionAria: 'Select your region',
    language: 'Language',
    languageAria: 'Select language',
  },
  footer: (year: number) => `© ${year} SteamPrices — MVP`,

  home: {
    metaTitle: 'Steam Game Prices — Find the Best Deals',
    metaDescription:
      'Compare Steam keys, gifts and account rentals across Plati, Steambuy, Steampay and GGSel — plus the official Steam price for your region.',
    heading: 'Find the Best Price for Steam Games',
    subheading:
      'Search any Steam game and compare keys, gifts and account rentals across resellers in your region — plus the official Steam price.',
    hotDeals: '🔥 Biggest Savings vs Steam',
    hotDealsBlurb: (r: RegionName) =>
      `Cheapest key or gift for ${r.flag} ${r.nom}, against the official Steam price.`,
    onSteam: 'on Steam',
  },

  search: {
    placeholder: 'Search any Steam game (e.g. Portal 2, Elden Ring)...',
    button: 'Search',
    searching: 'Searching...',
    loadingPrices: 'Loading prices...',
    // A template, not a function: SearchBar is a client component, and React
    // cannot serialise a function across that boundary. `{query}` is filled in
    // on the client.
    noResults: 'No games found on Steam for “{query}”. Try a different title.',
  },

  allGames: {
    metaTitle: 'All Games — SteamPrices',
    metaDescription: 'Browse every game we track, with the cheapest reseller price in your region.',
    heading: 'All Games',
    blurb: (count: number, r: RegionName) =>
      `${count} games tracked, priced for ${r.flag} ${r.nom}. “To own” is the cheapest key or gift; renting an account is cheaper but only gives you temporary access to a shared account.`,
    cantFind: 'Can’t find a game?',
    searchAny: 'Search any Steam game',
    andWeAdd: 'and we’ll add it.',
    filterPlaceholder: 'Filter tracked games...',
    filterButton: 'Filter',
    none: 'No games tracked yet.',
    noPrices: 'No prices yet',
    noKeysOrGifts: 'No keys or gifts',
    toOwn: (price: string) => `from ${price} to own`,
    orRent: (price: string) => `or rent an account from ${price}`,
    previous: 'Previous',
    next: 'Next',
    pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  },

  game: {
    metaTitle: (title: string) => `${title} - Best Price`,
    availableOnSteam: (flag: string, code: string) => `Available on Steam ${flag} ${code}`,
    notOnSteam: (flag: string, code: string) => `Not sold on Steam ${flag} ${code}`,
    appId: (id: number) => `App ID: ${id}`,
    officialStore: (flag: string, code: string) => `Official Steam Store (${flag} ${code})`,
    viewOnSteam: 'View on Steam',
    comparison: 'Best Deals & Price Comparison',
    showingFor: (r: RegionName) => `Showing resellers for ${r.flag} ${r.nom}`,
    checkedAt: (age: string) => `Prices checked ${age}.`,
    hiddenByRegion: (n: number, r: RegionName) =>
      `${n} listing${n === 1 ? '' : 's'} hidden: the seller states regions that don’t include ${r.flag} ${r.nom}.`,
    noStores: (r: RegionName) =>
      `No partner resellers are configured for ${r.flag} ${r.nom} yet — only the official Steam price is shown. Switch region in the header to compare reseller prices.`,
    verifyingDlcTitle: 'Checking this game’s add-ons…',
    verifyingDlcBody:
      'We’re asking Steam which listings are DLC rather than the game itself, so we don’t show you an add-on at the price of the full game. This only happens the first time someone looks a game up. Refresh in a moment.',
    sections: {
      keys: 'Steam Keys',
      keysBlurb: 'A key you activate on your own Steam account. The game stays yours.',
      gifts: 'Steam Gifts',
      giftsBlurb: 'Sent as a Steam gift that you accept. The game stays yours.',
      accounts: 'Accounts & Rentals',
      accountsBlurb:
        'Temporary access to a shared account. Much cheaper, but you don’t own the game and can lose access — check the seller’s terms.',
    },
    table: { store: 'Store', listing: 'Listing', region: 'Region', price: 'Price', buy: 'Buy' },
    best: 'Best',
    noneOfType: 'No steam keys found for this game in your region.',
    regionUnknown: '—',
    regionGlobal: 'Global',
    priceContext: (typical: string, lowest: string) => `typically ${typical}, lowest ${lowest}`,
    sources: (r: RegionName) => `Local resellers in ${r.flag} ${r.nom}`,
    sourcesBlurb:
      'Stores that serve your region — each sells Steam keys, gifts and accounts. Live prices above come from the ones marked “compared”.',
    compared: 'compared',
  },

  age: {
    justNow: 'just now',
    minutes: (n: number) => `${n} min ago`,
    hours: (n: number) => `${n} hour${n === 1 ? '' : 's'} ago`,
    days: (n: number) => `${n} day${n === 1 ? '' : 's'} ago`,
  },

  regions: {
    RU: 'Russia',
    BY: 'Belarus',
    KZ: 'Kazakhstan',
    UA: 'Ukraine',
    US: 'United States',
  } as Record<string, string>,
  // English doesn't decline, so every case is the same word.
  regionsGen: {} as Record<string, string>,
  regionsPrep: {} as Record<string, string>,
};

/** The shape every language must provide. */
export type Messages = typeof en;

const ru: Messages = {
  siteName: 'SteamPrices',
  nav: {
    allGames: 'Все игры',
    backToSearch: 'Назад к поиску',
  },
  header: {
    region: 'Регион',
    regionAria: 'Выберите регион',
    language: 'Язык',
    languageAria: 'Выберите язык',
  },
  footer: (year: number) => `© ${year} SteamPrices — MVP`,

  home: {
    metaTitle: 'Цены на игры Steam — лучшие предложения',
    metaDescription:
      'Сравните ключи, подарки и аренду аккаунтов Steam на Plati, Steambuy, Steampay и GGSel — вместе с официальной ценой Steam для вашего региона.',
    heading: 'Найдите лучшую цену на игры Steam',
    subheading:
      'Найдите любую игру Steam и сравните ключи, подарки и аренду аккаунтов у продавцов вашего региона — вместе с официальной ценой Steam.',
    hotDeals: '🔥 Самая большая выгода против Steam',
    hotDealsBlurb: (r: RegionName) =>
      `Самый дешёвый ключ или подарок для ${r.flag} ${r.gen} по сравнению с официальной ценой Steam.`,
    onSteam: 'в Steam',
  },

  search: {
    placeholder: 'Найдите любую игру Steam (например, Portal 2, Elden Ring)...',
    button: 'Найти',
    searching: 'Ищем...',
    loadingPrices: 'Загружаем цены...',
    noResults: 'В Steam ничего не найдено по запросу «{query}». Попробуйте другое название.',
  },

  allGames: {
    metaTitle: 'Все игры — SteamPrices',
    metaDescription:
      'Все игры, которые мы отслеживаем, с самой низкой ценой у продавцов вашего региона.',
    heading: 'Все игры',
    blurb: (count: number, r: RegionName) =>
      `${count} ${plural(count, 'игра отслеживается', 'игры отслеживается', 'игр отслеживается')}, цены для ${r.flag} ${r.gen}. «Купить» — самый дешёвый ключ или подарок; аренда аккаунта дешевле, но даёт лишь временный доступ к общему аккаунту.`,
    cantFind: 'Не нашли игру?',
    searchAny: 'Найдите любую игру Steam',
    andWeAdd: '— и мы её добавим.',
    filterPlaceholder: 'Фильтр по названию...',
    filterButton: 'Фильтр',
    none: 'Пока нет отслеживаемых игр.',
    noPrices: 'Цен пока нет',
    noKeysOrGifts: 'Нет ключей и подарков',
    toOwn: (price: string) => `от ${price} купить`,
    orRent: (price: string) => `или аренда аккаунта от ${price}`,
    previous: 'Назад',
    next: 'Вперёд',
    pageOf: (page: number, total: number) => `Страница ${page} из ${total}`,
  },

  game: {
    metaTitle: (title: string) => `${title} — лучшая цена`,
    availableOnSteam: (flag: string, code: string) => `Продаётся в Steam ${flag} ${code}`,
    notOnSteam: (flag: string, code: string) => `Не продаётся в Steam ${flag} ${code}`,
    appId: (id: number) => `App ID: ${id}`,
    officialStore: (flag: string, code: string) => `Официальный магазин Steam (${flag} ${code})`,
    viewOnSteam: 'Открыть в Steam',
    comparison: 'Лучшие предложения и сравнение цен',
    showingFor: (r: RegionName) => `Продавцы для ${r.flag} ${r.gen}`,
    checkedAt: (age: string) => `Цены проверены ${age}.`,
    hiddenByRegion: (n: number, r: RegionName) =>
      `${n} ${plural(n, 'предложение скрыто', 'предложения скрыто', 'предложений скрыто')}: продавец указал регионы, среди которых нет ${r.flag} ${r.gen}.`,
    noStores: (r: RegionName) =>
      `Для ${r.flag} ${r.gen} пока нет подключённых продавцов — показана только официальная цена Steam. Смените регион в шапке, чтобы сравнить цены продавцов.`,
    verifyingDlcTitle: 'Проверяем дополнения к игре…',
    verifyingDlcBody:
      'Мы спрашиваем у Steam, какие предложения являются дополнениями, а не самой игрой, чтобы не показать вам DLC по цене полной игры. Так бывает только при первом просмотре игры. Обновите страницу через минуту.',
    sections: {
      keys: 'Ключи Steam',
      keysBlurb: 'Ключ, который вы активируете на своём аккаунте Steam. Игра остаётся вашей.',
      gifts: 'Подарки Steam',
      giftsBlurb: 'Приходит подарком в Steam, который вы принимаете. Игра остаётся вашей.',
      accounts: 'Аккаунты и аренда',
      accountsBlurb:
        'Временный доступ к общему аккаунту. Намного дешевле, но игра вам не принадлежит и доступ можно потерять — читайте условия продавца.',
    },
    table: {
      store: 'Магазин',
      listing: 'Предложение',
      region: 'Регион',
      price: 'Цена',
      buy: 'Купить',
    },
    best: 'Лучшая',
    noneOfType: 'Ключей Steam для вашего региона не найдено.',
    regionUnknown: '—',
    regionGlobal: 'Весь мир',
    priceContext: (typical: string, lowest: string) => `обычно ${typical}, минимум ${lowest}`,
    sources: (r: RegionName) => `Продавцы в ${r.flag} ${r.prep}`,
    sourcesBlurb:
      'Магазины, работающие с вашим регионом — каждый продаёт ключи, подарки и аккаунты Steam. Цены выше собраны с тех, что отмечены «сравниваем».',
    compared: 'сравниваем',
  },

  age: {
    justNow: 'только что',
    minutes: (n: number) => `${n} ${plural(n, 'минуту', 'минуты', 'минут')} назад`,
    hours: (n: number) => `${n} ${plural(n, 'час', 'часа', 'часов')} назад`,
    days: (n: number) => `${n} ${plural(n, 'день', 'дня', 'дней')} назад`,
  },

  regions: {
    RU: 'Россия',
    BY: 'Беларусь',
    KZ: 'Казахстан',
    UA: 'Украина',
    US: 'США',
  },
  // "для России", "нет Казахстана".
  regionsGen: {
    RU: 'России',
    BY: 'Беларуси',
    KZ: 'Казахстана',
    UA: 'Украины',
    US: 'США',
  },
  // "в России", "в Казахстане".
  regionsPrep: {
    RU: 'России',
    BY: 'Беларуси',
    KZ: 'Казахстане',
    UA: 'Украине',
    US: 'США',
  },
};

export const messages = { en, ru };
export type Locale = keyof typeof messages;
