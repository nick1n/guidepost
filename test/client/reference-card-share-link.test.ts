import { describe, expect, it } from "vitest";
import { ribbonOptionGroups, ribbonOptions, ribbons } from "#lib/kdm/edit/model/ribbons.ts";
import {
  applyCardType,
  backgrounds,
  bodySizeForPreset,
  bodySizeSteps,
  bodyTextColors,
  bodyTypefaces,
  bodyTypography,
  cardAccentColor,
  cardLayouts,
  cardTextLimits,
  cardTypes,
  headerWatermarks,
  type Card,
  type CardType,
} from "#lib/kdm/edit/model/card.ts";
import { decodeCardShare, encodeCardShare, encodeCardSharePrefix } from "#lib/kdm/edit/share/link.ts";
import { cardFromTemplate, initialCard, templateIds } from "#lib/kdm/edit/model/templates.ts";

const pack = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const shareDefaultArmorBonus = "+1\n:hit-head: :hit-arms: :hit-body: :hit-waist: :hit-legs:";
const unreservedPrefix = /^[A-Za-z0-9._~-]+$/;

function expectShareRoundTrip(card: Card) {
  const prefix = encodeCardSharePrefix(card);
  expect(prefix).toMatch(unreservedPrefix);
  const link = encodeCardShare(card);
  expect(link.split("/")[0]).toBe(prefix);
  expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
}

