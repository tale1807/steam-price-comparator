import axios from 'axios';

interface SteamAppDetailsResponse {
  [appId: string]: {
    success: boolean;
    data?: {
      name: string;
      header_image: string;
      is_free: boolean;
      price_overview?: {
        initial: number;
        final: number;
        discount_percent: number;
      };
      // ... other fields
    }
  }
}

export interface SteamRegionalPrice {
  available: boolean;
  isFree: boolean;
  price: number | null;      // final price in the region's currency units (e.g. 59.99)
  formatted: string | null;  // Steam's own formatted string, e.g. "59,99€"
}

/**
 * Fetch a game's Steam availability + price for a specific storefront country.
 * Used at request time so the "Official Steam" row reflects the visitor's
 * region. Cached for an hour per (appId, cc) via the fetch cache.
 */
export async function fetchSteamRegionalPrice(appId: number, cc: string): Promise<SteamRegionalPrice> {
  const unavailable: SteamRegionalPrice = { available: false, isFree: false, price: null, formatted: null };
  try {
    const res = await fetch(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=${encodeURIComponent(cc)}&l=en&filters=price_overview,basic`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) return unavailable;
    const json = await res.json();
    const app = json?.[appId.toString()];
    if (!app?.success || !app.data) return unavailable;

    if (app.data.is_free) return { available: true, isFree: true, price: 0, formatted: "Free" };

    const po = app.data.price_overview;
    return {
      available: true,
      isFree: false,
      price: po ? po.final / 100 : null,
      formatted: po?.final_formatted ?? null,
    };
  } catch {
    return unavailable;
  }
}

export async function fetchSteamAppDetails(appId: number) {
  try {
    const response = await axios.get<SteamAppDetailsResponse>(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=ru`
    );

    const appData = response.data[appId.toString()];

    if (!appData || !appData.success) {
       // Either not found or region locked in RU
       return { isAvailableInRu: false, data: null };
    }

    return {
      isAvailableInRu: true,
      data: appData.data
    };

  } catch (error) {
    console.error(`Failed to fetch Steam details for ${appId}:`, error);
    return null;
  }
}
