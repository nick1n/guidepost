import { formatHash, readHash } from "#lib/app/navigation/hash.ts";
import { byId, cards } from "./cards.ts";

const gregalope = "38";
const baseGregalope = "38/base";
const collectorsGregalope = "38/ce";

export function cardCode(hash: string) {
  return readHash(hash)?.join("/") ?? "";
}

export function isBaseGregalopeLocation(code: string) {
  return code.toLowerCase() === baseGregalope;
}

export function cardMatches(location: string, collectorsEdition: boolean) {
  const code = location.toLowerCase();
  if (!code) return [];
  if (code === baseGregalope) return [byId.get(gregalope)!];
  if (code === gregalope && collectorsEdition) return [byId.get(collectorsGregalope)!];
  const exact = cards.find((c) => c.id.toLowerCase() === code);
  return exact ? [exact] : cards.filter((c) => c.code.toLowerCase() === code);
}

export function cardLocation(id: string, source: "index" | "deck" | "direct") {
  if (source === "index" && id === gregalope) return formatHash(baseGregalope.split("/"));
  if (source === "deck" && id === collectorsGregalope) return formatHash([gregalope]);
  return formatHash(id.split("/"));
}
