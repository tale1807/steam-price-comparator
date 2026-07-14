import { NextResponse } from 'next/server';
import { ensureGame } from '@/lib/games';

/**
 * Turn a Steam appId into a tracked game and hand back its slug. Called when the
 * user opens a search result, so only games someone actually looked at enter the
 * catalog.
 */
export async function POST(request: Request) {
  try {
    const { steamAppId, title } = await request.json();
    if (!Number.isInteger(steamAppId) || typeof title !== 'string' || !title.trim()) {
      return NextResponse.json({ error: 'steamAppId and title are required' }, { status: 400 });
    }

    const game = await ensureGame(steamAppId, title);
    return NextResponse.json({ slug: game.slug });
  } catch (error) {
    console.error('Resolve API error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
