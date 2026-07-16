import { prisma } from "@/lib/db/prisma";
import { getRegion } from "@/lib/region";
import { getRubRates, formatPrice } from "@/lib/currency";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { Metadata } from "next";
import { t, regionName } from "@/lib/i18n";

export function generateMetadata(): Metadata {
  const m = t();
  return { title: m.allGames.metaTitle, description: m.allGames.metaDescription };
}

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
  const m = t();
  const rName = regionName(region);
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
        <h1 className="text-3xl font-bold tracking-tight">{m.allGames.heading}</h1>
        <p className="text-muted-foreground">
          {m.allGames.blurb(total, rName)} {m.allGames.cantFind}{" "}
          <Link href="/" className="underline underline-offset-4 hover:text-foreground">
            {m.allGames.searchAny}
          </Link>{" "}
          {m.allGames.andWeAdd}
        </p>
      </div>

      <form action="/games" className="flex gap-2 max-w-md">
        <Input name="q" defaultValue={q} placeholder={m.allGames.filterPlaceholder} className="flex-1" />
        <Button type="submit">{m.allGames.filterButton}</Button>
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
            m.allGames.none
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
                            {m.allGames.toOwn(
                              formatPrice(own.amount, own.currency, region.currency, rates)
                            )}
                          </span>
                        </div>
                      ) : rent == null ? (
                        <div className="text-muted-foreground">{m.allGames.noPrices}</div>
                      ) : (
                        <div className="text-muted-foreground">{m.allGames.noKeysOrGifts}</div>
                      )}
                      {rent != null && (
                        <div className="text-muted-foreground">
                          {m.allGames.orRent(
                            formatPrice(rent.amount, rent.currency, region.currency, rates)
                          )}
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
              <Link href={pageHref(q, page - 1)}>{m.allGames.previous}</Link>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              {m.allGames.previous}
            </Button>
          )}
          <span className="text-sm text-muted-foreground">
            {m.allGames.pageOf(page, totalPages)}
          </span>
          {page < totalPages ? (
            <Button asChild variant="outline">
              <Link href={pageHref(q, page + 1)}>{m.allGames.next}</Link>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              {m.allGames.next}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
