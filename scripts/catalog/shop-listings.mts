import { readOptional } from "#scripts/read-optional.mts";
import { readdir } from "node:fs/promises";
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

function mergeVersion(versions: ShopListingVersion[], observed: ShopListingVersion | undefined, archive = false) {
  if (!observed) return versions;
  const latest = versions[0];
  if (!latest || (!latest.html && (observed.html || observed.capturedOn >= latest.capturedOn))) return [observed];
  if (!observed.html) return versions;

  // Keep capture order for same-day edits, and insert older snapshots without replacing newer copy.
  const index = versions.findIndex((version) =>
    archive ? version.capturedOn < observed.capturedOn : version.capturedOn <= observed.capturedOn,
  );
  const position = index === -1 ? versions.length : index;
  if (!sameCopy(versions[position - 1], observed) && !sameCopy(versions[position], observed)) {
    versions.splice(position, 0, observed);
  }
  return versions;
}

function listingVersions(listing: ShopListingsSnapshot["listings"][string], capturedOn: string) {
  return [
    { title: listing.title, capturedOn: listing.capturedOn ?? capturedOn, html: listing.html },
    ...(listing.history ?? (listing.previous ? [listing.previous] : [])),
  ];
}

function cleanVersion({ title, html, capturedOn }: ShopListingVersion, handle: string) {
  return { title, capturedOn, html: linkShopDescriptionUrls(withoutShopBoilerplate(html, handle), handle) };
}

export function mergeShopListings(
  listings: ReturnType<typeof buildShopListings> | undefined,
  published?: ShopListingsSnapshot,
  archived: ReadonlyMap<string, ShopListingVersion[][]> = new Map(),
): ShopListingsSnapshot {
  const observedOn = listings?.snapshot.capturedOn ?? "";
  let capturedOn = published && published.capturedOn > observedOn ? published.capturedOn : observedOn;
  for (const histories of archived.values()) {
    for (const history of histories) {
      for (const version of history) {
        if (version.capturedOn > capturedOn) capturedOn = version.capturedOn;
      }
    }
  }
  const savedListings = new Map(Object.entries(published?.listings ?? {}));
  const observedListings = new Map(Object.entries(listings?.snapshot.listings ?? {}));
  const handles = new Set([...savedListings.keys(), ...observedListings.keys(), ...archived.keys()]);
  const entries: Record<string, ShopListingsSnapshot["listings"][string]> = Object.create(null);
  for (const handle of [...handles].sort((left, right) => left.localeCompare(right, "en"))) {
    const saved = savedListings.get(handle);
    const observed = observedListings.get(handle);
    const savedVersions =
      saved && published ? listingVersions(saved, published.capturedOn).map((version) => cleanVersion(version, handle)) : [];
    const datedDescriptions = savedVersions.filter((copy) => copy.html);
    let versions = datedDescriptions.length ? datedDescriptions : savedVersions;
    for (const recovered of archived.get(handle) ?? []) {
      if (!versions[0]?.html) {
        versions = [...recovered];
        continue;
      }
      for (const copy of recovered) {
        if (!versions.some((version) => version.capturedOn === copy.capturedOn && sameCopy(version, copy))) {
          versions = mergeVersion(versions, copy, true);
        }
      }
    }
    const [latest, ...history] = mergeVersion(versions, observed && cleanVersion({ ...observed, capturedOn: observedOn }, handle));
    if (!latest) continue;
    const { title, html, capturedOn: date } = latest;
    entries[handle] = {
      title,
      ...(date !== capturedOn ? { capturedOn: date } : {}),
      html,
      ...(history.length ? { history } : {}),
    };
  }
  return { capturedOn, listings: entries };
}

function collectionShopLinks(catalog: Catalog, mappings: Readonly<Record<string, Mapping>>) {
  const current = new Set<string>();
  const referenced = new Set<string>();
  for (const category of categories) {
    if (category === "included-only") continue;
    for (const item of Object.values(catalog[category])) {
      for (const id of item.shopDescriptionIds ?? []) referenced.add(id);
      if (!item.editions?.length && item.handle) current.add(item.handle);
      for (const edition of item.editions ?? []) {
        if (edition.includedOnly) continue;
        for (const id of edition.shopDescriptionIds ?? []) referenced.add(id);
        const handle = edition.handle ?? item.handle;
        if (handle) current.add(handle);
      }
    }
  }

  return (handle: string): { target?: string; record?: Item | Edition } | undefined => {
    if (current.has(handle)) return { target: handle };
    const prefix = /^(?:kickstarter-(?:preorder-)?|preorder-)/.exec(handle);
    const mapping = mappings[handle];
    if (mapping && (prefix || mapping.retired) && mapping.category !== "included-only") {
      const item = catalog[mapping.category][mapping.itemId];
      const edition = item?.editions?.find((edition) => edition.id === mapping.editionId);
      if (item && (!mapping.editionId || edition) && !edition?.includedOnly) {
        return { record: edition ?? item };
      }
    }
    if (prefix && !mapping) {
      const target = handle.slice(prefix[0].length);
      if (current.has(target)) return { target };
    }
    if (referenced.has(handle)) return {};
  };
}

