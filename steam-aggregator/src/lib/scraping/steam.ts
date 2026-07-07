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
