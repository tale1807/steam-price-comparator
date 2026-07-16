"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

interface LocaleOption {
  code: string;
  label: string;
}

/**
 * Sibling of RegionSwitcher, and deliberately identical in shape: same cookie
 * trick, same refresh. Language and region are separate choices — someone in
 * Kazakhstan may well want Russian, and someone in Russia may want English.
 */
export function LanguageSwitcher({
  locales,
  current,
  label,
  ariaLabel,
}: {
  locales: LocaleOption[];
  current: string;
  label: string;
  ariaLabel: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    // One-year override cookie; getLocale() reads this before Accept-Language.
    document.cookie = `lang=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground hidden sm:inline">{label}</span>
      <select
        value={current}
        onChange={onChange}
        disabled={isPending}
        aria-label={ariaLabel}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        {locales.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
