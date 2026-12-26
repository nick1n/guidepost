import { beforeEach, describe, expect, it, vi } from "vitest";
import { suggestPage } from "#lib/app/navigation/route-suggestion.ts";

const { root } = vi.hoisted(() => ({ root: vi.fn(() => "/") }));
vi.mock("$app/paths", () => ({
  resolve: (path: string) => (path === "/" ? root() : `${root().replace(/\/$/, "")}${path.replace(/\/\([^/]+\)/g, "")}`),
}));
beforeEach(() => root.mockReturnValue("/"));

function url(path: string) {
  return new URL(path, "https://guidepost.test");
}

vi.mock("$app/manifest", () => ({
  routes: [
    { id: "/kdm/collection", page: true },
    { id: "/kdm/previews/showdown1", page: true },
    { id: "/kdm/previews/showdown2", page: true },
    { id: "/kdm/report", page: false },
    { id: "/kdm/[item]", page: true },
    { id: "/(tools)/kdm/hunt", page: true },
    { id: "/(internal)/test/gesture", page: true },
  ],
}));

describe("page suggestions", () => {
  it("uses the first matching route in manifest order", () => {
    expect(suggestPage(url("/kdm/previews/SHOWDOWN1"))?.path).toBe("/kdm/previews/showdown1");
    expect(suggestPage(url("/kdm/previews/SHOWDOWN4"))?.path).toBe("/kdm/previews/showdown1");
  });

  it.each(["collecion", "collectoin"])("recognizes a single typo: %s", (name) => {
    expect(suggestPage(url(`/kdm/${name}`))?.path).toBe("/kdm/collection");
  });

  it("handles a deployed base and trailing slash", () => {
    root.mockReturnValue("/guidepost/");
    expect(suggestPage(url("/guidepost/kdm/collections/"))?.path).toBe("/kdm/collection");
    expect(suggestPage(url("/guidepost/KDM/COLLECTION/"))?.path).toBe("/kdm/collection");
    expect(suggestPage(url("/other/kdm/collections/"))).toBeUndefined();
    expect(suggestPage(url("/guidepost/kdm/hunts/?tag=a&tag=b&q=a%20b#future%2Fstate"))?.href).toBe(
      "/guidepost/kdm/hunt?tag=a&tag=b&q=a%20b#future%2Fstate",
    );
  });

  it("resolves a relative app root during server rendering", () => {
    root.mockReturnValue("../..");
    expect(suggestPage(url("/guidepost/kdm/collections/"))?.path).toBe("/kdm/collection");
    const input = url("/guidepost/kdm/hunts/?q=one#/1/fen/front");
    expect(new URL(suggestPage(input)!.href, input).href).toBe("https://guidepost.test/guidepost/kdm/hunt?q=one#/1/fen/front");
  });

  it.each(["/kdm/collection", "/other/collection", "/kdm/collect"])(
    "does not suggest for existing, unrelated, or internal paths: %s",
    (path) => expect(suggestPage(url(path))).toBeUndefined(),
  );

  it("excludes endpoints and dynamic pages", () => {
    expect(suggestPage(url("/kdm/reports"))).toBeUndefined();
    expect(suggestPage(url("/kdm/[ite]"))).toBeUndefined();
  });

  it("removes route groups from display paths while retaining the resolvable ID", () => {
    expect(suggestPage(url("/kdm/hunts"))).toEqual({
      id: "/(tools)/kdm/hunt",
      path: "/kdm/hunt",
      href: "/kdm/hunt",
    });
    expect(suggestPage(url("/test/gestur"))).toBeUndefined();
  });
});