export function syncShopDescriptionReferences(
  catalog: Catalog,
  snapshot: ShopListingsSnapshot,
  mappings: Readonly<Record<string, Mapping>>,
  beforeCatalog?: Catalog,
) {
  const link = collectionShopLinks(catalog, mappings);
  const captureDates = new Map<string, string>();
  const aliasesByRecord = new Map<Item | Edition, string[]>();
  const aliasesByHandle = new Map<string, string[]>();
  for (const [id, copy] of Object.entries(snapshot.listings)) {
    if (!copy.html.trim()) continue;
    captureDates.set(id, copy.capturedOn ?? snapshot.capturedOn);
    const alias = link(id);
    if (alias?.record) {
      const aliases = aliasesByRecord.get(alias.record);
      if (aliases) aliases.push(id);
      else aliasesByRecord.set(alias.record, [id]);
    } else if (alias?.target && alias.target !== id) {
      const aliases = aliasesByHandle.get(alias.target);
      if (aliases) aliases.push(id);
      else aliasesByHandle.set(alias.target, [id]);
    }
  }

  function references(record: Item | Edition, handle?: string, inherited: readonly string[] = []) {
    const ids = new Set(
      [
        ...inherited,
        ...(record.shopDescriptionIds ?? []),
        ...(handle ? (aliasesByHandle.get(handle) ?? []) : []),
        ...(aliasesByRecord.get(record) ?? []),
      ].filter((id) => captureDates.has(id)),
    );
    const current = handle !== undefined && captureDates.has(handle);
    if (current) ids.delete(handle);
    const history = [...ids].sort((a, b) => captureDates.get(b)!.localeCompare(captureDates.get(a)!));
    return current ? [handle, ...history] : history;
  }

  function sync(record: Item | Edition, ids?: string[]) {
    if (JSON.stringify(record.shopDescriptionIds) === JSON.stringify(ids)) return false;
    if (ids) record.shopDescriptionIds = ids;
    else delete record.shopDescriptionIds;
    return true;
  }
  let changed = false;
  for (const category of categories) {
    for (const [itemId, item] of Object.entries(catalog[category])) {
      const included = category === "included-only";
      const saleEditions = item.editions?.filter((edition) => !edition.includedOnly);
      const sharesItemHandle = !item.editions?.length || saleEditions?.some((edition) => !edition.handle);
      const savedItemIds = item.shopDescriptionIds;
      const previouslyInherited = new Map<string, readonly string[]>();
      const before = beforeCatalog?.[category][itemId];
      if (before?.shopDescriptionIds?.length) {
        for (const edition of before.editions ?? []) {
          if (edition.id && !edition.includedOnly && !edition.shopDescriptionIds)
            previouslyInherited.set(edition.id, before.shopDescriptionIds);
        }
      }
      // A direct catalog edit can move the old default onto its sole remaining consumer.
      const consumers = !beforeCatalog && savedItemIds?.length ? saleEditions?.filter((edition) => !edition.shopDescriptionIds) : undefined;
      const soleConsumer = consumers?.length === 1 ? consumers[0] : undefined;
      const itemIds = references(item, sharesItemHandle ? item.handle : undefined);
      let edited = sync(item, !included && itemIds.length ? itemIds : undefined);
      for (const edition of item.editions ?? []) {
        let ids: string[] | undefined;
        if (!included && !edition.includedOnly) {
          if (edition.handle) {
            const inherited = edition.shopDescriptionIds
              ? undefined
              : ((edition.id ? previouslyInherited.get(edition.id) : undefined) ?? (edition === soleConsumer ? savedItemIds : undefined));
            const ownIds = references(edition, edition.handle, inherited);
            if (ownIds.length || itemIds.length || edition.shopDescriptionIds) ids = ownIds;
          } else if (edition.shopDescriptionIds) {
            // An explicit empty list blocks the item default.
            ids = edition.shopDescriptionIds.length
              ? references(edition, item.handle, aliasesByRecord.has(edition) ? itemIds : undefined)
              : [];
          } else if (aliasesByRecord.has(edition)) ids = references(edition, item.handle, itemIds);
        }
        edited = sync(edition, ids) || edited;
      }
      if (edited) {
        orderItemFields(item);
        changed = true;
      }
    }
  }
  return changed;
}

