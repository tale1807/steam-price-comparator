import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import Link from "next/link";
import { Metadata } from "next";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const game = await prisma.game.findUnique({
    where: { slug: params.slug },
  });
  if (!game) return { title: "Game Not Found" };
  return {
    title: `${game.title} - Best Price RU`,
    description: `Compare prices for ${game.title} across official Steam and third-party stores.`,
  };
}

export default async function GamePage({ params }: { params: { slug: string } }) {
  const slug = params.slug;

  const game = await prisma.game.findUnique({
    where: { slug },
    include: {
      offers: {
         include: { store: true },
         orderBy: { currentPrice: 'asc' }
      }
    }
  });

  if (!game) {
    notFound();
  }

  return (
    <div className="space-y-8">
      <Button variant="ghost" className="-ml-4" >
        <Link href="/">
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Search
        </Link>
      </Button>

      <div className="flex flex-col md:flex-row gap-8 items-start">
        <div className="w-full md:w-1/3 aspect-[16/9] bg-muted rounded-lg flex items-center justify-center text-muted-foreground border">
           {game.headerImage ? (
             <img src={game.headerImage || ""} alt={game.title} className="w-full h-full object-cover rounded-lg" />
           ) : (
             "No Image Available"
           )}
        </div>

        <div className="space-y-4 flex-1">
          <h1 className="text-4xl font-extrabold tracking-tight">{game.title}</h1>
          <div className="flex gap-2">
            {game.isAvailableInRu ? (
              <Badge variant="default" className="bg-green-600">Available on Steam RU</Badge>
            ) : (
              <Badge variant="destructive">Region Locked (RU)</Badge>
            )}
            <Badge variant="outline">App ID: {game.steamAppId}</Badge>
          </div>
          <p className="text-muted-foreground">
            {game.description || "No description provided."}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Best Deals & Price Comparison</h2>

        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Store</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Region</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {game.isAvailableInRu && (
                <TableRow className="bg-muted/30">
                  <TableCell className="font-medium">Steam Official</TableCell>
                  <TableCell><Badge variant="outline">Direct</Badge></TableCell>
                  <TableCell>RU</TableCell>
                  <TableCell className="text-right font-bold">
                    {game.steamPriceRu ? `${game.steamPriceRu} ₽` : "Free / N/A"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" >
                      <a href={`https://store.steampowered.com/app/${game.steamAppId}`} target="_blank" rel="noreferrer">
                        View <ExternalLink className="w-3 h-3 ml-2" />
                      </a>
                    </Button>
                  </TableCell>
                </TableRow>
              )}

              {game.offers && game.offers.length > 0 ? (
                game.offers.map((offer: any) => (
                  <TableRow key={offer.id}>
                    <TableCell className="font-medium">{offer.store.name}</TableCell>
                    <TableCell>
                      <Badge variant={offer.type === "KEY" ? "default" : "secondary"}>
                        {offer.type}
                      </Badge>
                    </TableCell>
                    <TableCell>{offer.region}</TableCell>
                    <TableCell className="text-right font-bold">{offer.currentPrice} ₽</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" >
                        <a href={offer.url} target="_blank" rel="noreferrer">
                          Buy <ExternalLink className="w-3 h-3 ml-2" />
                        </a>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                    No third-party offers found for this game yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
