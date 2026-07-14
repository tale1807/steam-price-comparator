import { prisma } from "@/lib/db/prisma";
import { getRegion } from "@/lib/region";
import { getRubRates, formatPrice } from "@/lib/currency";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "All Games - SteamPricesRU",
  description: "Browse every game we track, with the cheapest reseller price in your region.",
};

const PER_PAGE = 24;

function pageHref(q: string, page: number): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  params.set("page", String(page));
  return `/games?${params}`;
}

export default async function GamesPage({
  searchParams,
}: {
  searchParams: { q?: string; page?: string };
}) {
  const region = getRegion();
  const q = searchParams.q?.trim() ?? "";
  const page = Math.max(1, Number(searchParams.page) || 1);

  const where = q ? { title: { contains: q } } : {};

  const [total, games] = await Promise.all([
    prisma.game.count({ where }),
    prisma.game.findMany({
      where,
      orderBy: { title: "asc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
    }),
  ]);

  // Cheapest live offer per game and per type, limited to stores that serve this
  // region. Split by type on purpose: an account rental is temporary shared
  // access, so pricing it against a key you own forever isn't a comparison —
  // and rentals are cheaper almost every time, so a single "from" number would
  // be a rental for most games.
  // Ranked on priceRub, the RUB-normalised column: stores don't all price in the
  // same currency, so comparing raw `currentPrice` across them is meaningless.
  const cheapest = await prisma.offer.findMany({
    where: {
      gameId: { in: games.map((g) => g.id) },
      isAvailable: true,
      store: { name: { in: region.stores } },
    },
    select: { gameId: true, type: true, currentPrice: true, currency: true, priceRub: true },
    orderBy: { priceRub: "asc" },
  });

  type Cheapest = { amount: number; currency: string };
  const ownPrice = new Map<string, Cheapest>();
  const rentPrice = new Map<string, Cheapest>();
  for (const row of cheapest) {
    // Ordered by priceRub, so the first of each kind is the cheapest.
    const target = row.type === "ACCOUNT" ? rentPrice : ownPrice;
    if (!target.has(row.gameId)) {
      target.set(row.gameId, { amount: row.currentPrice, currency: row.currency });
    }
  }

  const rates = await getRubRates();
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="space-y-8 mt-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">All Games</h1>
        <p className="text-muted-foreground">
          {total} {total === 1 ? "game" : "games"} tracked, priced for {region.flag} {region.label}.
          &ldquo;To own&rdquo; is the cheapest key or gift; renting an account is cheaper but only
          gives you temporary access to a shared account. Can&apos;t find a game?{" "}
          <Link href="/" className="underline underline-offset-4 hover:text-foreground">
            Search any Steam game
          </Link>{" "}
          and we&apos;ll add it.
        </p>
      </div>

      <form action="/games" className="flex gap-2 max-w-md">
        <Input name="q" defaultValue={q} placeholder="Filter tracked games..." className="flex-1" />
        <Button type="submit">Filter</Button>
      </form>

      {games.length === 0 ? (
        <div className="text-center text-muted-foreground py-12">
          {q ? (
            <>
              No tracked game matches &quot;{q}&quot;.{" "}
              <Link href="/" className="underline underline-offset-4">
                Search Steam
              </Link>{" "}
              to add it.
            </>
          ) : (
            "No games tracked yet."
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((game) => {
            const own = ownPrice.get(game.id);
            const rent = rentPrice.get(game.id);
            return (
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
                  <CardHeader className="pb-4 space-y-1">
                    <CardTitle className="text-base line-clamp-1">{game.title}</CardTitle>
                    <div className="text-sm space-y-0.5">
                      {own != null ? (
                        <div>
                          <span className="font-semibold text-green-500">
                            from {formatPrice(own.amount, own.currency, region.currency, rates)}
                          </span>
                          <span className="text-muted-foreground"> to own</span>
                        </div>
                      ) : rent == null ? (
                        <div className="text-muted-foreground">No prices yet</div>
                      ) : (
                        <div className="text-muted-foreground">No keys or gifts</div>
                      )}
                      {rent != null && (
                        <div className="text-muted-foreground">
                          or rent an account from{" "}
                          {formatPrice(rent.amount, rent.currency, region.currency, rates)}
                        </div>
                      )}
                    </div>
                  </CardHeader>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-4">
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={pageHref(q, page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              Previous
            </Button>
          )}
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Button asChild variant="outline">
              <Link href={pageHref(q, page + 1)}>Next</Link>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              Next
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
