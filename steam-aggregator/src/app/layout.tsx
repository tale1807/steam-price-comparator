import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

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
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} min-h-screen bg-background text-foreground`}>
        <div className="flex flex-col min-h-screen">
          <header className="border-b px-6 py-4 flex items-center justify-between">
            <div className="font-bold text-xl tracking-tight">SteamPrices<span className="text-primary">RU</span></div>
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
