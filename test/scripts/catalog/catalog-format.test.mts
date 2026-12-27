import { publicationBytes } from "#scripts/catalog/publication.mts";
import { format, resolveConfig } from "prettier";
import { expect, it } from "vitest";

it("publishes expanded products with compact editions and preserves that layout on reformat", async () => {
  const path = "static/kdm/catalog/data.json";
  const options = { ...(await resolveConfig(path)), parser: "json" };
  const mask = {
    editions: [{ id: "original", label: "Original", format: "physical" }],
    includes: [{ item: "strap" }],
    name: "Mask",
  };
  const output = (await publicationBytes({ path, json: { content: { mask } } })).toString("utf8");
  expect(output).toContain(`    "mask": {
      "editions": [{ "id": "original", "label": "Original", "format": "physical" }],
      "includes": [{ "item": "strap" }],
      "name": "Mask"
    }`);
  expect(await format(output, options)).toBe(output);
  expect(await format(JSON.stringify({ content: { mask } }, null, 2), options)).toBe(output);
});

it("ignores braces and escaped quotes inside catalog text", async () => {
  const path = "static/kdm/catalog/data.json";
  const json = { content: { mask: { aliases: ['"Mask" {  variant }'], editions: [{ id: "original" }] } } };
  const output = (await publicationBytes({ path, json })).toString("utf8");
  expect(JSON.parse(output)).toEqual(json);
  expect(output).toContain('"editions": [{ "id": "original" }]');
});
