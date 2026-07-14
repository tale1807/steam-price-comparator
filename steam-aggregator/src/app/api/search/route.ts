import { NextResponse } from 'next/server';
import { searchSteamGames } from '@/lib/steam-search';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  try {
    // Search the whole Steam store (any game). Results are NOT written to the DB:
    // a game only becomes tracked once the user opens it (see /api/games/resolve),
    // which keeps the tracked catalog free of search noise.
    const steamResults = await searchSteamGames(query);
    return NextResponse.json(
      steamResults.slice(0, 12).map((r) => ({
        steamAppId: r.appId,
        title: r.name,
        headerImage: `https://cdn.steamstatic.com/steam/apps/${r.appId}/header.jpg`,
      }))
    );
  } catch (error) {
    console.error('Search API error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
