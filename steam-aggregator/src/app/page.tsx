import { SearchBar } from "./components/search-bar";
import { prisma } from "@/lib/db/prisma";
import { getRegion } from "@/lib/region";
import { getRubRates, formatRegionalPrice } from "@/lib/currency";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Steam Game Prices RU - Find the Best Deals",
  description: "Compare prices across Plati, Steambuy, Kupikod, and official Steam (if available in RU).",
};

export default async function Home() {
  const region = getRegion();
  const rates = await getRubRates();

  // Fetch games with the biggest discounts, only from stores available in the
  // visitor's region.
  const hotDeals = await prisma.offer.findMany({
    where: {
      discountPercent: {
        gt: 0,
      },
      isAvailable: true,
      store: { name: { in: region.stores } },
    },
    include: {
      game: true,
      store: true,
    },
    orderBy: {
      discountPercent: 'desc',
    },
    take: 6,
    distinct: ['gameId'], // Only show one deal per game
  });

  return (
    <div className="flex flex-col gap-12 mt-10">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-extrabold tracking-tight lg:text-5xl">
          Find the Best Price for Steam Games
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          Search any Steam game and compare keys, gifts and account rentals across resellers in your region — plus the official Steam price.
        </p>
      </div>

      <SearchBar />

      {hotDeals.length > 0 && (
        <div className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight border-b pb-2">🔥 Trending Hot Deals</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 max-w-5xl mx-auto w-full">
            {hotDeals.map((offer) => (
              <Link key={offer.id} href={`/game/${offer.game.slug}`}>
                <Card className="hover:border-primary/50 transition-colors cursor-pointer h-full flex flex-col overflow-hidden pt-0">
                  {offer.game.headerImage && (
                    <div className="aspect-[460/215] w-full overflow-hidden bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={offer.game.headerImage}
                        alt={offer.game.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg line-clamp-1">{offer.game.title}</CardTitle>
                    <div className="text-sm text-muted-foreground">{offer.store.name} - {offer.region}</div>
                  </CardHeader>
                  <CardContent className="mt-auto pt-4 flex justify-between items-end">
                    <div>
                       <span className="text-2xl font-bold text-green-500">{formatRegionalPrice(offer.currentPrice, region.currency, rates)}</span>
                       {offer.originalPrice && (
                         <span className="text-sm line-through text-muted-foreground ml-2">{formatRegionalPrice(offer.originalPrice, region.currency, rates)}</span>
                       )}
                    </div>
                    {offer.discountPercent && (
                      <Badge variant="destructive" className="text-lg">-{offer.discountPercent}%</Badge>
                    )}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
