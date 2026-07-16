import axios from 'axios';
import { prisma } from '../lib/db/prisma';

/**
 * Seeds the Game catalog with popular Steam titles so the app has more than a
 * couple of games to compare. We use a curated list of well-known paid games
 * (the ones resellers actually stock) rather than Steam's volatile "featured"
 * lists, which are full of hardware promos and obscure new indie releases.
 *
 * The list below was generated from SteamSpy's most-played-in-2-weeks chart,
 * then filtered against Steam's appdetails to paid `type: "game"` entries —
 * free-to-play titles are dropped because resellers have nothing to sell for
 * them. Regenerate it the same way when it goes stale; `fetchName` re-checks
 * each id at run time anyway.
 *
 * Only the appId + canonical name/slug are written here; artwork, description,
 * and RU availability/price are filled in afterwards by `enrich-games.ts`.
 */

const POPULAR_APP_IDS = [
  251570, // 7 Days to Die
  945360, // Among Us
  346110, // ARK: Survival Evolved
  107410, // Arma 3
  1086940, // Baldur's Gate 3
  1517290, // Battlefield™ 2042
  1238810, // Battlefield™ V
  2358720, // Black Myth: Wukong
  49520, // Borderlands 2
  1938090, // Call of Duty®
  255710, // Cities: Skylines
  10, // Counter-Strike
  100, // Counter-Strike: Condition Zero
  240, // Counter-Strike: Source
  1116170, // CyberCorp
  1091500, // Cyberpunk 2077
  374320, // DARK SOULS™ III
  221100, // DayZ
  381210, // Dead by Daylight
  1850570, // DEATH STRANDING DIRECTOR'S CUT
  1222140, // Detroit: Become Human
  601150, // Devil May Cry 5
  322330, // Don't Starve Together
  2669320, // EA SPORTS FC™ 25
  1811260, // EA SPORTS™ FIFA 23
  1245620, // ELDEN RING
  2622380, // ELDEN RING NIGHTREIGN
  227300, // Euro Truck Simulator 2
  1097150, // Fall Guys
  377160, // Fallout 4
  1551360, // Forza Horizon 5
  4000, // Garry's Mod
  2215430, // Ghost of Tsushima DIRECTOR'S CUT
  1593500, // God of War
  2322010, // God of War Ragnarök
  901583, // Grand Theft Auto IV: Complete Edition
  3240220, // Grand Theft Auto V Enhanced
  271590, // Grand Theft Auto V Legacy
  219990, // Grim Dawn
  1145360, // Hades
  70, // Half-Life
  220, // Half-Life 2
  320, // Half-Life 2: Deathmatch
  340, // Half-Life 2: Lost Coast
  546560, // Half-Life: Alyx
  553850, // HELLDIVERS™ 2
  990080, // Hogwarts Legacy
  367520, // Hollow Knight
  1030300, // Hollow Knight: Silksong
  1151640, // Horizon Zero Dawn™ Complete Edition
  477160, // Human Fall Flat
  594650, // Hunt: Showdown 1896
  899770, // Last Epoch
  550, // Left 4 Dead 2
  1966720, // Lethal Company
  1030840, // Mafia: Definitive Edition
  1817070, // Marvel’s Spider-Man Remastered
  1817190, // Marvel’s Spider-Man: Miles Morales
  2246340, // Monster Hunter Wilds
  582010, // Monster Hunter: World
  261550, // Mount & Blade II: Bannerlord
  1089350, // NBA 2K20
  1063730, // New World: Aeternum
  275850, // No Man's Sky
  1623730, // Palworld
  2694490, // Path of Exile 2
  218620, // PAYDAY 2
  739630, // Phasmophobia
  400, // Portal
  108600, // Project Zomboid
  3241660, // R.E.P.O.
  648800, // Raft
  1174180, // Red Dead Redemption 2
  2050650, // Resident Evil 4
  632360, // Risk of Rain 2
  252950, // Rocket League®
  252490, // Rust
  526870, // Satisfactory
  3164500, // Schedule I
  814380, // Sekiro™: Shadows Die Twice - GOTY Edition
  8930, // Sid Meier's Civilization® V
  289070, // Sid Meier’s Civilization® VI
  2138710, // Sifu
  2124490, // SILENT HILL 2
  1326470, // Sons Of The Forest
  413150, // Stardew Valley
  105600, // Terraria
  242760, // The Forest
  1888930, // The Last of Us™ Part I
  292030, // The Witcher 3: Wild Hunt
  892970, // Valheim
  431960, // Wallpaper Engine
  291480, // Warface: Clutch
  2186680, // Warhammer 40,000: Rogue Trader
];

function slugify(name: string): string {
  return name
    // Fold diacritics first so "Ragnarök" slugs to "ragnarok", not "ragnar-k".
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’:]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchName(appId: number): Promise<string | null> {
  try {
    const res = await axios.get(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&l=en&filters=basic`,
      { timeout: 15000 }
    );
    const app = res.data?.[appId.toString()];
    if (!app?.success || !app.data?.name) return null;
    if (app.data.type && app.data.type !== 'game') return null; // skip DLC/hardware/etc.
    return app.data.name as string;
  } catch {
    return null;
  }
}

export async function discoverGames(): Promise<number> {
  console.log(`Discovering ${POPULAR_APP_IDS.length} popular games from Steam...`);
  let created = 0;

  for (const appId of POPULAR_APP_IDS) {
    const name = await fetchName(appId);
    if (!name) {
      console.warn(`  ✗ ${appId}: skipped (not a game / fetch failed)`);
      continue;
    }
    let slug = slugify(name);
    // Guard against slug collisions across different appIds.
    const clash = await prisma.game.findFirst({ where: { slug, steamAppId: { not: appId } } });
    if (clash) slug = `${slug}-${appId}`;

    await prisma.game.upsert({
      where: { steamAppId: appId },
      update: { title: name },
      create: { steamAppId: appId, title: name, slug },
    });
    created++;
    console.log(`  ✓ ${name} (${appId})`);
  }

  console.log(`Discovery complete: ${created} games in catalog.`);
  return created;
}

if (require.main === module) {
  discoverGames().finally(() => prisma.$disconnect());
}
