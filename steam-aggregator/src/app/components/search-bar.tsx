"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Strings are passed in rather than read here: this is a client component, and
 * `t()` reads request headers on the server. Handing them down keeps one source
 * of translations instead of a second bundle shipped to the browser.
 */
export interface SearchStrings {
  placeholder: string;
  button: string;
  searching: string;
  loadingPrices: string;
  /** Contains `{query}`, replaced below. */
  noResults: string;
}

interface GameResult {
  steamAppId: number;
  title: string;
  headerImage: string | null;
}

const DEBOUNCE_MS = 300;
const MIN_QUERY = 2;

export function SearchBar({ strings }: { strings: SearchStrings }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GameResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [openingAppId, setOpeningAppId] = useState<number | null>(null);

  // Cancels the previous request when a new keystroke supersedes it. Without
  // this, a slow reply for "port" can land after the reply for "portal 2" and
  // overwrite the newer results with older ones.
  const inFlight = useRef<AbortController | null>(null);

  const runSearch = useCallback(async (term: string) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    setIsLoading(true);
    setHasSearched(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, {
        signal: controller.signal,
      });
      if (res.ok) setResults(await res.json());
    } catch (error) {
      // An aborted request isn't a failure — a newer one replaced it.
      if ((error as Error)?.name !== "AbortError") console.error("Failed to search", error);
      return; // leave isLoading to the request that superseded this one
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, []);

  // Search as you type, once typing pauses.
  useEffect(() => {
    const term = query.trim();
    if (term.length < MIN_QUERY) {
      inFlight.current?.abort();
      setResults([]);
      setHasSearched(false);
      setIsLoading(false);
      return;
    }
    const timer = setTimeout(() => runSearch(term), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  useEffect(() => () => inFlight.current?.abort(), []);

  // Enter still works, and skips the debounce.
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = query.trim();
    if (term.length >= MIN_QUERY) runSearch(term);
  };

  // A game enters our catalog only when someone opens it, so resolve the Steam
  // appId to a slug on click rather than linking straight to a page.
  const openGame = async (game: GameResult) => {
    setOpeningAppId(game.steamAppId);
    try {
      const res = await fetch("/api/games/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steamAppId: game.steamAppId, title: game.title }),
      });
      if (res.ok) {
        const { slug } = await res.json();
        router.push(`/game/${slug}`);
        return;
      }
    } catch (error) {
      console.error("Failed to open game", error);
    }
    setOpeningAppId(null);
  };

  return (
    <div className="w-full space-y-8">
      <div className="max-w-xl mx-auto w-full">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <Input
            type="text"
            placeholder={strings.placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1"
            autoComplete="off"
          />
          <Button type="submit" disabled={isLoading}>
            {isLoading ? strings.searching : <Search className="w-4 h-4 mr-2" />}
            {isLoading ? null : strings.button}
          </Button>
        </form>
      </div>

      {results.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 max-w-4xl mx-auto w-full">
          {results.map((game) => (
            <button
              key={game.steamAppId}
              type="button"
              onClick={() => openGame(game)}
              disabled={openingAppId !== null}
              className="text-left disabled:opacity-60"
            >
              <Card className="hover:border-primary/50 transition-colors cursor-pointer h-full overflow-hidden pt-0">
                {game.headerImage && (
                  <div className="aspect-[460/215] w-full overflow-hidden bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={game.headerImage}
                      alt={game.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg line-clamp-1">
                    {openingAppId === game.steamAppId ? strings.loadingPrices : game.title}
                  </CardTitle>
                </CardHeader>
              </Card>
            </button>
          ))}
        </div>
      )}

      {results.length === 0 && !isLoading && hasSearched && query.trim().length >= MIN_QUERY && (
        <div className="text-center text-muted-foreground mt-10">
          {strings.noResults.replace("{query}", query)}
        </div>
      )}
    </div>
  );
}
