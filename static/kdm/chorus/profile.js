// Example loadouts for this preview. Each attack profile is speed, accuracy, strength, luck.
const unarmed = "Fist & Tooth";
const sword = "Twilight Sword";
const weapons = new Map([
  [unarmed, [2, 8, 0, 1]],
  [sword, [1, 9, 9, 0]],
  ["Lion Beast Katar", [3, 7, 3, 0]],
  ["Bone Axe", [2, 6, 3, 0]],
  ["Cat Gut Bow", [2, 7, 3, 0]],
  ["Scrap Sword", [2, 6, 4, 0]],
  ["Bone Dagger", [3, 7, 2, 1]],
  ["Founding Stone", [2, 7, 1, 0]],
]);
const items = new Map([
  ["Rawhide Headband", "head"],
  ["Rawhide Gloves", "arms"],
  ["Rawhide Vest", "body"],
  ["Rawhide Pants", "waist"],
  ["Rawhide Boots", "legs"],
  ["Cloth", "waist"],
  ["Monster Grease", "drop"],
  ["Bandages", "bandages"],
  ["Dried Acanthus", "leaf"],
  ["Lucky Charm", "clover"],
  ["Cat Eye Circlet", "eye"],
]);
const survivorStats = ["movement", "speed", "accuracy", "strength", "luck", "evasion"];
const attackStats = ["speed", "accuracy", "damage"];
const monsterStats = [...attackStats, "toughness", "movement", "evasion", "luck"];
const basicAttack = { speed: 2, accuracy: 2, damage: 1 };
const cast = [
  {
    name: "Erza",
    color: "#ffa083",
    weapon: sword,
    accuracy: 2,
    strength: 0,
    luck: 0,
    evasion: 1,
    survival: 4,
    insanity: 3,
    armor: [2, 3, 3, 2, 2],
    accessory: "Dried Acanthus",
  },
  {
    name: "Zachary",
    color: "#f2c479",
    weapon: "Lion Beast Katar",
    accuracy: 1,
    strength: 3,
    luck: 1,
    evasion: 0,
    survival: 3,
    insanity: 2,
    armor: [1, 2, 2, 1, 2],
    accessory: "Lucky Charm",
  },
  {
    name: "Allister",
    color: "#b1d5aa",
    weapon: "Bone Axe",
    accuracy: 1,
    strength: 4,
    luck: 0,
    evasion: 2,
    survival: 2,
    insanity: 4,
    armor: [1, 2, 1, 2, 1],
    accessory: "Monster Grease",
  },
  {
    name: "Lucy",
    color: "#97cdf6",
    weapon: "Cat Gut Bow",
    accuracy: 1,
    strength: 2,
    luck: 0,
    evasion: 1,
    survival: 4,
    insanity: 1,
    armor: [1, 1, 2, 1, 1],
    accessory: "Cat Eye Circlet",
  },
  {
    name: "Nora",
    color: "#ceb0ee",
    weapon: "Scrap Sword",
    accuracy: 1,
    strength: 4,
    luck: 1,
    evasion: 0,
    survival: 3,
    insanity: 3,
    armor: [2, 1, 2, 1, 1],
    accessory: "Bandages",
  },
  {
    name: "Iris",
    color: "#79d6cd",
    weapon: "Bone Dagger",
    accuracy: 1,
    strength: 3,
    luck: 1,
    evasion: 1,
    survival: 4,
    insanity: 2,
    armor: [1, 2, 1, 1, 1],
    accessory: "Dried Acanthus",
  },
];

function tokensFor(keys) {
  return Object.fromEntries(keys.map((key) => [key, { positive: 0, negative: 0 }]));
}
function makeParty(setup) {
  return structuredClone(cast).map(({ accessory, ...p }, id) => ({
    ...p,
    id,
    gear: [
      p.weapon,
      "Rawhide Headband",
      accessory,
      "Rawhide Gloves",
      "Rawhide Vest",
      null,
      "Cloth",
      "Rawhide Boots",
      null,
      null,
      null,
      null,
    ],
    bonus: Object.fromEntries(survivorStats.map((key) => [key, 0])),
    tokens: tokensFor(survivorStats),
    movement: 5,
    speed: 0,
    limit: 5,
    affinities: { red: 0, blue: 0, green: 0 },
    artLimit: 3,
    disorderLimit: 3,
    bleeding: 0,
    life: 5,
    perfect: 1,
    moves: 1,
    activations: 1,
    fellIn: setup ? 1 : 3,
    down: !setup && id === 2,
    acted: false,
    surge: false,
    dash: false,
    dodge: false,
    blind: false,
    threat: true,
    priority: false,
    controller: false,
    dead: false,
    gone: false,
    experience: 0,
    courage: 0,
    understanding: 0,
    proficiency: 0,
    notes: "",
  }));
}

const clamp = (n) => Math.max(2, Math.min(10, n));
const net = ({ positive, negative }) => positive - negative;
const totalTokens = (owner) => Object.values(owner.tokens).reduce((n, t) => n + t.positive + t.negative, 0);
function stat(owner, key) {
  const modifier = net(owner.tokens[key]);
  // A positive accuracy token lowers the monster's required die face.
  if (key === "accuracy" && !owner.bonus) return clamp(owner.accuracy - modifier);
  const value = owner[key] + (owner.bonus?.[key] ?? 0) + modifier;
  if (key === "damage" || key === "toughness" || (!owner.bonus && key === "speed")) return Math.max(1, value);
  return key === "movement" ? Math.max(0, value) : value;
}
const availableWeapons = (p) => [...new Set([...p.gear.filter((item) => weapons.has(item)), unarmed])];
const alive = (p) => !p.dead && !p.gone;
const standing = (p) => alive(p) && !p.down;
const threat = (p) => standing(p) && p.threat;
const ready = (p) => standing(p) && !p.acted;
const canSwing = (p) => p.weapon !== sword || (ready(p) && p.moves > 0 && p.activations > 0);

function attack(p, monster) {
  const [speed, accuracy, strength, luck] = weapons.get(p.weapon);
  const hit = clamp(accuracy + stat(monster, "evasion") - stat(p, "accuracy") - Number(p.blind));
  const difficulty = stat(monster, "toughness") - strength - stat(p, "strength");
  const critical = 10 + stat(monster, "luck") - luck - stat(p, "luck");
  return {
    dice: p.weapon === sword ? 1 : Math.max(1, speed + stat(p, "speed")),
    hit: p.perfect ? Math.min(hit, 11 - p.perfect) : hit,
    wound: clamp(difficulty),
    mighty: clamp(difficulty - 2),
    crit: Math.max(2, critical),
  };
}

export {
  unarmed,
  sword,
  weapons,
  items,
  survivorStats,
  attackStats,
  monsterStats,
  basicAttack,
  tokensFor,
  makeParty,
  clamp,
  net,
  totalTokens,
  stat,
  availableWeapons,
  alive,
  standing,
  threat,
  ready,
  canSwing,
  attack,
};