/** Plan the public files and sync description references on the catalog being prepared for publication. */
export async function planShopListingPublication(
  root: string,
  catalog: Catalog,
  mappings: Readonly<Record<string, Mapping>>,
  previous: ShopListingsSnapshot | undefined,
  observed?: ReturnType<typeof buildShopListings>,
  beforeCatalog?: Catalog,
) {
  const { archived, baselines } = await captureShopListingArchives(root, catalog, mappings);
  return { ...planShopListingFiles(root, catalog, mappings, { previous, observed, archived, beforeCatalog }), baselines };
}

/** Update the working catalog's description IDs and plan its listing file using captured evidence. */
export function planShopListingFiles(
  root: string,
  catalog: Catalog,
  mappings: Readonly<Record<string, Mapping>>,
  evidence: {
    previous: ShopListingsSnapshot | undefined;
    observed: ReturnType<typeof buildShopListings> | undefined;
    archived: ReadonlyMap<string, ShopListingVersion[][]>;
    beforeCatalog?: Catalog | undefined;
  },
) {
  const { previous, observed, archived, beforeCatalog } = evidence;
  const saved = observed || archived.size ? mergeShopListings(observed, previous, archived) : previous;
  if (!saved) return { snapshot: undefined, files: [], referencesChanged: false, revision: undefined };
  const link = collectionShopLinks(catalog, mappings);
  const { capturedOn } = saved;
  const entries = Object.entries(saved.listings).sort(([a], [b]) => a.localeCompare(b, "en"));
  const listings = Object.fromEntries(
    entries.flatMap(([handle, listing]) => {
      const association = link(handle);
      if (association && (association.target === handle || listing.html.trim())) return [[handle, listing] as const];
      if (!previous || !Object.hasOwn(previous.listings, handle)) return [];
      const retained = previous.listings[handle]!;
      // An implicit date belonged to the previously published snapshot.
      const date = retained.capturedOn ?? previous.capturedOn;
      const { title, ...copy } = retained;
      return [[handle, date === capturedOn ? retained : { title, capturedOn: date, ...copy }] as const];
    }),
  );
  const snapshot = { capturedOn, listings };
  const referencesChanged = syncShopDescriptionReferences(catalog, snapshot, mappings, beforeCatalog);
  const text = JSON.stringify(snapshot);
  const files = observed || JSON.stringify(previous) !== text ? [{ path: listingPath(root), json: snapshot }] : [];
  return { snapshot, files, referencesChanged, revision: digest(text) };
}

const parseShopListings = Schema.decodeUnknownSync(Schema.fromJsonString(ShopListingsSnapshot));

export async function captureShopListingArchives(root: string, catalog: Catalog, mappings: Readonly<Record<string, Mapping>>) {
  const link = collectionShopLinks(catalog, mappings);
  const folder = join(catalogLocal(root), "archives");
  const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const archived = new Map<string, ShopListingVersion[][]>();
  const baselines = [];
  for (const name of names.filter((name) => /^unlinked-shop-listings-.*\.json$/.test(name)).sort()) {
    const path = join(folder, name);
    const text = await readOptional(path);
    if (text === undefined) continue;
    let snapshot: ShopListingsSnapshot;
    try {
      snapshot = parseShopListings(text);
    } catch (cause) {
      throw new Error(`Invalid shop listing archive at ${path}`, { cause });
    }
    let relevant = false;
    for (const [handle, listing] of Object.entries(snapshot.listings).sort(([a], [b]) => a.localeCompare(b, "en"))) {
      if (!link(handle)) continue;
      const versions = listingVersions(listing, snapshot.capturedOn)
        .map((copy) => cleanVersion({ ...copy, html: shopDescription(copy.html, handle) }, handle))
        .filter(({ html }) => html.trim());
      if (!versions.length) continue;
      const entries = archived.get(handle);
      if (entries) entries.push(versions);
      else archived.set(handle, [versions]);
      relevant = true;
    }
    if (relevant)
      baselines.push({ path, text, message: "Shop listing archives changed during publication; rerun to preserve those edits." });
  }
  for (const entries of archived.values()) {
    entries.sort((a, b) => b[0]!.capturedOn.localeCompare(a[0]!.capturedOn) || b.length - a.length);
  }
  return { archived, baselines };
}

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
