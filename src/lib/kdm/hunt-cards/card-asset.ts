import { asset } from "$app/paths";
import type { AssetPath } from "$app/types";

// Local deck definitions construct these paths. Asset tests verify them against the static files.
export function cardAsset(path: string) {
  return asset(path as AssetPath);
}
