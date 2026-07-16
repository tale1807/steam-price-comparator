"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

interface RegionOption {
  code: string;
  label: string;
  flag: string;
}

export function RegionSwitcher({
  regions,
  current,
  label,
  ariaLabel,
}: {
  regions: RegionOption[];
  current: string;
  label: string;
  ariaLabel: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const code = e.target.value;
    // One-year override cookie; getRegion() reads this before the geo header.
    document.cookie = `region=${code}; path=/; max-age=31536000; samesite=lax`;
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
        {regions.map((r) => (
          <option key={r.code} value={r.code}>
            {r.flag} {r.label}
          </option>
        ))}
      </select>
    </label>
  );
}
