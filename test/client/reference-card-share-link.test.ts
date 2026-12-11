import { describe, expect, it } from "vitest";
import { bodySizeForPreset, cardHeaderBorder, cardTextLimits, type Card } from "#lib/kdm/edit/card-model.ts";
import { decodeCardShare, encodeCardShare, encodeCardSharePrefix } from "#lib/kdm/edit/share-link.ts";
import { cardFromTemplate, initialCard, type TemplateId } from "#lib/kdm/edit/templates.ts";

const pack = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const templateCodes = [
  ["analyze", "a"],
  ["crafting-recipe", "c"],
  ["martyr", "d"],
  ["glass-mask", "f"],
  ["guardless", "i"],
  ["devils-melody", "s"],
  ["broken-rib", "j"],
  ["armored-fist", "t"],
  ["knocked-down-survivors", "r"],
  ["knocked-down-monster", undefined],
] satisfies [TemplateId, string | undefined][];

describe("card share links", () => {
  it("saves at least one options prefix character on average across single and combined editor changes", () => {
    const prefixes = templateCodes.flatMap(([id]) => {
      const baseline = cardFromTemplate(id);
      const { size, lineHeight } = bodySizeForPreset(baseline);
      const customSize = { bodySizeStep: "Custom", bodySize: size, lineHeight } as const;
      const customHeader = {
        type: baseline.layout ? "Custom recipe" : "Custom",
        headerBorder: cardHeaderBorder(baseline),
        headerTop: "#123abc",
      } as const;
      const edits: Partial<Card>[] = [
        { title: "Edited title" },
        { textOutline: !baseline.textOutline },
        { alignment: "center" },
        { typeface: "Arial" },
        { bodySizeStep: "Small" },
        { background: "Black" },
        { ribbon: "Red Witches" },
        { bodyOffset: 2 },
        { horizontalOffset: -2 },
        { letterSpacing: (baseline.letterSpacing ?? 0) + 0.0625 },
        { paragraphGap: (baseline.paragraphGap ?? 0) + 0.25 },
        { ...customSize, bodySize: size + 2 },
        { ...customSize, bodySize: size - 2 },
        { ...customSize, lineHeight: lineHeight + 0.25 },
        { ...customSize, lineHeight: lineHeight - 0.25 },
        customHeader,
        { ...customSize, bodySize: size + 2, alignment: "center", textOutline: !baseline.textOutline },
        { ...customHeader, ribbon: "Red Witches", bodyOffset: 2, typeface: "Arial" },
        { ...customSize, bodySize: size + 1.125, lineHeight: lineHeight + 1.75, bodyOffset: 2, horizontalOffset: -2, letterSpacing: 0 },
      ];
      return edits.map((edit) => {
        const card = { ...baseline, ...edit };
        const link = encodeCardShare(card);
        expect(decodeCardShare(link)).toEqual(card);
        return link.split("/")[0].length;
      });
    });
    // The previous codec used 1,039 characters over these 190 template and edit combinations.
    expect(prefixes.reduce((sum, length) => sum + length, 0)).toBeLessThanOrEqual(1039 - prefixes.length);
  });

  it("uses a plus for the Ability baseline's default subtitle", () => {
    const card = { ...initialCard, subtitle: "ability" };
    const link = encodeCardShare(card);
    expect(link).toBe(
      "a/Analyze/+/At+the+start+of+the+survivors'+turn%2C+if+you+are+standing+and+adjacent+to+the+monster%2C+reveal+the+top+:deck-ai:+card%2C+then+place+it+back+on+top+of+the+deck./-+Start+of+the+Survivors'+Turn+-/",
    );
    expect(decodeCardShare(link)).toEqual(card);
  });

  it.each(templateCodes.filter(([, code]) => code !== undefined))(
    "uses the one-character baseline for %s even after changing the text",
    (id, code) => {
      const card = { ...cardFromTemplate(id), title: "A new title", footer: "" };
      const encoded = encodeCardShare(card);
      expect(encoded.split("/")[0]).toBe(code);
      expect(encoded.split("/")[2]).toBe(id === "analyze" ? "understanding+epiphany" : "+");
      expect(decodeCardShare(encoded)).toEqual(card);
    },
  );

  it("references the monster-turn subtitle with the survivors-turn styling baseline", () => {
    const card = cardFromTemplate("knocked-down-monster");
    const encoded = encodeCardShare(card);
    expect(encoded[0]).toBe("r");
    expect(encoded.split("/")[2]).toBe("+m");
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it.each([
    ["~m", "%7Em"],
    ["+m", "%2Bm"],
  ])("keeps the literal subtitle %j even when its encoding resembles a template marker", (subtitle, segment) => {
    const card = { ...cardFromTemplate("glass-mask"), subtitle };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[2]).toBe(segment);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("escapes separators, line breaks, Unicode and reserved characters while keeping empty fields", () => {
    const card = {
      ...initialCard,
      title: "Hit / miss + # 🏮",
      subtitle: "",
      content: "First\nSecond\t%uD800\uD800",
      footer: "",
    };
    const encoded = encodeCardShare(card);
    expect(encoded).toBe("a/Hit+%2F+miss+%2B+%23+%F0%9F%8F%AE//First%0ASecond%09%25uD800%ud800//");
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + encoded).hash)).toEqual(card);
  });

  it("can reuse the options prefix while reading only the edited text", () => {
    const card = { ...initialCard, title: "Edited title", bodyOffset: 2 };
    const textFields = new Set<string | symbol>(["title", "subtitle", "content", "footer"]);
    const prefix = encodeCardSharePrefix(
      new Proxy(card, {
        get(target, field) {
          if (textFields.has(field)) throw new Error(`Prefix encoding read ${String(field)}`);
          return Reflect.get(target, field);
        },
      }),
    );
    const textOnly = new Proxy(card, {
      get(target, field) {
        if (!textFields.has(field)) throw new Error(`Text encoding read ${String(field)}`);
        return Reflect.get(target, field);
      },
    });
    expect(encodeCardShare(textOnly, prefix)).toBe(encodeCardShare(card));
  });

  it("accepts maximally escaped text up to the card's input limits", () => {
    const card = {
      ...initialCard,
      title: "ࠀ".repeat(cardTextLimits.title),
      subtitle: "ࠀ".repeat(cardTextLimits.subtitle),
      content: "ࠀ".repeat(cardTextLimits.content),
      footer: "ࠀ".repeat(cardTextLimits.footer),
    };
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("keeps adjacent icon delimiters while escaping a possible text-fragment directive", () => {
    const card = { ...initialCard, content: ":activation:~:movement: and :~:text=example" };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[3]).toBe(":activation:%7E:movement:+and+:%7E:text%3Dexample");
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("round trips styling, layout, packed booleans, and numeric typography", () => {
    const card = {
      ...cardFromTemplate("crafting-recipe"),
      title: "Lantern 🏮",
      content: "First\nSecond",
      edgeRules: true,
      textOutline: false,
      invertBody: true,
      bodySize: 22.125,
      paragraphGap: 0,
      fittedParagraphGap: 13.5,
    };
    const encoded = encodeCardShare(card);
    const [options, title] = encoded.split("/");
    expect(options[0]).toBe("c");
    expect(title).toBe("Lantern+%F0%9F%8F%AE");
    expect(decodeCardShare("#" + encoded)).toEqual(card);
  });

  it.each([
    { bodySizeStep: "Small" },
    { typeface: "Arial" },
    { alignment: "left" },
    { background: "White" },
    { ribbon: "WL" },
    { letterSpacing: 0 },
  ] as const)("adds one character for the common option change %j", (override) => {
    const card = { ...initialCard, ...override };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toHaveLength(2);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it.each([
    [{ ribbon: "Red Witches" }, 3],
    [{ background: "frogdog" }, 3],
    [{ headerTop: "#123abc" }, 6],
    [{ headerTop: "#000000" }, 3],
    [{ headerWatermarks: ["Ability", "Fighting art", "Impairment", "Strain"] }, 3],
    [{ bodyOffset: 2 }, 2],
    [{ bodyOffset: -120 }, 4],
    [{ lineHeight: 39.6 }, 6],
  ] as const)("stores the exact option change %j in a prefix of %i characters", (override, length) => {
    const card = { ...initialCard, ...override };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toHaveLength(length);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("stores a named header change in two characters", () => {
    const card = { ...initialCard, type: "Disorder", headerTop: "#272727", headerBottom: "#2c2e3b", headerWatermarks: [] } as const;
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toBe("a@B");
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("stores a custom font-size edit and its inherited line height in one character", () => {
    const card = { ...initialCard, bodySizeStep: "Custom", bodySize: 38, lineHeight: 39.6 } as const;
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toBe("aR");
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("combines a typography shortcut with an exact size override outside the shortcut values", () => {
    const card = { ...initialCard, bodySizeStep: "Custom", bodySize: 37.125, lineHeight: 39.6 } as const;
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toHaveLength(4);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("preserves the order and multiplicity of watermarks from imported cards", () => {
    const card = { ...initialCard, headerWatermarks: ["Strain", "Ability", "Strain"] } as const;
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("uses one extra character to toggle booleans", () => {
    const { invertBody: _invertBody, ...survivors } = cardFromTemplate("knocked-down-survivors");
    const encoded = encodeCardShare({ ...survivors, textOutline: false });
    expect(encoded.split("/")[0]).toBe("rG");
    expect(decodeCardShare(encoded)).toEqual({ ...survivors, textOutline: false });
  });

  it("drops custom image data and uses a built-in background", () => {
    const card = {
      ...initialCard,
      background: "Custom" as const,
      backgroundImage: { bitmap: {} as ImageBitmap, source: new Blob(["image"]), name: "image", x: 5, y: 4, scale: 2, opacity: 0.5 },
    };
    expect(encodeCardShare(card)).toBe(encodeCardShare(initialCard));
    expect(decodeCardShare(encodeCardShare(card))).toEqual(initialCard);
  });

  it("rejects malformed, unknown, and invalid values", () => {
    for (const hash of [
      "",
      "#",
      "!",
      "a",
      "k/a/b/c/d/",
      "z/a/b/c/d/",
      "a-/a/b/c/d/",
      "a~Z1/a/b/c/d/",
      "a~Nnan/a/b/c/d/",
      "a@_/a/b/c/d/",
      "a9/a/b/c/d/",
      "a!Ejq/a/b/c/d/",
      "a;___/a/b/c/d/",
      "aA!/a/b/c/d/",
      "a/a/b/c",
      "a/a/b/c/d/e",
      "a/a/%F0/c/d/",
      "a/a/%u0000/c/d/",
      "a~E!" + pack("text in options") + "/a/b/c/d/",
      "a~F!" + pack("Custom") + "/a/b/c/d/",
    ]) {
      expect(decodeCardShare(hash), hash).toBeUndefined();
    }
  });
});
