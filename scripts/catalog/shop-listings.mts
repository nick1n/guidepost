import { readOptional } from "#scripts/read-optional.mts";
import { join } from "node:path";
import { Schema } from "effect";
import { ShopListingsSnapshot, type ShopListingCopy, type ShopListingVersion } from "#lib/types/shop-listings.ts";
import { digest } from "./inputs.mts";
import { orderItemFields } from "./order.mts";
import { catalogLocal } from "./paths.mts";
import { linkShopDescriptionUrls, shopDescription, withoutShopBoilerplate } from "./shop-description.mts";
import { categories, type Catalog, type Item, type Edition, type Mapping, type Product } from "./types.mts";

export function buildShopListings(products: readonly Pick<Product, "handle" | "title" | "description">[], checkedAt: string) {
  const listings: Record<string, ShopListingCopy> = Object.create(null);
  // If pagination overlaps while the shop changes, keep the last observation of each handle.
  for (const { handle, title, description } of products.toSorted((left, right) => left.handle.localeCompare(right.handle, "en"))) {
    const name = title.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(handle) || !name) {
      throw new Error(`Invalid shop listing: ${handle}`);
    }
    listings[handle] = { title: name, html: shopDescription(description, handle) };
  }
  const snapshot = { capturedOn: checkedAt.slice(0, 10), listings };
  return { snapshot, revision: digest(JSON.stringify(snapshot)) };
}

function listingPath(root: string) {
  return join(root, "shop-listing-descriptions.json");
}

function sameCopy(left: ShopListingCopy | undefined, right: ShopListingCopy) {
  return left?.title === right.title && left.html === right.html;
}

function mergeVersion(versions: ShopListingVersion[], observed: ShopListingVersion | undefined) {
  if (!observed) return versions;
  const latest = versions[0];
  if (!latest || (!latest.html && (observed.html || observed.capturedOn >= latest.capturedOn))) return [observed];
  if (!observed.html) return versions;

  // Keep capture order for same-day edits, and insert older snapshots without replacing newer copy.
  const index = versions.findIndex((version) => version.capturedOn <= observed.capturedOn);
  const position = index === -1 ? versions.length : index;
  if (!sameCopy(versions[position - 1], observed) && !sameCopy(versions[position], observed)) {
    versions.splice(position, 0, observed);
  }
  return versions;
}

export function mergeShopListings(listings: ReturnType<typeof buildShopListings>, published?: ShopListingsSnapshot): ShopListingsSnapshot {
  const observedOn = listings.snapshot.capturedOn;
  const capturedOn = published && published.capturedOn > observedOn ? published.capturedOn : observedOn;
  const savedListings = new Map(Object.entries(published?.listings ?? {}));
  const observedListings = new Map(Object.entries(listings.snapshot.listings));
  const handles = new Set([...savedListings.keys(), ...observedListings.keys()]);
  const entries: Record<string, ShopListingsSnapshot["listings"][string]> = Object.create(null);
  for (const handle of [...handles].sort((left, right) => left.localeCompare(right, "en"))) {
    const saved = savedListings.get(handle);
    const observed = observedListings.get(handle);
    const version = ({ title, html }: ShopListingCopy, date: string) => ({
      title,
      html: linkShopDescriptionUrls(withoutShopBoilerplate(html, handle), handle),
      capturedOn: date,
    });
    const savedVersions =
      saved && published
        ? [
            version(saved, saved.capturedOn ?? published.capturedOn),
            ...(saved.history ?? (saved.previous ? [saved.previous] : [])).map((copy) => version(copy, copy.capturedOn)),
          ]
        : [];
    const datedDescriptions = savedVersions.filter((copy) => copy.html);
    const [latest, ...history] = mergeVersion(
      datedDescriptions.length ? datedDescriptions : savedVersions,
      observed && version(observed, observedOn),
    );
    if (!latest) continue;
    const { title, html, capturedOn: date } = latest;
    entries[handle] = {
      title,
      html,
      ...(date !== capturedOn ? { capturedOn: date } : {}),
      ...(history.length ? { history } : {}),
    };
  }
  return { capturedOn, listings: entries };
}

