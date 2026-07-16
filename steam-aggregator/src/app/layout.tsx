import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { getRegion, listRegions } from "@/lib/region";
import { getLocale, listLocales, t } from "@/lib/i18n";
import { RegionSwitcher } from "./components/region-switcher";
import { LanguageSwitcher } from "./components/language-switcher";

// Cyrillic is not in the default Inter subset — without it the browser silently
// falls back to a system font for every Russian word on the page.
const inter = Inter({ subsets: ["latin", "cyrillic"] });

export function generateMetadata(): Metadata {
  const m = t();
  return { title: m.home.metaTitle, description: m.home.metaDescription };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const region = getRegion();
  const locale = getLocale();
  const m = t();
  // Region names are shown in the reader's language: "Россия", not "Russia".
  const regions = listRegions().map(({ code, flag }) => ({
    code,
    flag,
    label: m.regions[code] ?? code,
  }));

  return (
    <html lang={locale} className="dark">
      <body className={`${inter.className} min-h-screen bg-background text-foreground`}>
        <div className="flex flex-col min-h-screen">
          <header className="border-b px-6 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <Link href="/" className="font-bold text-xl tracking-tight">
                Steam<span className="text-primary">Prices</span>
              </Link>
              <Link
                href="/games"
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {m.nav.allGames}
              </Link>
            </div>
            <div className="flex items-center gap-3">
              <LanguageSwitcher
                locales={listLocales()}
                current={locale}
                label={m.header.language}
                ariaLabel={m.header.languageAria}
              />
              <RegionSwitcher
                regions={regions}
                current={region.code}
                label={m.header.region}
                ariaLabel={m.header.regionAria}
              />
            </div>
          </header>
          <main className="flex-1 max-w-5xl mx-auto w-full p-6">{children}</main>
          <footer className="border-t px-6 py-4 text-center text-sm text-muted-foreground">
            {m.footer(new Date().getFullYear())}
          </footer>
        </div>
      </body>
    </html>
  );
}
