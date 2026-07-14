import { NextResponse } from 'next/server';
import { searchSteamGames } from '@/lib/steam-search';
import { ensureGame } from '@/lib/games';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  try {
    // Search the whole Steam store (any game), then make sure each result exists
    // in our DB so the game page can resolve it by slug and scrape on demand.
    const steamResults = await searchSteamGames(query);
    const games = await Promise.all(
      steamResults.slice(0, 12).map((r) => ensureGame(r.appId, r.name))
    );

    return NextResponse.json(
      games.map((g) => ({
        id: g.id,
        slug: g.slug,
        title: g.title,
        steamAppId: g.steamAppId,
        headerImage: g.headerImage,
      }))
    );
  } catch (error) {
    console.error('Search API error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
