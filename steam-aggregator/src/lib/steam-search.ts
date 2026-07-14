export interface SteamSearchResult {
  appId: number;
  name: string;
  image?: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Search the entire Steam store for a term (not just games already in our DB).
 * Uses Steam's public storesearch endpoint. Cached for an hour per term.
 */
export async function searchSteamGames(term: string): Promise<SteamSearchResult[]> {
  try {
    const res = await fetch(
      `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&cc=us&l=en`,
      { headers: { 'User-Agent': UA, Accept: 'application/json' }, next: { revalidate: 3600 } }
    );
    if (!res.ok) return [];
    const json = await res.json();
    return (json?.items ?? [])
      .filter((i: any) => i.type === 'app' && i.id)
      .map((i: any) => ({ appId: i.id as number, name: i.name as string, image: i.tiny_image as string }));
  } catch {
    return [];
  }
}
