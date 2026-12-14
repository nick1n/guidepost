import {
  cardDefaults,
  cardHeaderPreset,
  cardHeaderPresetFields,
  cardTypes,
  customCardType,
  isCustomCardType,
  type Card,
} from "./card-model";

type CardTemplate = Partial<Card> &
  Pick<Card, "type" | "title" | "content"> & {
    label?: string;
    shareArmorBonus?: string;
  };
const knockedDown = {
  type: "Custom",
  title: "Knocked Down",
  content:
    "Turn your miniature on its side.\n---\nYou may only spend survival to dodge (remaining knocked down), and cannot spend :activation: activation or :movement: movement.",
  background: "Injury",
  invertBody: true,
} satisfies CardTemplate;

const cardTemplates = {
  a: {
    type: "Ability",
    title: "Analyze",
    subtitle: "understanding epiphany",
    content:
      "At the start of the survivors' turn, if you are standing and adjacent to the monster, reveal the top :deck-ai: card, then place it back on top of the deck.",
    footer: "- Start of the Survivors' Turn -",
    bodySizeStep: "Large",
    edgeRules: true,
  },
  m: {
    shareArmorBonus: "+1\n:hit-head: :hit-arms: :hit-body: :hit-waist: :hit-legs:",
    type: "Armor Set",
    title: "Clothed & Satiated",
    subtitle: "Hybrid Armor Set",
    ribbon: "Clothed & Satiated",
    content: "",
    armorBonus: "+1\n:hit-head: *:hit-arms:* :hit-body: :hit-waist: *:hit-legs:*",
    alignment: "center",
    textOutline: false,
    letterSpacing: -0.5,
  },
  b: {
    label: "Blank (Woe Kusarigama)",
    type: "Custom",
    title: "",
    subtitle: "",
    background: "White",
    ribbon: "None",
    typeface: "Nimbus",
    bodySizeStep: "Autofit",
    letterSpacing: 0,
    alignment: "pretty",
    textOutline: false,
    content: [
      "**Deadly 1**",
      "Gain +1 luck while attacking with this weapon.",
      "This increases the odds of inflicting critical wounds.",
      "**Savage**",
      "After the first critical wound in an attack, cause 1 additional wound. This does not trigger on Impervious hit locations.",
      "**Clobber 10**",
      "Gain +10 strength while attempting to wound a Super-Dense hit location.",
      "**Flinch**",
      "When you wound with this, the monster gains a **flinch token** if it does not already have one. Limit once per round.",
      "**Flinch Token**",
      "When a monster with a flinch token attempts to perform a reaction, cancel that reaction and discard this token. A monster cannot have more than one flinch token.",
    ].join("\n"),
  },
  c: {
    label: "Crafting recipe (Dragon Slayer)",
    type: "Require",
    title: "Dragon Slayer",
    subtitle: ":require: Paint required",
    content: "3x organ\n5x iron",
    bodyColor: "#000000",
    alignment: "left",
    letterSpacing: 0,
  },
  d: {
    type: "Disorder",
    title: "Martyr",
    content:
      "You are **guardless**.\nWhen you die during the showdown, nominate another survivor on the showdown board to gain this disorder.",
    footer: "- When you die -",
  },
  f: {
    type: "Fighting Art",
    title: "Glass Mask",
    content:
      "When you **depart**, you lightly cut your ears, rub blood all over your face, and wait for it to dry.\n\nGain +3 insanity.\n\nIf you have **Face Painting**, you create a seal between your glass mask and armor.\nGain an additional +3 insanity.",
    footer: "- When You Depart -",
    ribbon: "Crimson Crocodile",
  },
  i: {
    type: "Impairment",
    title: "Guardless",
    content: "You may not dodge, block, deflect, or ignore hits.\nAttack rolls can still miss you.",
    bodySizeStep: "Extra large",
    edgeRules: true,
    reserveFooterSpace: true,
  },
  s: {
    type: "Secret Fighting Art",
    title: "Devil's Melody",
    content:
      "**Ballad of the Devil's Melody [4]:**\nGain +10 survival, +10 insanity, +1 movement token, and +1 speed token.\n---\nAt the start of each round, the monster suffers an automatic wound and each survivor suffers a random severe injury.",
    footer: "- At the start of each round -",
    ribbon: "Smog Singers",
  },
  j: {
    type: "Severe Injury",
    title: "Broken Rib",
    subtitle: "severe body injury",
    content: "*It even hurts to breathe.*\n\nSuffer -1 permanent speed.\n\nThis injury is permanent, and can be recorded multiple times.",
    ribbon: "Injury Body",
    bodySizeStep: "Large",
    reserveFooterSpace: true,
  },
  t: {
    type: "Strain",
    title: "Armored Fist",
    subtitle: "fighting art, strain",
    content:
      "Requires Fist & Tooth Proficiency\n---\nYour Fist & Tooth attacks gain strength equal to the current armor value of your arms hit location.",
    footer: "- When You Attack -",
    edgeRules: true,
  },
  r: {
    ...knockedDown,
    label: "Knocked Down (Survivors' Turn)",
    subtitle: "(During Survivors' Turn)",
    headerTop: "#ffb200",
    headerBottom: "#ffb200",
    content: `If you were in the middle of your attack, the remainder of that attack is canceled.\n---\n${knockedDown.content}`,
    footer: "Discard and stand your mini up at the end of the monster's turn.",
  },
  n: {
    ...knockedDown,
    label: "Knocked Down (Monster's Turn)",
    subtitle: "(During Monster's Turn)",
    headerTop: "#ff4800",
    headerBottom: "#ff4800",
    footer: "Flip over at the end of the monster's turn.",
  },
} satisfies Record<string, CardTemplate>;

