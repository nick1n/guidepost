import { describe, expect, it } from "vitest";
import { armorBannerLabels } from "#lib/kdm/edit/armor-banners.ts";
import { bodySizeForPreset, cardHeaderBorder, cardTextLimits, type Card } from "#lib/kdm/edit/card-model.ts";
import { decodeCardShare, encodeCardShare, encodeCardSharePrefix } from "#lib/kdm/edit/share-link.ts";
import { cardFromTemplate, initialCard, templateIds } from "#lib/kdm/edit/templates.ts";

const pack = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const shareDefaultArmorBonus = "+1\n:hit-head: :hit-arms: :hit-body: :hit-waist: :hit-legs:";

describe("card share links", () => {
  it("shares the Blank template with a single options character and blank header fields", () => {
    const card = cardFromTemplate("b");
    const encoded = encodeCardShare(card);
    expect(encoded).toBe("b///+/");
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("adds one URL character to reserve footer space on the Blank template", () => {
    const card = { ...cardFromTemplate("b"), reserveFooterSpace: true };
    const link = encodeCardShare(card);
    expect(link).toBe("BI///+/");
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
  });

  it.each(["i", "j"] as const)("shares %s with footer space reserved by default", (id) => {
    const card = cardFromTemplate(id);
    expect(card.reserveFooterSpace).toBe(true);
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);

    const unchecked = { ...card, reserveFooterSpace: undefined };
    expect(encodeCardShare(unchecked)).toBe(encodeCardShare(card).replace(id, id.toUpperCase() + "I"));
    expect(decodeCardShare(encodeCardShare(unchecked))).toEqual(unchecked);
  });

  it("keeps the same template text and prefix length when adding a footer toggle to other edits", () => {
    const card = { ...cardFromTemplate("i"), typeface: "Arial", textOutline: false, lineHeight: 39.6 } as const;
    const unchecked = { ...card, reserveFooterSpace: undefined };
    const [prefix, ...text] = encodeCardShare(card).split("/");
    const [uncheckedPrefix, ...uncheckedText] = encodeCardShare(unchecked).split("/");
    expect(uncheckedPrefix[0]).toBe(prefix[0]);
    expect(uncheckedPrefix).toHaveLength(prefix.length);
    expect(uncheckedText).toEqual(text);
    expect(decodeCardShare(encodeCardShare(unchecked))).toEqual(unchecked);
  });

  it("shares an explicitly unchecked footer the same way as an unset footer", () => {
    const card = cardFromTemplate("b");
    expect(encodeCardShare({ ...card, reserveFooterSpace: false })).toBe(encodeCardShare(card));
  });

  // Decode literal v1 links independently of the encoder and current editor presets.
  it.each([
    ["a_g/", "smog-singers"],
    ["a_h/", "ancient-butcher"],
    ["a_o/", "seed-pattern"],
    ["a_p/", "Armor set"],
    ["a_q/", "Armor set (white)"],
  ])("keeps the published background code %s for %s", (link, background) => {
    const card = decodeCardShare(link);
    expect(card?.background).toBe(background);
    if (card) expect(encodeCardShare(card)).toBe(link);
  });

  it.each([
    ["an/", "WL"],
    ["a-Y/", "Red Witches"],
    ["a-6/", "Knowledge unranked"],
    ["a-7/", "Clothed & Satiated"],
  ])("keeps the published ribbon code %s for %s", (link, ribbon) => {
    const card = decodeCardShare(link);
    expect(card?.ribbon).toBe(ribbon);
    if (card) expect(encodeCardShare(card)).toBe(link);
  });

  it("keeps packed colors, watermark bits and extended watermark indices stable", () => {
    expect(decodeCardShare("a9A9R9i9z(R/Example/ability/")).toMatchObject({
      title: "Example",
      subtitle: "ability",
      headerTop: "#000000",
      headerBottom: "#ffffff",
      headerBorder: "#232323",
      bodyColor: "#b3b3b3",
      headerWatermarks: ["Ability", "Watcher"],
    });
    expect(decodeCardShare("a~EEDA/")?.headerWatermarks).toEqual(["Watcher", "Strain", "Ability"]);
    expect(decodeCardShare("aJ/")).toMatchObject({ bodySizeStep: "Custom", bodySize: 38, lineHeight: 39.6 });
  });

  it("keeps published template text and header presets fixed", () => {
    expect(decodeCardShare("a/+/+/+/+/")).toMatchObject({
      title: "Analyze",
      subtitle: "understanding epiphany",
      footer: "- Start of the Survivors' Turn -",
      type: "Ability",
      headerTop: "#24acde",
      headerBottom: "#2365b8",
      headerWatermarks: ["Ability"],
    });
    const card = decodeCardShare("c@C/+/+/+/");
    expect(card).toMatchObject({
      title: "Dragon Slayer",
      type: "Fighting Art",
      headerTop: "#f76b5d",
      headerBottom: "#9a302d",
      headerWatermarks: ["Fighting art"],
    });
    expect(card?.layout).toBeUndefined();
  });

  it("saves at least one options prefix character on average across single and combined editor changes", () => {
    const links = templateIds
      .filter((id) => id !== "b" && id !== "m")
      .flatMap((id) => {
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
          return link;
        });
      });
    // The previous codec used 1,039 characters over these 190 template and edit combinations.
    expect(links.reduce((sum, link) => sum + link.split("/")[0].length, 0)).toBeLessThanOrEqual(1039 - links.length);
    // Include the text segments, where a different template can cost more than it saves in the prefix.
    expect(links.reduce((sum, link) => sum + link.length, 0)).toBeLessThanOrEqual(2654);
  });

  it.each([
    [" n", "+n"],
    ["  h", "++h"],
    ["+n", "%2Bn"],
    ["~m", "%7Em"],
  ])("encodes subtitle %j as ordinary URL text", (subtitle, segment) => {
    const card = { ...initialCard, subtitle };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[2]).toBe(segment);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("treats whitespace-only fields as empty when sharing an Armor Set", () => {
    const armor = cardFromTemplate("m");
    const card = { ...armor, title: "", subtitle: "", content: "", footer: "", armorBonus: undefined };
    const whitespace = { ...card, title: " ", subtitle: "  ", content: "\t\n", footer: "\n ", armorBonus: " " };
    expect(encodeCardShare(whitespace)).toBe("m/");
    expect(decodeCardShare("m/%20/++/%09%0A/%0A+/%20/")).toEqual(card);
  });

  it("uses a bare plus for each field that matches its preset text", () => {
    expect(encodeCardShare(initialCard)).toBe("a/+/+/+/+/");
    expect(decodeCardShare("a/+/+/+/+/")).toEqual(initialCard);

    const card = { ...initialCard, subtitle: "ability" };
    const link = encodeCardShare(card);
    expect(link).toBe("a/+/ability/+/+/");
    expect(decodeCardShare(link)).toEqual(card);
  });

  it.each(templateIds)("uses template key %s as its share prefix after changing the title", (id) => {
    const card = { ...cardFromTemplate(id), title: "A new title", footer: "" };
    const [prefix, , subtitle] = encodeCardShare(card).split("/");
    expect(prefix).toBe(id);
    expect(subtitle).toBe(card.subtitle ? "+" : "");
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("uses the same default marker for the all-active armor bonus and writes dimmed locations literally", () => {
    const armor = cardFromTemplate("m");
    const allActive = { ...armor, armorBonus: shareDefaultArmorBonus };
    const defaultLink = "m/+/+///+/";
    expect(encodeCardShare(allActive)).toBe(defaultLink);
    expect(decodeCardShare(defaultLink)).toEqual(allActive);
    expect(encodeCardShare(armor)).toBe("m/+/+///%2B1%0A:hit-head:+*:hit-arms:*+:hit-body:+:hit-waist:+*:hit-legs:*/");
    expect(decodeCardShare(encodeCardShare(armor))).toEqual(armor);

    for (const armorBonus of ["", undefined]) {
      expect(encodeCardShare({ ...armor, armorBonus })).toBe("m/+/+/");
    }
    expect(decodeCardShare("m/+/+/")).toEqual({ ...armor, armorBonus: undefined });
  });

  it("escapes delimiters and reserved characters in armor bonus text", () => {
    const card = { ...cardFromTemplate("m"), armorBonus: "! +1 / ~ #\n:hit-head:\ud800" };
    const link = encodeCardShare(card);
    expect(link).toBe("m/+/+///!+%2B1+%2F+%7E+%23%0A:hit-head:%ud800/");
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
  });

  it("preserves the published field positions when every Armor Set text field is filled", () => {
    const card = {
      ...cardFromTemplate("m"),
      title: "Title",
      subtitle: "Subtitle",
      content: "Rules",
      footer: "Footer",
      armorBonus: "+2",
    };
    const link = "m/Title/Subtitle/Rules/Footer/%2B2/";
    expect(encodeCardShare(card)).toBe(link);
    expect(decodeCardShare(link)).toEqual(card);
  });

  it.each(["!", "!!"])("preserves %s as literal armor bonus text", (armorBonus) => {
    const card = { ...cardFromTemplate("m"), armorBonus };
    const link = encodeCardShare(card);
    expect(link).toBe(`m/+/+///${armorBonus}/`);
    expect(decodeCardShare(link)).toEqual(card);
  });

  it("round-trips the armor layout, a changed armor bonus, and a Watcher watermark", () => {
    const card = {
      ...cardFromTemplate("m"),
      headerBorder: "#b3b3b3",
      headerWatermarks: ["Fighting art", "Watcher"],
      armorBonus: "+2\n:hit-body:",
      footer: "When attacked",
    } as const satisfies Card;
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("shares every armor banner by its picker value", () => {
    for (const ribbon of Object.values(armorBannerLabels)) {
      const card = { ...cardFromTemplate("m"), armorBonus: shareDefaultArmorBonus, ribbon };
      const link = encodeCardShare(card);
      expect(link.split("/")[0]).toHaveLength(3);
      expect(decodeCardShare(link)).toEqual(card);
    }
  });

  it.each([
    ["Rolling Armor", "l"],
    ["Silk Armor (male)", "m"],
  ] as const)("uses the dedicated banner code for %s", (ribbon, code) => {
    expect(encodeCardSharePrefix({ ...initialCard, ribbon })).toBe("a)" + code);
    expect(decodeCardShare("a)" + code + "/")?.ribbon).toBe(ribbon);
  });

  it("keeps surviving banner share codes and rejects removed codes", () => {
    expect(decodeCardShare("m)Z/Phoenix")?.ribbon).toBe("Phoenix Armor (female)");
    expect(decodeCardShare("m)j/White+Lion")?.ribbon).toBe("White Lion Armor (male)");
    for (const slot of ["D", "E", "F", "G", "k"]) expect(decodeCardShare(`m)${slot}/Removed`)).toBeUndefined();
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
    expect(encoded).toBe("a/Hit+%2F+miss+%2B+%23+%F0%9F%8F%AE//First%0ASecond%09%25uD800%ud800/");
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + encoded).hash)).toEqual(card);
  });

  it("can reuse the options prefix while reading only the edited text", () => {
    const card = { ...initialCard, title: "Edited title", bodyOffset: 2 };
    const textFields = new Set<string | symbol>(["title", "subtitle", "content", "footer", "armorBonus"]);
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

  it.each(["a", "c"] as const)("keeps a hidden armor bonus local on %s", (template) => {
    const standard = cardFromTemplate(template);
    const draft = { ...standard, armorBonus: "+2\n:hit-body:" };
    const link = encodeCardShare(draft);
    expect(link).toBe(encodeCardShare(standard));
    expect(decodeCardShare(link)).toEqual(standard);
    expect(draft.armorBonus).toBe("+2\n:hit-body:");
  });

  it("accepts maximally escaped text up to the card's input limits", () => {
    const card = {
      ...cardFromTemplate("m"),
      title: "ࠀ".repeat(cardTextLimits.title),
      subtitle: "ࠀ".repeat(cardTextLimits.subtitle),
      content: "ࠀ".repeat(cardTextLimits.content),
      footer: "ࠀ".repeat(cardTextLimits.footer),
      armorBonus: "ࠀ".repeat(cardTextLimits.armorBonus),
    };
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("keeps adjacent icon delimiters while escaping a possible text-fragment directive", () => {
    const card = { ...initialCard, content: ":activation:~:movement: and :~:text=example" };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[3]).toBe(":activation:%7E:movement:+and+:%7E:text%3Dexample");
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it("omits every text segment for an empty card", () => {
    const card = { ...initialCard, title: "", subtitle: "", content: "", footer: "" };
    expect(encodeCardShare(card)).toBe("a/");
    expect(decodeCardShare("a/")).toEqual(card);
  });

  it("round trips styling, layout, packed booleans, and numeric typography", () => {
    const card = {
      ...cardFromTemplate("c"),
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
    expect(options[0].toLowerCase()).toBe("c");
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
    [{ background: "Armor set (white)" }, 3],
    [{ headerTop: "#123abc" }, 6],
    [{ headerTop: "#000000" }, 3],
    [{ headerWatermarks: ["Watcher"] }, 3],
    [{ headerWatermarks: ["Ability", "Fighting art", "Impairment", "Strain", "Watcher"] }, 3],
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
    expect(encoded.split("/")[0]).toBe("aJ");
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
    const { invertBody: _invertBody, ...survivors } = cardFromTemplate("r");
    const encoded = encodeCardShare({ ...survivors, textOutline: false });
    expect(encoded.split("/")[0]).toBe("RG");
    expect(decodeCardShare(encoded)).toEqual({ ...survivors, textOutline: false });
  });

  it("uses one shared character for every checkbox combination that reserves footer space", () => {
    const baseline = cardFromTemplate("b");
    for (const edgeRules of [baseline.edgeRules, !baseline.edgeRules]) {
      for (const textOutline of [baseline.textOutline, !baseline.textOutline]) {
        for (const invertBody of [undefined, true]) {
          const card = { ...baseline, edgeRules, textOutline, invertBody, reserveFooterSpace: true };
          const link = encodeCardShare(card);
          expect(link.split("/")[0]).toHaveLength(2);
          expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
        }
      }
    }
  });

  it("starts style codes at A independently of the checkbox mask", () => {
    const card = { ...cardFromTemplate("b"), typeface: "Amplitude" } as const;
    expect(encodeCardShare(card)).toBe("bA///+/");
    expect(decodeCardShare("bA///+/")).toEqual(card);

    const reserved = { ...card, reserveFooterSpace: true };
    expect(encodeCardShare(reserved)).toBe("BIA///+/");
    expect(decodeCardShare("BIA///+/")).toEqual(reserved);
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
      "k/a/b/c/d/",
      "z/a/b/c/d/",
      "a-/a/b/c/d/",
      "a~Z1/a/b/c/d/",
      "a~Nnan/a/b/c/d/",
      "a@_/a/b/c/d/",
      "a9/a/b/c/d/",
      "a9P/",
      "a!Ejq/a/b/c/d/",
      "a;___/a/b/c/d/",
      "aA!/a/b/c/d/",
      "B/",
      "BA/",
      "BQ/",
      "a/a/b/c/d/e/f",
      "a//",
      "h/Clothed+%26+Satiated/Hybrid+Armor+Set/",
      "m/Clothed+%26+Satiated/Hybrid+Armor+Set/~%2B1/",
      "a(_/a/b/c/d",
      "a/a/%F0/c/d/",
      "a/a/%u0000/c/d/",
      "a~E!" + pack("text in options") + "/a/b/c/d/",
      "a~F!" + pack("Custom") + "/a/b/c/d/",
    ]) {
      expect(decodeCardShare(hash), hash).toBeUndefined();
    }
  });
});
