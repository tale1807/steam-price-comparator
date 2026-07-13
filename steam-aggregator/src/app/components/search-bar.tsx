"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

interface GameResult {
  id: string;
  slug: string;
  title: string;
  isAvailableInRu: boolean;
  headerImage: string | null;
}

export function SearchBar() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GameResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setIsLoading(true);
    setHasSearched(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data = await res.json();
        setResults(data);
      }
    } catch (error) {
      console.error("Failed to search", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full space-y-8">
      <div className="max-w-xl mx-auto w-full">
        <form onSubmit={handleSearch} className="flex gap-2">
          <Input
            type="text"
            placeholder="Search for a game (e.g. Helldivers 2)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1"
          />
          <Button type="submit" disabled={isLoading}>
            {isLoading ? "Searching..." : <Search className="w-4 h-4 mr-2" />}
            Search
          </Button>
        </form>
      </div>

      {results.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 max-w-4xl mx-auto w-full">
          {results.map((game) => (
            <Link key={game.id} href={`/game/${game.slug}`}>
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
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg line-clamp-1">{game.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  {game.isAvailableInRu ? (
                    <Badge variant="default" className="bg-green-600 hover:bg-green-700">Available in RU</Badge>
                  ) : (
                    <Badge variant="destructive">Region Locked</Badge>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {results.length === 0 && !isLoading && hasSearched && query && (
        <div className="text-center text-muted-foreground mt-10">
          No games found. Try searching for &quot;Helldivers 2&quot; or &quot;Cyberpunk 2077&quot;
        </div>
      )}
    </div>
  );
}
