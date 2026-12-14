import { ARMOR_BANNER_ARTWORK_PATH, RECIPE_ARTWORK_PATH } from "../lib/constants";

// Cache optional pages and data after use; keep the modern icon font in the app shell.
export function isDeferredAsset(path: string) {
  return (
    path.startsWith("kdm/collection/") ||
    path.startsWith("kdm/catalog/") ||
    path.startsWith("kdm/hunts/") ||
    path === RECIPE_ARTWORK_PATH ||
    path === ARMOR_BANNER_ARTWORK_PATH ||
    path.startsWith("kdm/icons/") ||
    path.startsWith("test/gesture/") ||
    path === "kdm/fonts/kd-icons-v1.woff"
  );
}