export function collectionShopListings(
  snapshot: ShopListingsSnapshot,
  catalog: Catalog,
  mappings: Readonly<Record<string, Mapping>>,
): ShopListingsSnapshot {
  const current = new Set<string>();
  for (const category of categories) {
    for (const item of Object.values(catalog[category])) {
      if (!item.editions?.length && item.handle) current.add(item.handle);
      for (const edition of item.editions ?? []) {
        const handle = edition.handle ?? item.handle;
        if (handle && !edition.includedOnly) current.add(handle);
      }
    }
  }

  const historical = new Map<string, string[]>();
  const visible = new Set(current);
  for (const [handle, listing] of Object.entries(snapshot.listings)) {
    if (current.has(handle) || !listing.html.trim()) continue;
    const prefix = /^(?:kickstarter-(?:preorder-)?|preorder-)/.exec(handle);
    const mapping = mappings[handle];
    const retiredPreorder = handle.endsWith("-preorder") && mapping?.retired;
    if (!prefix && !retiredPreorder) continue;
    let target = prefix ? handle.slice(prefix[0].length) : "";
    if (mapping) {
      const item = catalog[mapping.category][mapping.itemId];
      const edition = item?.editions?.find((edition) => edition.id === mapping.editionId);
      if (!item || (mapping.editionId && !edition) || edition?.includedOnly) continue;
      target = edition?.handle ?? item.handle ?? "";
    }
    if (!current.has(target)) continue;
    visible.add(handle);
    const handles = historical.get(target);
    if (handles) handles.push(handle);
    else historical.set(target, [handle]);
  }

  return {
    capturedOn: snapshot.capturedOn,
    ...(historical.size ? { historical: Object.fromEntries(historical) } : {}),
    listings: Object.fromEntries(Object.entries(snapshot.listings).filter(([handle]) => visible.has(handle))),
  };
}

function shopListingFiles(root: string, snapshot: ShopListingsSnapshot, previous?: ShopListingsSnapshot) {
  const file = { path: listingPath(root), json: snapshot };
  if (!previous) return [file];
  const removed = Object.entries(previous.listings).filter(([handle]) => !Object.hasOwn(snapshot.listings, handle));
  if (!removed.length) return [file];
  const archive = { capturedOn: previous.capturedOn, listings: Object.fromEntries(removed) };
  const key = digest(JSON.stringify(archive)).slice(0, 16);
  const path = join(catalogLocal(root), "archives", `unlinked-shop-listings-${key}.json`);
  return [{ path, json: archive }, file];
}

export function syncShopDescriptionFlags(catalog: Catalog, snapshot: ShopListingsSnapshot) {
  const described = new Set(
    Object.entries(snapshot.listings)
      .filter(([, copy]) => copy.html.trim())
      .map(([handle]) => handle),
  );
  for (const handle of Object.keys(snapshot.historical ?? {})) described.add(handle);
  function syncFlag(record: Item | Edition) {
    const flag = record.handle ? described.has(record.handle) : undefined;
    if (record.hasShopDescription === flag) return false;
    if (flag === undefined) delete record.hasShopDescription;
    else record.hasShopDescription = flag;
    return true;
  }

  let changed = false;
  for (const category of categories) {
    for (const item of Object.values(catalog[category])) {
      const edits = [item, ...(item.editions ?? [])].map(syncFlag);
      if (edits.includes(true)) {
        orderItemFields(item);
        changed = true;
      }
    }
  }
  return changed;
}

/** Plan the public files and sync description flags on the catalog being prepared for publication. */
export function planShopListingPublication(
  root: string,
  catalog: Catalog,
  mappings: Readonly<Record<string, Mapping>>,
  previous: ShopListingsSnapshot | undefined,
  observed?: ReturnType<typeof buildShopListings>,
) {
  const saved = observed ? mergeShopListings(observed, previous) : previous;
  if (!saved) return { snapshot: undefined, files: [], flagsChanged: false };
  const snapshot = collectionShopListings(saved, catalog, mappings);
  const flagsChanged = syncShopDescriptionFlags(catalog, snapshot);
  const files = observed || JSON.stringify(saved) !== JSON.stringify(snapshot) ? shopListingFiles(root, snapshot, previous) : [];
  return { snapshot, files, flagsChanged };
}

const parseShopListings = Schema.decodeUnknownSync(Schema.fromJsonString(ShopListingsSnapshot));

export async function captureShopListingOutput(root: string, expectedHash?: string | null) {
  const path = listingPath(root);
  const text = await readOptional(path);
  const hash = text === undefined ? null : digest(text);
  if (expectedHash !== undefined && hash !== expectedHash) {
    throw new Error("Published shop listings changed after this review was created; regenerate the review.");
  }
  return {
    baseline: { path, text, message: "Published shop listings changed during the update; rerun to preserve those edits." },
    hash,
    published: text === undefined ? undefined : parseShopListings(text),
  };
}
