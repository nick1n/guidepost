import { ARMOR_BANNER_ARTWORK_PATH, RECIPE_ARTWORK_PATH } from "../lib/constants.ts";

export const offlinePages = ["kdm/collection/", "kdm/icons/"];

export function isOfflineAsset(path: string) {
  return (
    path.startsWith("kdm/hunts/") ||
    (path.startsWith("kdm/tracks/") && /\.(png|pdf)$/.test(path)) ||
    path === RECIPE_ARTWORK_PATH ||
    path === ARMOR_BANNER_ARTWORK_PATH ||
    path === "kdm/catalog/data.json" ||
    path === "kdm/catalog/shop-listing-descriptions.json"
  );
}

// Cache optional pages and data after use; keep the modern icon font in the app shell.
export function isDeferredAsset(path: string) {
  return (
    offlinePages.some((page) => path.startsWith(page)) ||
    path.startsWith("kdm/catalog/") ||
    isOfflineAsset(path) ||
    path.startsWith("kdm/previews/") ||
    /^kdm\/(chorus|folio|lantern|sigil)\//.test(path) ||
    path.startsWith("test/gesture/") ||
    path === "kdm/fonts/kd-icons-v1.woff"
  );
}
