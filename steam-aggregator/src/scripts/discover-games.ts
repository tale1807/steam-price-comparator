import axios from 'axios';
import { prisma } from '../lib/db/prisma';

/**
 * Seeds the Game catalog with popular Steam titles so the app has more than a
 * couple of games to compare. We use a curated list of well-known paid games
 * (the ones resellers actually stock) rather than Steam's volatile "featured"
 * lists, which are full of hardware promos and obscure new indie releases.
 *
 * Only the appId + canonical name/slug are written here; artwork, description,
 * and RU availability/price are filled in afterwards by `enrich-games.ts`.
 */

const POPULAR_APP_IDS = [
  1091500, // Cyberpunk 2077
  553850,  // HELLDIVERS 2
  1245620, // ELDEN RING
  1086940, // Baldur's Gate 3
  1174180, // Red Dead Redemption 2
  292030,  // The Witcher 3: Wild Hunt
  3240220, // Grand Theft Auto V Enhanced
  990080,  // Hogwarts Legacy
  1593500, // God of War
  1623730, // Palworld
  2358720, // Black Myth: Wukong
  413150,  // Stardew Valley
  1326470, // Sons Of The Forest
  582010,  // Monster Hunter: World
  2050650, // Resident Evil 4
  814380,  // Sekiro: Shadows Die Twice
  374320,  // DARK SOULS III
  1888930, // The Last of Us Part I
  1817070, // Marvel's Spider-Man Remastered
  1551360, // Forza Horizon 5
  1151640, // Horizon Zero Dawn Complete Edition
  1222140, // Detroit: Become Human
  1850570, // DEATH STRANDING DIRECTOR'S CUT
  2215430, // Ghost of Tsushima DIRECTOR'S CUT
  2124490, // SILENT HILL 2
  1145360, // Hades
  367520,  // Hollow Knight
  275850,  // No Man's Sky
  2669320, // EA SPORTS FC 25
  601150,  // Devil May Cry 5
  1817190, // Marvel's Spider-Man: Miles Morales
  1085660, // Destiny 2
  1030840, // Mafia: Definitive Edition
  1938090, // Call of Duty
  2138710, // Sea of Thieves
];

function slugify(name: string): string {
  return name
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