export type TemplateId = keyof typeof cardTemplates;
export const templateIds = Object.keys(cardTemplates) as TemplateId[];
export const templateOptions = templateIds.map((id) => {
  const { type, title, label }: CardTemplate = cardTemplates[id];
  return { id, label: label ?? `${type} (${title})` };
});

export function templateShareArmorBonus(id: TemplateId) {
  const template: CardTemplate = cardTemplates[id];
  return template.shareArmorBonus;
}

export function cardFromTemplate(id: TemplateId): Card {
  const { type, label: _label, shareArmorBonus: _shareArmorBonus, footer = "", ...fields }: CardTemplate = cardTemplates[id];
  const { background, ribbon } = cardTypes[type];
  const { layout, headerBorder: _headerBorder, ...header } = cardHeaderPreset(type);
  return {
    ...cardDefaults,
    ...header,
    background,
    ribbon,
    ...(layout && { layout }),
    subtitle: type.toLowerCase(),
    footer,
    ...fields,
  };
}

export const initialCard = cardFromTemplate("a");

export function editedCardFields(card: Card, baseline: Card) {
  const keys = Object.keys({ ...baseline, ...card }) as (keyof Card)[];
  const changedType = !isCustomCardType(card.type) && card.type !== baseline.type;
  return keys.filter((key) => {
    // A named preset may share values with the old template but still owns the whole header.
    if (changedType && cardHeaderPresetFields.some((field) => field === key)) return true;
    if (key === "headerWatermarks") return card.headerWatermarks.join() !== baseline.headerWatermarks.join();
    return card[key] !== baseline[key];
  });
}

export function mergeTemplateEdits(template: Card, card: Card, baseline: Card) {
  const edited = editedCardFields(card, baseline);
  const carryEdits = (source: Card): Card => {
    const next = { ...template, ...Object.fromEntries(edited.map((key) => [key, source[key]])) };
    if (isCustomCardType(next.type)) next.type = customCardType(next.layout);
    return next;
  };
  // Retain the old baseline for carried fields so their edits survive subsequent template changes.
  return { card: carryEdits(card), baseline: carryEdits(baseline) };
}
