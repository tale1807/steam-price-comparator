import { cookies, headers } from "next/headers";
import regionsData from "@/config/regions.json";

export interface RegionConfig {
  label: string;
  flag: string;
  steamCc: string;
  currency: { code: string; symbol: string };
  stores: string[];
}

export interface Region extends RegionConfig {
  code: string;
}

const REGIONS = regionsData.regions as Record<string, RegionConfig>;
const DEFAULT_CODE = regionsData.default;

export const REGION_COOKIE = "region";

function isKnown(code: string | undefined | null): code is string {
  return !!code && Object.prototype.hasOwnProperty.call(REGIONS, code);
}

/**
 * Resolve the visitor's region, in priority order:
 *   1. Manual override cookie (set via the region switcher)
 *   2. Hosting/CDN geo header (x-vercel-ip-country / cf-ipcountry) — populated
 *      in production behind Vercel or Cloudflare; absent locally
 *   3. The configured default
 */
export function getRegion(): Region {
  const override = cookies().get(REGION_COOKIE)?.value?.toUpperCase();
  if (isKnown(override)) return { code: override, ...REGIONS[override] };

  const h = headers();
  const geo = (h.get("x-vercel-ip-country") || h.get("cf-ipcountry") || "").toUpperCase();
  if (isKnown(geo)) return { code: geo, ...REGIONS[geo] };

  return { code: DEFAULT_CODE, ...REGIONS[DEFAULT_CODE] };
}

export function listRegions(): Region[] {
  return Object.entries(REGIONS).map(([code, cfg]) => ({ code, ...cfg }));
}