describe("card share links", () => {
  it.each([0, 82])("encodes a %i px bleed margin as a compact numeric option", (bleedMargin) => {
    const card = { ...cardFromTemplate("b"), bleedMargin };
    const link = encodeCardShare(card);
    expect(link.split("/")[0]).toMatch(/^Be[A-Za-z0-9_-]+$/);
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
  });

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

  it("keeps the same template text when adding a footer toggle to other edits", () => {
    const card = { ...cardFromTemplate("i"), typeface: "Arial", textOutline: false, lineHeight: 39.6 } as const;
    const unchecked = { ...card, reserveFooterSpace: undefined };
    const [prefix, ...text] = encodeCardShare(card).split("/");
    const [uncheckedPrefix, ...uncheckedText] = encodeCardShare(unchecked).split("/");
    expect(uncheckedPrefix).toHaveLength(prefix.length + 1);
    expect(uncheckedText).toEqual(text);
    expect(decodeCardShare(encodeCardShare(unchecked))).toEqual(unchecked);
  });

  it("shares an explicitly unchecked footer the same way as an unset footer", () => {
    const card = cardFromTemplate("b");
    expect(encodeCardShare({ ...card, reserveFooterSpace: false })).toBe(encodeCardShare(card));
  });

  // Decode literal links independently of the encoder and current editor presets.
  it.each([
    ["a_V/", "Atnas the Child Eater"],
    ["a_a/", "Seed Pattern"],
    ["a_b/", "Smog Singers"],
    ["a_c/", "Black Knight"],
    ["a_h/", "Screaming God"],
    ["a_i/", "Ancient Butcher"],
    ["a_o/", "Screaming Nukealope"],
    ["a_p/", "Armor set"],
    ["a_q/", "Armor set (white)"],
  ])("uses the background code %s for %s", (link, background) => {
    const card = decodeCardShare(link);
    expect(card?.background).toBe(background);
    if (card) expect(encodeCardShare(card)).toBe(link);
  });

  it.each([
    ["an/", "White Lion"],
    ["a-n/", "Black Lion"],
    ["a-b/", "Red Witches"],
    ["a-z/", "Knowledge (-)"],
    ["a-t/", "Clothed & Satiated"],
  ])("uses the ribbon code %s for %s", (link, ribbon) => {
    const card = decodeCardShare(link);
    expect(card?.ribbon).toBe(ribbon);
    if (card) expect(encodeCardShare(card)).toBe(link);
  });

  it("keeps packed colors, watermark bits and extended watermark indices stable", () => {
    expect(decodeCardShare("a9A9R9i9z.TY/Example/ability/")).toMatchObject({
      title: "Example",
      subtitle: "ability",
      primaryColor: "#000000",
      secondaryColor: "#ffffff",
      accentColor: "#232323",
      bodyColor: "#b3b3b3",
      headerWatermarks: ["Swords", "Watcher"],
    });
    expect(decodeCardShare("a~EECD/")?.headerWatermarks).toEqual(["Watcher", "Strain", "Swords"]);
    expect(decodeCardShare("aJ/")).toMatchObject({ bodySizeStep: "Custom", bodySize: 38, lineHeight: 39.6 });
  });

  it("round-trips an escaped option tag after a checkbox with unchanged text encoding", () => {
    const card = {
      ...initialCard,
      reserveFooterSpace: true,
      headerWatermarks: ["Watcher"],
      content: ":activation:~:movement: and :~:text=example",
    } as const;
    const link = encodeCardShare(card);
    const [prefix, , , content] = link.split("/");
    expect(prefix).toMatch(unreservedPrefix);
    expect(content).toBe(":activation:%7E:movement:+and+:%7E:text%3Dexample");
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
  });

  it("keeps published template text and header presets fixed", () => {
    expect(decodeCardShare("a/+/+/+/+/")).toMatchObject({
      title: "Analyze",
      subtitle: "understanding epiphany",
      footer: "- Start of the Survivors' Turn -",
      type: "Ability",
      primaryColor: "#24acde",
      secondaryColor: "#2365b8",
      headerWatermarks: ["Swords"],
    });
    const card = decodeCardShare("CiC/+/+/+/");
    expect(card).toMatchObject({
      title: "Dragon Slayer",
      type: "Fighting Art",
      primaryColor: "#f76b5d",
      secondaryColor: "#9a302d",
      headerWatermarks: ["Fists"],
    });
    expect(card?.layout).toBeUndefined();
  });

  it.each(Object.entries(bodyTypography))("shares %s at the editor limits and adjacent steps", (field, { min, max, step }) => {
    for (const value of [min, Number((min + step).toFixed(4)), Number((max - step).toFixed(4)), max]) {
      const card = { ...initialCard, [field]: value };
      const prefix = encodeCardSharePrefix(card);
      expect(prefix).toMatch(unreservedPrefix);
      expect(prefix).not.toContain("~");
      expect(decodeCardShare(encodeCardShare(card, prefix))).toEqual(card);
    }
  });

  it.each(Object.entries(bodyTypography))("packs small %s changes alongside another option", (field, { step }) => {
    const origin = initialCard[field as keyof typeof bodyTypography] ?? 0;
    for (const steps of [-2, -1, 1, 2]) {
      const card = { ...initialCard, typeface: "Arial", [field]: Number((origin + steps * step).toFixed(4)) } as const;
      expect(encodeCardSharePrefix(card).length).toBeLessThanOrEqual(4);
      expectShareRoundTrip(card);
    }
  });

  it("preserves imported precision between editor steps", () => {
    const card = { ...initialCard, lineHeight: 39.85, letterSpacing: -0.9375, bodySize: 30.01234, fittedParagraphGap: 12.345 };
    expect(encodeCardSharePrefix(card)).toContain("~");
    expectShareRoundTrip(card);
  });

  it("shares every editor menu choice with an unreserved options prefix", () => {
    const choices = {
      background: backgrounds.filter((value) => value !== "Custom"),
      ribbon: ribbonOptions,
      typeface: bodyTypefaces,
      bodySizeStep: ["Autofit", ...bodySizeSteps.map(({ label }) => label), "Custom"],
      bodyTextColor: Object.keys(bodyTextColors) as Card["bodyTextColor"][],
      alignment: ["balanced", "pretty", "center", "left"],
      layout: [undefined, ...cardLayouts],
      headerWatermarks: [...headerWatermarks.map((value) => [value]), []],
    } satisfies Partial<{ [Field in keyof Card]: ReadonlyArray<Card[Field]> }>;
    for (const [field, values] of Object.entries(choices)) {
      for (const value of values) expectShareRoundTrip({ ...initialCard, [field]: value });
    }
    for (const type of Object.keys(cardTypes) as CardType[]) expectShareRoundTrip(applyCardType({ ...initialCard }, type));
  });

  it("keeps shares compact across single and combined editor changes", () => {
    const links = templateIds
      .filter((id) => id !== "b" && id !== "m" && !cardFromTemplate(id).layout?.endsWith("-action"))
      .flatMap((id) => {
        const baseline = cardFromTemplate(id);
        const { size, lineHeight } = bodySizeForPreset(baseline);
        const customSize = { bodySizeStep: "Custom", bodySize: size, lineHeight } as const;
        const customHeader = {
          type: baseline.layout ? "Custom recipe" : "Custom",
          accentColor: cardAccentColor(baseline),
          primaryColor: "#123abc",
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
          { letterSpacing: (baseline.letterSpacing ?? 0) + bodyTypography.letterSpacing.step },
          { paragraphGap: (baseline.paragraphGap ?? 0) + bodyTypography.paragraphGap.step },
          { ...customSize, bodySize: size + 2 },
          { ...customSize, bodySize: size - 2 },
          { ...customSize, lineHeight: Number((lineHeight + bodyTypography.lineHeight.step).toFixed(4)) },
          { ...customSize, lineHeight: Number((lineHeight - bodyTypography.lineHeight.step).toFixed(4)) },
          customHeader,
          { ...customSize, bodySize: size + 2, alignment: "center", textOutline: !baseline.textOutline },
          { ...customHeader, ribbon: "Red Witches", bodyOffset: 2, typeface: "Arial" },
          {
            ...customSize,
            bodySize: size + 1.125,
            lineHeight: Number((lineHeight + 18 * bodyTypography.lineHeight.step).toFixed(4)),
            bodyOffset: 2,
            horizontalOffset: -2,
            letterSpacing: 0,
          },
        ];
        return edits.map((edit) => {
          const card = { ...baseline, ...edit };
          const link = encodeCardShare(card);
          expect(link.split("/")[0]).toMatch(unreservedPrefix);
          expect(decodeCardShare(link)).toEqual(card);
          return link;
        });
      });
    // These 190 edits follow the same step sizes as the editor controls.
    expect(links.reduce((sum, link) => sum + link.split("/")[0].length, 0)).toBeLessThanOrEqual(520);
    // Include the text segments, where a different template can cost more than it saves in the prefix.
    expect(links.reduce((sum, link) => sum + link.length, 0)).toBeLessThanOrEqual(2541);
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
    const card = { ...armor, title: "", subtitle: "", content: "", footer: "", additionalText: undefined };
    const whitespace = { ...card, title: " ", subtitle: "  ", content: "\t\n", footer: "\n ", additionalText: " " };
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
    expect(prefix).toMatch(unreservedPrefix);
    expect(subtitle).toBe(card.subtitle ? "+" : "");
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("uses the same default marker for the all-active armor bonus and writes dimmed locations literally", () => {
    const armor = cardFromTemplate("m");
    const allActive = { ...armor, additionalText: shareDefaultArmorBonus };
    const defaultLink = "m/+/+///+/";
    expect(encodeCardShare(allActive)).toBe(defaultLink);
    expect(decodeCardShare(defaultLink)).toEqual(allActive);
    expect(encodeCardShare(armor)).toBe("m/+/+///%2B1%0A:hit-head:+*:hit-arms:*+:hit-body:+:hit-waist:+*:hit-legs:*/");
    expect(decodeCardShare(encodeCardShare(armor))).toEqual(armor);

    for (const additionalText of ["", undefined]) {
      expect(encodeCardShare({ ...armor, additionalText })).toBe("m/+/+/");
    }
    expect(decodeCardShare("m/+/+/")).toEqual({ ...armor, additionalText: undefined });
  });

  it("escapes delimiters and reserved characters in armor bonus text", () => {
    const card = { ...cardFromTemplate("m"), additionalText: "! +1 / ~ #\n:hit-head:\ud800" };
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
      additionalText: "+2",
    };
    const link = "m/Title/Subtitle/Rules/Footer/%2B2/";
    expect(encodeCardShare(card)).toBe(link);
    expect(decodeCardShare(link)).toEqual(card);
  });

  it.each(["!", "!!"])("preserves %s as literal armor bonus text", (additionalText) => {
    const card = { ...cardFromTemplate("m"), additionalText };
    const link = encodeCardShare(card);
    expect(link).toBe(`m/+/+///${additionalText}/`);
    expect(decodeCardShare(link)).toEqual(card);
  });

  it("round-trips the armor layout, a changed armor bonus, and a Watcher watermark", () => {
    const card = {
      ...cardFromTemplate("m"),
      accentColor: "#b3b3b3",
      headerWatermarks: ["Fists", "Watcher"],
      additionalText: "+2\n:hit-body:",
      footer: "When attacked",
    } as const satisfies Card;
    expect(decodeCardShare(encodeCardShare(card))).toEqual(card);
  });

  it("assigns main ribbon slots in picker order", () => {
    expect(ribbonOptionGroups.map(({ label }) => label)).toEqual([
      "Core",
      "EOD1",
      "GCE",
      "EOD2",
      "Saviors",
      "Wanderers",
      "Other",
      "Armor sets",
      "Injuries",
      "Knowledge",
    ]);
    const groups = ribbonOptionGroups.filter(({ options }) => typeof ribbons.get(options[0]) === "number");
    const alphabetical = (a: string, b: string) => a.localeCompare(b, "en");
    let slot = 0;
    for (const { options } of groups) {
      expect(options).toEqual([...options].sort(alphabetical));
      for (const name of options) expect(ribbons.get(name)).toBe(slot++);
    }
    expect(slot).toBe(45);
  });

  it("rejects slots beyond the packed ribbon and armor lists", () => {
    expect(decodeCardShare("a-7/")).toBeUndefined();
    expect(decodeCardShare("Mki/Removed")).toBeUndefined();
  });

  it("shares every armor banner by its picker value", () => {
    const armorOptions = ribbonOptionGroups.find(({ label }) => label === "Armor sets")?.options ?? [];
    expect(armorOptions).toHaveLength(35);
    expect(armorOptions).toContain("Clothed & Satiated");
    expect(ribbons.get("Clothed & Satiated")).toBe("portrait");

    let slot = 0;
    for (const ribbon of armorOptions) {
      if (ribbon === "Clothed & Satiated") continue;
      expect(ribbons.get(ribbon)).toEqual(["armor", slot++]);
      const card = { ...cardFromTemplate("m"), additionalText: shareDefaultArmorBonus, ribbon };
      const link = encodeCardShare(card);
      expect(link.split("/")[0]).toHaveLength(3);
      expect(decodeCardShare(link)).toEqual(card);
    }
  });

  it.each([
    ["Phoenix Armor (female)", "V", 21],
    ["White Lion Armor (male)", "h", 33],
    ["Rolling Armor", "Z", 25],
    ["Silk Armor (male)", "d", 29],
  ] as const)("uses the packed banner code and artwork slot for %s", (ribbon, code, slot) => {
    expect(ribbons.get(ribbon)).toEqual(["armor", slot]);
    expect(encodeCardSharePrefix({ ...initialCard, ribbon })).toBe("Ak" + code);
    expect(decodeCardShare("Ak" + code + "/")?.ribbon).toBe(ribbon);
  });

  it("uses consecutive armor slots across the full sheet", () => {
    expect(decodeCardShare("MkD/Cycloid")?.ribbon).toBe("Cycloid Armor (female)");
    expect(decodeCardShare("MkZ/Rolling")?.ribbon).toBe("Rolling Armor");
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
    const textFields = new Set<string | symbol>(["title", "subtitle", "content", "footer", "additionalText"]);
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
    const draft = { ...standard, additionalText: "+2\n:hit-body:" };
    const link = encodeCardShare(draft);
    expect(link).toBe(encodeCardShare(standard));
    expect(decodeCardShare(link)).toEqual(standard);
    expect(draft.additionalText).toBe("+2\n:hit-body:");
  });

  it("accepts maximally escaped text up to the card's input limits", () => {
    const card = {
      ...cardFromTemplate("m"),
      title: "ࠀ".repeat(cardTextLimits.title),
      subtitle: "ࠀ".repeat(cardTextLimits.subtitle),
      content: "ࠀ".repeat(cardTextLimits.content),
      footer: "ࠀ".repeat(cardTextLimits.footer),
      additionalText: "ࠀ".repeat(cardTextLimits.additionalText),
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
    { ribbon: "White Lion" },
    { letterSpacing: 0 },
  ] as const)("adds one character for the common option change %j", (override) => {
    const card = { ...initialCard, ...override };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toHaveLength(2);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it.each([
    [{ ribbon: "Red Witches" }, 3],
    [{ background: "Frogdog" }, 3],
    [{ background: "Armor set (white)" }, 3],
    [{ primaryColor: "#123abc" }, 6],
    [{ primaryColor: "#000000" }, 3],
    [{ headerWatermarks: ["Watcher"] }, 3],
    [{ headerWatermarks }, 3],
    [{ bodyOffset: 2 }, 2],
    [{ bodyOffset: -120 }, 4],
    [{ lineHeight: 39.6 }, 4],
  ] as const)("stores the exact option change %j in a prefix of %i characters", (override, length) => {
    const card = { ...initialCard, ...override };
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toHaveLength(length);
    expect(decodeCardShare(encoded)).toEqual(card);
  });

  it.each([
    [{ primaryColor: "#ababab" }, 4],
    [{ primaryColor: "#aabbcc" }, 5],
    [{ primaryColor: "#ababab", typeface: "Arial", bodyOffset: 2 }, 6],
    [{ primaryColor: "#aabbcc", alignment: "left", textOutline: !initialCard.textOutline }, 7],
    [{ bodyOffset: 2, horizontalOffset: -2 }, 2],
    [{ bodyOffset: 3.25, horizontalOffset: -3.25 }, 4],
    [{ bodySizeStep: "Custom", bodySize: 39.125, lineHeight: 41.4 }, 4],
    [{ primaryColor: "#121212", secondaryColor: "#343434" }, 6],
    [{ primaryColor: "#121212", secondaryColor: "#343434", accentColor: "#565656", bodyColor: "#787878" }, 9],
    [{ primaryColor: "#123abc", secondaryColor: "#133bbe" }, 9],
  ] as const)("compactly shares common edits %j without changing the text", (override, maxLength) => {
    const baseline = { ...initialCard, title: "Hit / miss + #", content: "First\nSecond" };
    const card = { ...baseline, ...override };
    const link = encodeCardShare(card);
    const [prefix, ...text] = link.split("/");
    expect(prefix.length).toBeLessThanOrEqual(maxLength);
    expect(prefix).toMatch(unreservedPrefix);
    expect(text).toEqual(encodeCardShare(baseline).split("/").slice(1));
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
  });

  it.each(templateIds)("shares center alignment for template %s in at most two prefix characters", (id) => {
    const baseline = { ...cardFromTemplate(id), title: "Hit / miss + #", content: "First\nSecond" };
    const card = { ...baseline, alignment: "center" } as const;
    const link = encodeCardShare(card);
    const [prefix, ...text] = link.split("/");
    expect(prefix.length).toBeLessThanOrEqual(2);
    expect(prefix).toMatch(unreservedPrefix);
    expect(text).toEqual(encodeCardShare(baseline).split("/").slice(1));
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
  });

  it.each([{ bodyOffset: 2 }, { horizontalOffset: -2 }, { bodyOffset: 2, horizontalOffset: -2 }])(
    "packs custom typography with offsets %j and preserves escaped text",
    (offsets) => {
      const baseline = { ...initialCard, title: "Hit / miss + #", content: "First\nSecond" };
      for (const letterSpacing of [baseline.letterSpacing, 0]) {
        const card = {
          ...baseline,
          ...offsets,
          bodySizeStep: "Custom",
          bodySize: 39.125,
          lineHeight: 41.4,
          letterSpacing,
        } as const;
        const link = encodeCardShare(card);
        const [prefix, ...text] = link.split("/");
        expect(prefix.length).toBeLessThanOrEqual(4);
        expect(prefix).toMatch(unreservedPrefix);
        expect(text).toEqual(encodeCardShare(baseline).split("/").slice(1));
        expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + link).hash)).toEqual(card);
        expectShareRoundTrip({ ...card, typeface: "Arial", alignment: "center", reserveFooterSpace: true });
        expectShareRoundTrip({ ...card, bleedMargin: 67 });
      }
    },
  );

  it.each([
    [{ primaryColor: "#123abc", secondaryColor: "#123abc", accentColor: "#123abc", bodyColor: "#123abc" }, 7],
    [{ primaryColor: "#123abc", secondaryColor: "#789abc", accentColor: "#de6789", bodyColor: "#cdef12" }, 18],
    [{ letterSpacing: -0.95 }, 3],
    [{ bodySizeStep: "Custom", bodySize: 37.125, lineHeight: 42.125, bodyOffset: 2, horizontalOffset: -2, letterSpacing: 0 }, 16],
    [{ typeface: "Arial", alignment: "left", bodyTextColor: "dark", bodySizeStep: "Small" }, 3],
    [{ bodySize: 32.5, bodyOffset: 6, horizontalOffset: -6, paragraphGap: 34 }, 7],
  ] as const)("compactly shares the edits %j", (override, maxLength) => {
    const card = { ...initialCard, ...override };
    const share = encodeCardShare(card);
    expect(decodeCardShare(new URL("https://example.com/kdm/edit/#" + share).hash)).toEqual(card);
    expect(share.split("/")[0].length).toBeLessThanOrEqual(maxLength);
    expect(share.split("/")[0]).toMatch(unreservedPrefix);
  });

  it("packs three numeric typography deltas together", () => {
    const card = {
      ...initialCard,
      bodyOffset: 2.25,
      horizontalOffset: -2.25,
      paragraphGap: (initialCard.paragraphGap ?? 0) + bodyTypography.paragraphGap.step,
    };
    const share = encodeCardShare(card);
    expect(decodeCardShare(share)).toEqual(card);
    expect(share.split("/")[0].length).toBeLessThanOrEqual(6);
  });

  it.each(templateIds)("shares an outline toggle for template %s in one prefix character", (id) => {
    const baseline = cardFromTemplate(id);
    const card = { ...baseline, textOutline: !baseline.textOutline };
    const link = encodeCardShare(card);
    expect(link.split("/")[0]).toHaveLength(1);
    expect(decodeCardShare(link)).toEqual(card);
  });

  it.each(templateIds)("shares an edge rules toggle for template %s in one prefix character", (id) => {
    const baseline = cardFromTemplate(id);
    const card = { ...baseline, edgeRules: !baseline.edgeRules };
    const link = encodeCardShare(card);
    expect(link.split("/")[0]).toHaveLength(1);
    expect(decodeCardShare(link)).toEqual(card);
  });

  it("stores a named header change in a three-character prefix", () => {
    const card = { ...initialCard, type: "Disorder", primaryColor: "#272727", secondaryColor: "#2c2e3b", headerWatermarks: [] } as const;
    const encoded = encodeCardShare(card);
    expect(encoded.split("/")[0]).toBe("AiB");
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
    const card = { ...initialCard, headerWatermarks: ["Strain", "Swords", "Strain"] } as const;
    expectShareRoundTrip(card);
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

  it.each(["a@B/", "m)Z/Phoenix", "a9A9R9i9z(R/Example/ability/", "a[yk/", "a]aZ/", "$/"])(
    "rejects a literal reserved character in the options prefix %s",
    (link) => expect(decodeCardShare(link)).toBeUndefined(),
  );

  it.each(["u", "v", "w", "x", "y"] as const)("keeps the text of action %s compact after style edits", (id) => {
    const card = cardFromTemplate(id);
    for (const edit of [{ alignment: "center" }, { bodySizeStep: "Small" }, { ribbon: "The Watcher" }] as const) {
      const link = encodeCardShare({ ...card, ...edit });
      expect(link.length).toBeLessThanOrEqual(12);
      expect(decodeCardShare(link)).toEqual({ ...card, ...edit });
    }
  });

  it("round trips edited action details", () => {
    expectShareRoundTrip({ ...cardFromTemplate("v"), primaryColor: "#ce5402", secondaryColor: "#1a2b3c", accentColor: "#243744" });
    expectShareRoundTrip({ ...cardFromTemplate("v"), subtitle: ":endeavor: :endeavor: Dance\n:require: Song / Dance" });
    expectShareRoundTrip({ ...cardFromTemplate("y"), additionalText: "Art & music", subtitle: "Educate" });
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
      "Ai_/a/b/c/d/",
      "aA./",
      "aA._/",
      "a9/a/b/c/d/",
      "a9P/",
      "a3AAAAAAAAAAAAAAA/",
      "a3AAAAAAAAAAAAAAA.A/",
      "a4/",
      "a4_/",
      "a5/",
      "A6/",
      "A6A/",
      "a8_/",
      "a[/",
      "a[A/",
      "Ag/",
      "AgA/",
      "a]/",
      "a]A/",
      "Ah/",
      "AhA/",
      "a|B/",
      "AfB/",
      "a'PAA/",
      "ATPAA/",
      "AQEjq/a/b/c/d/",
      "AZ___/a/b/c/d/",
      "aA.A/a/b/c/d/",
      "BA/",
      "BQ/",
      "a/a/b/c/d/e/f",
      "a//",
      "h/Clothed+%26+Satiated/Hybrid+Armor+Set/",
      "m/Clothed+%26+Satiated/Hybrid+Armor+Set/~%2B1/",
      "Aj_/a/b/c/d",
      "a/a/%F0/c/d/",
      "a/a/%u0000/c/d/",
      "a~E.A" + pack("text in options") + "/a/b/c/d/",
      "a~F.A" + pack("Custom") + "/a/b/c/d/",
    ]) {
      expect(decodeCardShare(hash), hash).toBeUndefined();
    }
  });
});
