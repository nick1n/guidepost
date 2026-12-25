const zones = ["Head", "Arms", "Body", "Waist", "Legs"];
const labels = {
  movement: "Move",
  speed: "Speed",
  accuracy: "Acc",
  strength: "Str",
  luck: "Luck",
  evasion: "Eva",
  toughness: "Tough",
  damage: "Dmg",
};
const acts = { Dodge: "dodge", Encourage: "flying-flag", Surge: "zap", Dash: "sprint", Endure: "shield-reflect" };
const art = {
  "Fist & Tooth": "fist",
  "Twilight Sword": "two-handed-sword",
  "Lion Beast Katar": "hook-swords",
  "Bone Axe": "battle-axe",
  "Cat Gut Bow": "pocket-bow",
  "Scrap Sword": "broadsword",
  "Bone Dagger": "plain-dagger",
  "Founding Stone": "rock",
  "Rawhide Headband": "headband-knot",
  "Rawhide Gloves": "gloves",
  "Rawhide Vest": "leather-vest",
  "Rawhide Pants": "armored-pants",
  "Rawhide Boots": "leather-boot",
  Cloth: "loincloth",
  "Monster Grease": "oily-spiral",
  Bandages: "bandage-roll",
  "Dried Acanthus": "leaf-skeleton",
  "Lucky Charm": "clover",
  "Cat Eye Circlet": "eyeball",
};
const notes = [
  "Fighting arts",
  "Abilities",
  "Disorders",
  "Impairments",
  "Cursed gear",
  "Notes",
  "Family",
  "History & deeds",
  "Monsters hunted",
];
const traits = {
  "Mighty Strike": "On a perfect hit, gain +2 strength until the attack ends.",
  Piercer:
    "Against Knights, daggers and swords gain Precision 1. On a perfect hit, the first hit location you resolve suffers an automatic critical wound.",
  "Infinite Lives":
    "When you would gain a fighting art or disorder, gain a lifetime instead. Take a new name and a once-per-lifetime reroll.",
  Analyze: "If adjacent at the start of the survivors’ turn, reveal the top AI card and return it.",
  Stalwart: "Ignore knockdown from brain trauma or intimidation.",
  "Binge Eating": "You need consumable gear to depart.",
  Partner: "On arrival, you and your partner gain survival up to the limit.",
  "Twilight Sword": "Slow limits the attack to one die. Cumbersome uses movement and activation during your act.",
};
const wounds = {
  Head: [
    ["Intracranial hemorrhage", 1],
    ["Deaf", 1],
    ["Blind", 2],
    ["Shattered jaw", 1],
  ],
  Arms: [
    ["Dismembered arm", 2],
    ["Ruptured muscle", 2],
    ["Contracture", 5],
    ["Broken arm", 2],
  ],
  Body: [
    ["Gaping chest wound", 5],
    ["Destroyed back", 1],
    ["Broken rib", 5],
  ],
  Waist: [
    ["Intestinal prolapse", 1],
    ["Warped pelvis", 2],
    ["Destroyed genitals", 1],
    ["Broken hip", 2],
  ],
  Legs: [
    ["Dismembered leg", 2],
    ["Hamstrung", 1],
    ["Broken leg", 2],
  ],
};
const restrictions = [
  "Cannot gain survival",
  "Cannot spend survival",
  ...Object.keys(acts).map((name) => "Cannot " + name.toLowerCase()),
  "Cannot consume",
  "Cannot activate weapons",
  "Cannot activate two-handed weapons",
  "Cannot activate 2+ strength gear",
  "Cannot use fighting arts",
  "Cannot use abilities",
  "Cannot use weapon proficiency",
  "Cannot be intimate",
];
const milestones = {
  experience: ["Hunt XP", 16, [2, 6, 10, 15]],
  proficiency: ["Proficiency", 8, [3, 8]],
  courage: ["Courage", 9, [3, 9]],
  understanding: ["Understanding", 9, [3, 9]],
};
function newRecord(p) {
  const text = Object.fromEntries(notes.map((key) => [key, ""]));
  if (p.id === 0) {
    text["Fighting arts"] = "Mighty Strike\nPiercer";
    text.Abilities = "Analyze\nStalwart\nPartner\nInfinite Lives";
    text.Disorders = "Binge Eating";
    text.Family = "Zachary (partner)";
  }
  return {
    ...p,
    text,
    experience: [6, 4, 8, 3, 7, 1][p.id],
    proficiency: 3,
    courage: 3,
    understanding: 3,
    specialty: ["Sword", "Katar", "Axe", "Bow", "Sword", "Dagger"][p.id],
    used: [],
    injuries: {},
    conditions: [],
    light: Array(5).fill(false),
    heavy: Array(5).fill(false),
    brain: false,
    reroll: true,
    wounded: false,
    skip: false,
    retired: false,
    year: 1,
    death: "",
    nickname: "",
    sex: "",
    armorSet: "",
  };
}
export { zones, labels, acts, art, notes, traits, wounds, restrictions, milestones, newRecord };
