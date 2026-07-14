/**
 * `Game.dlcNames` holds Steam's DLC names for a game as a JSON array — see
 * `enrich-games.ts`. Kept in its own module (free of Next-only APIs) so the
 * ts-node data scripts can use it as well as the app.
 */
export function parseDlcNames(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n): n is string => typeof n === 'string') : [];
  } catch {
    return [];
  }
}
