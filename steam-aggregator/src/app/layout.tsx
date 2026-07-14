import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { getRegion, listRegions } from "@/lib/region";
import { RegionSwitcher } from "./components/region-switcher";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Steam Game Prices RU",
  description: "Aggregator for comparing Steam game prices across RU and CIS regions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const region = getRegion();
  const regions = listRegions().map(({ code, label, flag }) => ({ code, label, flag }));

  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} min-h-screen bg-background text-foreground`}>
        <div className="flex flex-col min-h-screen">
          <header className="border-b px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-6">
              <Link href="/" className="font-bold text-xl tracking-tight">
                SteamPrices<span className="text-primary">RU</span>
              </Link>
              <Link
                href="/games"
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                All games
              </Link>
            </div>
            <RegionSwitcher regions={regions} current={region.code} />
          </header>
          <main className="flex-1 max-w-5xl mx-auto w-full p-6">
            {children}
          </main>
          <footer className="border-t px-6 py-4 text-center text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} SteamPricesRU - MVP
          </footer>
        </div>
      </body>
    </html>
  );
}
