import { t } from "../l10n/t";

/** CARTO Voyager. Free tier fits a pilot. MapTiler is the paid upgrade. */
export const DEFAULT_MAP_TILE_URL = "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png";

export function mapTileLayer(): { url: string; attribution: string } {
  const fromEnv = import.meta.env.VITE_MAP_TILE_URL?.trim();
  const credit = import.meta.env.VITE_MAP_ATTRIBUTION?.trim();
  return {
    url: fromEnv || DEFAULT_MAP_TILE_URL,
    attribution: credit || t("map.credit.tiles"),
  };
}
