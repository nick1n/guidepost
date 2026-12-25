import {
  makeParty,
  tokensFor,
  basicAttack,
  monsterStats,
  survivorStats,
  attack,
  stat,
  net,
  clamp,
  totalTokens,
  weapons,
  availableWeapons,
  unarmed,
  sword,
  standing,
  threat,
  ready,
  canSwing,
  alive,
} from "../chorus/profile.js";
import { zones, labels, acts, art, notes, traits, wounds, restrictions, milestones, newRecord } from "./records.js";
const board = document.getElementById("board");
const modal = document.querySelector("dialog");
const announce = document.getElementById("change");
const glyphs = JSON.parse(document.getElementById("glyphs").textContent);
const wide = matchMedia("(min-width: 1024px)");
const params = new URLSearchParams(location.search);
const phases = { departure: "Departure", arrival: "Arrival", monster: "Monster’s turn", survivors: "Survivors’ turn" };
const tabs = ["Fight", "Gear", "Record"];
const actions = Object.keys(acts);
const snapshot = [];
let layout;
function fresh() {
  const phase = Object.hasOwn(phases, params.get("phase")) ? params.get("phase") : "survivors";
  const setup = phase === "departure" || phase === "arrival";
  const count = Number(params.get("party"));
  return {
    start: phase === "survivors",
    count: [4, 5, 6].includes(count) ? count : 5,
    phase,
    round: setup ? 1 : 3,
    monster: {
      ...basicAttack,
      life: setup ? 15 : 9,
      maxLife: 15,
      toughness: 12,
      movement: 7,
      evasion: 0,
      luck: 0,
      tokens: tokensFor(monsterStats),
    },
    people: makeParty(setup).map(newRecord),
  };
}
let state = fresh();
let selected = 0;
const initialTab = tabs.find((t) => t.toLowerCase() === params.get("tab")) ?? (wide.matches ? "Gear" : "Fight");
let tab = initialTab;
let armorView = state.phase === "monster";
let under = false;
let layers = [];
const scrollPositions = [];
let dialogDepth = 0;
let slot = null;
let opener;
const people = () => state.people.slice(0, state.count);
const current = () => state.people[selected];
const monster = () => state.monster;
const escapeText = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const title = (s) => s[0].toUpperCase() + s.slice(1);
const icon = (type) => `<svg class="icon" aria-hidden="true"><use href="#i-${type}"></use></svg>`;
const kd = (type) => `<span class="kd" aria-hidden="true">${escapeText(glyphs[type])}</span>`;
const btn = (cmd, body, cls = "", label = "", pressed, disabled = false) =>
  `<button type="button" data-cmd="${cmd}" class="${cls}" ${label ? `aria-label="${escapeText(label)}"` : ""} ${pressed === undefined ? "" : `aria-pressed="${pressed}"`} ${disabled ? "disabled" : ""}>${body}</button>`;
function delta(owner, key) {
  const t = owner.tokens[key];
  if (!t.positive && !t.negative) return "";
  const value = net(t);
  const sign = value > 0 ? "+" : "";
  return `<sup class="${value < 0 ? "pink" : "green"}" title="${t.positive} positive and ${t.negative} negative tokens">${value ? sign + value : "±"}</sup>`;
}
function tokenCount(owner) {
  const n = totalTokens(owner);
  return n ? `<span class="tokens">${n}<span class="visually-hidden"> tokens</span></span>` : "";
}
function metrics(owner, keys) {
  const lion = owner === monster();
  const joined = layout.vertical && lion;
  const cells = keys
    .map((key) => {
      const suffix = lion && key === "accuracy" ? "+" : "";
      const n = stat(owner, key) + suffix;
      if (joined) return `<span><small>${labels[key]}</small><strong>${n}${delta(owner, key)}</strong></span>`;
      return btn(
        `edit:${lion ? "monster" : "stats"}:${key}`,
        `<small>${labels[key]}</small><strong>${n}${delta(owner, key)}</strong>`,
        "",
        `Edit ${key}, ${n}`,
      );
    })
    .join("");
  if (joined) return btn("edit:monster", cells, "metrics");
  return `<div class="metrics">${cells}</div>`;
}
function top() {
  const m = monster();
  const life = Array.from({ length: m.maxLife }, (_, i) => `<i class="${i < m.life ? "filled" : ""}"></i>`).join("");
  return `<header>
    <div class="top"><h1>${kd("lantern")}Showdown</h1>
      ${btn("edit:round", `Round ${state.round} ${icon("chevron-down")}`, "round")}
      ${btn("undo", icon("undo-2") + "<span>Undo</span>", "tool undo", "Undo", undefined, !snapshot.length)}
      ${btn("edit:log", icon("rotate-ccw-clock") + "<span>History</span>", "tool", "History")}
    </div>
    <div class="beast">
      <img src="../../lantern/white-lion.webp" alt="">
      ${btn(
        "edit:monster",
        `<span class="lion-title">White Lion <span class="level">${kd("star")} 2</span>${tokenCount(m)}</span>
      <span class="life"><span class="track">${life}</span><b>${m.life} / ${m.maxLife}</b></span>`,
        "lion",
        `White Lion level 2, ${m.life} of ${m.maxLife} life, edit monster`,
      )}
      ${metrics(m, monsterStats)}
      ${btn("edit:monster", icon("sliders-horizontal"), "settings", "Monster profile and tokens")}
    </div>
  </header>`;
}
function face(n) {
  if (n > 10) return "None";
  return `${kd(n === 10 ? "roll-10" : `roll-${n}-plus`)}<span class="visually-hidden">${n}${n === 10 ? "" : "+"}</span>`;
}
function targets(p) {
  if (!standing(p)) return `<span class="missing">Cannot act</span>`;
  if (p.conditions.includes("Cannot activate weapons") && p.weapon !== unarmed) return `<span class="missing">Weapon locked</span>`;
  if (!canSwing(p)) return `<span class="missing">Needs full act</span>`;
  const a = attack(p, monster());
  return `<b>${a.dice}</b><span>${face(a.hit)}</span><span>${face(a.wound)}</span><span>${face(a.crit)}</span>`;
}
function boxes(p, i) {
  return `<span class="marks">${i ? `<i class="${p.light[i] ? "marked" : ""}"></i>` : ""}<i class="heavy ${p.heavy[i] ? "marked" : ""}"></i></span>`;
}
function armor(p, withLocations = false) {
  return zones
    .map((z, i) => {
      const n = p.armor[i];
      const label = `${p.name}, ${z}, ${n} armor${p.light[i] ? ", light injury" : ""}${p.heavy[i] ? ", heavy injury" : ""}. Take ${stat(monster(), "damage")} damage`;
      return btn(
        `hit:${p.id}:${i}`,
        `${withLocations ? kd("location-" + z.toLowerCase()) : ""}<span class="shield"><svg viewBox="0 0 32 36" aria-hidden="true"><path d="M16 2Q23 5 30 5C30 19 28 27 16 34Q2 27 2 5Q9 5 16 2Z"/></svg><b>${n}</b></span>${boxes(p, i)}`,
        p.heavy[i] ? "severe" : "",
        label,
        undefined,
        !alive(p),
      );
    })
    .join("");
}
function posture(p) {
  if (!alive(p)) return p.gone ? "Gone" : "Dead";
  if (p.down) return "Down";
  if (!p.threat) return "Safe";
  if (p.priority) return "Priority";
  return "Standing";
}
function row(p) {
  const id = p.id;
  const active = id === selected;
  const defending = state.phase === "monster";
  const value = clamp(monster().accuracy - net(monster().tokens.accuracy) + stat(p, "evasion"));
  const hit = threat(p) ? `Hit on ${value}+` : posture(p);
  const name = `<span>${escapeText(p.name)}</span>${p.bleeding ? `<small class="pink">${icon("droplet")}${p.bleeding}</small>` : ""}`;
  const weapon = btn(
    `swap:${id}`,
    `<span>${p.weapon === "Lion Beast Katar" ? 'Lion <span class="long-name">Beast </span>Katar' : escapeText(p.weapon)}</span>${icon("arrow-left-right")}`,
    "swap",
    `Switch ${p.name}’s weapon, ${p.weapon}`,
  );
  const resource = (key, cls) => btn(`spend:${id}:${key}`, p[key], cls, `Decrease ${p.name}’s ${key}, ${p[key]} left`, undefined, !p[key]);
  const toggler = btn(`act:${id}`, `<span>${p.acted ? icon("check") : ""}</span>`, "act", `Mark ${p.name} acted`, p.acted, !standing(p));
  return `<div class="line ${active ? "selected" : ""} ${standing(p) ? "" : "down"}">
    <div class="identity">
      ${btn(`down:${id}`, standing(p) ? "<i></i>" : icon("falling"), "posture " + (threat(p) ? "green" : "quiet"), `${p.name}, ${posture(p)}. ${p.down ? "Stand up" : "Knock down"}`, p.down, !alive(p))}
      ${btn(`pick:${id}`, name, "name", `Show ${p.name}’s record`, active)}
      ${standing(p) && !(wide.matches ? defending : armorView) ? weapon : btn(`pick:${id}`, hit, "hint", `${p.name}, ${hit}`)}
    </div>
    ${resource("survival", "survival")}${resource("insanity", "insanity")}
    <div class="targets">${targets(p)}</div>
    <div class="armor">${armor(p)}</div>
    ${defending && wide.matches ? survivalAction(p, "Dodge", true) : toggler}
  </div>`;
}
function roster() {
  const defending = state.phase === "monster";
  const n = people().filter(defending ? threat : ready).length;
  return `<section class="party ${armorView ? "defense" : "attack"}" aria-label="Survivors">
    <div class="phase">
      ${btn("edit:round", phases[state.phase] + icon("chevron-down"), "phase-name")}
      <span class="count">${n} ${defending ? "threats" : "ready"}</span>
      <div class="view-switch">${btn("view:attack", "Attack", "", "", !armorView)}${btn("view:armor", "Armor", "", "", armorView)}</div>
    </div>
    <div class="line legend"><span>Survivor</span>
      ${btn("edit:vitals", icon("flame"), "", "Survival and armor for " + current().name)}
      ${btn("edit:vitals", icon("brain"), "", "Insanity and brain injury for " + current().name)}
      <div class="targets"><span>Dice</span><span>Hit</span><span>Wound</span><span>Crit</span></div>
      <div class="armor">${zones.map((z) => `<span title="${z}">${kd("location-" + z.toLowerCase())}<span class="visually-hidden">${z}</span></span>`).join("")}</div>
      <span class="act">${defending && wide.matches ? "Dodge" : "Acted"}</span>
    </div>
    ${people().map(row).join("")}
  </section>`;
}
function survivalAction(p, action, compact = false) {
  const spent = p.used.includes(action);
  const locked = p.conditions.includes("Cannot " + action.toLowerCase()) || p.conditions.includes("Cannot spend survival");
  const disabled = !spent && (!p.survival || !alive(p) || locked);
  let symbol = action === "Surge" ? kd("activation") : icon(acts[action]);
  if (spent) symbol = icon("check");
  else if (locked) symbol = icon("lock-keyhole");
  return btn(
    `use:${p.id}:${action}`,
    symbol + (compact ? "" : `<span>${action}</span>`),
    compact ? "act dodge" : "",
    `${p.name}, ${spent ? "undo" : "spend 1 survival for"} ${action}`,
    spent,
    disabled,
  );
}
function actionBar(p) {
  return `<div class="actions">${actions.map((name) => survivalAction(p, name)).join("")}</div>`;
}
function sizePicker() {
  return `<div class="size"><b>${state.count} survivors</b>${[4, 5, 6].map((n) => btn(`size:${n}`, n, "", `${n} survivors`, state.count === n)).join("")}</div>`;
}
function dock() {
  const next = { departure: "Arrival", arrival: "Begin showdown", monster: "Survivors’ turn", survivors: "Next round" };
  return `<footer><div class="dock">${sizePicker()}
    ${btn("wound", kd("swords") + "Wound", "wound", "Wound White Lion", undefined, !monster().life)}
    ${btn("next", next[state.phase] + icon("arrow-right"), "primary")}
    ${btn("edit:menu", icon("menu"), "menu", "Showdown menu")}</div></footer>`;
}

function cues() {
  const list = [];
  for (const p of people()) {
    if (!alive(p)) continue;
    const owns = (group, rule) => p.text[group].split("\n").some((line) => line.trim() === rule);
    const ability = (key) => owns("Abilities", key) && !p.conditions.includes("Cannot use abilities");
    const add = (glyph, title, description = traits[title]) => list.push({ who: p.id, glyph, title, description });
    if (state.phase === "departure" && owns("Disorders", "Binge Eating")) add("deck-lantern", "Binge Eating");
    if (state.phase === "arrival" && ability("Partner")) add("lantern", "Partner");
    if ((state.phase === "monster" || p.down) && ability("Stalwart")) add("eye", "Stalwart");
    if (state.phase === "survivors" && standing(p)) {
      if (ability("Analyze") && state.start) add("eye", "Analyze", "If adjacent, reveal and return the top AI card.");
      if (owns("Fighting arts", "Mighty Strike") && !p.conditions.includes("Cannot use fighting arts"))
        add("swords", "Mighty Strike", `Perfect hit? Add 2 strength. Wound on ${attack(p, monster()).mighty}+.`);
      if (p.weapon === sword && canSwing(p)) add("swords", sword, "Slow and cumbersome. Use both movement and activation.");
    }
    if (p.conditions.length) add("persistent-injury", "Impairments", p.conditions.join(", ") + ".");
  }
  if (state.phase === "monster") {
    const names = people()
      .filter(threat)
      .map((p) => p.name);
    list.push({ glyph: "swords", title: `${names.length} threats`, description: names.join(", ") || "No standing threats." });
  }
  if (!list.length)
    list.push({ glyph: "lantern", title: phases[state.phase], description: snapshot.at(-1)?.label ?? "No changes recorded." });
  return list;
}
let cueIndex = 0;
function reminders() {
  const list = cues();
  const count = wide.matches && !layout.vertical ? 2 : 1;
  const pages = Math.ceil(list.length / count);
  const page = cueIndex % pages;
  const visible = list.slice(page * count, page * count + count);
  const cards = visible
    .map(({ who, glyph, title, description }) => {
      const name = who === undefined ? "" : `<small>${escapeText(state.people[who].name)}</small>`;
      return btn(
        "edit:cues",
        `${kd(glyph)}<span class="tag"><b>${title}</b>${name}</span><span class="message">${escapeText(description)}</span>`,
        "cue",
      );
    })
    .join("");
  const more = pages > 1 ? btn("cue", `<small>${page + 1}/${pages}</small>${icon("chevron-right")}`, "more", "Next reminder") : "";
  return `<section aria-label="Reminders" class="reminders"><div>${cards}</div>${more}</section>`;
}
function tabsFor(p, shown) {
  return `<div class="sheet-title">
    ${btn(`down:${p.id}`, `${standing(p) ? "<i></i>" : icon("falling")}<strong>${escapeText(p.name)}</strong><small>${posture(p)}</small>`, "standing " + (standing(p) ? "green" : "pink"), `${p.name}, ${posture(p)}. Change posture`, p.down, !alive(p))}
    <div class="tabs">${tabs.map((name) => btn("tab:" + name, name, "", "", name === shown)).join("")}</div>
    ${btn("edit:sheet", icon("maximize-2"), "expand", "Expand survivor sheet")}
  </div>`;
}
function sub(label, cmd, more = "Edit") {
  return `<div class="sub"><h3>${label}</h3>${cmd ? btn(cmd, more + icon("chevron-right"), "link") : ""}</div>`;
}
function toggle(p, key, name) {
  return btn("flag:" + key, `<span>${p[key] ? icon("check") : ""}</span>${name}`, "flag", "", !!p[key]);
}
function fight(p, expanded, inline) {
  const brief = `<div class="totals">${metrics(p, survivorStats)}</div>`;
  if (!expanded) return brief;
  const [speed, acc, str, luck] = weapons.get(p.weapon);
  const weapon = `<div class="weapon-line">${btn("edit:weapon", icon(art[p.weapon]) + escapeText(p.weapon) + icon("chevron-down"), "weapon")}
      ${btn("swap:" + p.id, icon("arrow-left-right"), "switch", "Switch weapon")}
    </div>
    <p class="base">${speed} ${speed === 1 ? "die" : "dice"}, ${acc}+ accuracy, ${str} strength, ${luck} luck</p>
    `;
  if (inline) {
    return `${brief}${weapon}
      <div class="flags">${toggle(p, "blind", "Blind spot")}${toggle(p, "priority", "Priority target")}</div>
      ${jump("vitals", "Vital signs & armor", p.bleeding + " bleeding")}
      ${jump("status", "Status", posture(p))}
      ${jump("stats", "Attributes & tokens", tokenCount(p))}
      ${jump("reference", "Fighting arts & abilities")}`;
  }
  return `${brief}${weapon}<div class="strike"><div class="legend targets"><span>Dice</span><span>Hit</span><span>Wound</span><span>Crit</span></div>
      <div class="targets">${targets(p)}</div></div>
    ${vitalButtons(p)}
    ${sub("Status", "edit:status", "All")}
    <div class="flags">${toggle(p, "blind", "Blind spot")}${toggle(p, "priority", "Priority target")}${toggle(p, "down", "Knocked down")}${toggle(p, "acted", "Acted")}</div>
    ${jump("stats", "Attributes & tokens", tokenCount(p))}
    ${jump("reference", "Fighting arts & abilities")}`;
}
function vitalButtons(p) {
  return `${sub("Vital signs", "edit:vitals")}
    <div class="vital-buttons">${["survival", "insanity"].map((k) => btn(`spend:${p.id}:${k}`, `${icon(k === "survival" ? "flame" : "brain")} ${title(k)} <b>${p[k]}</b>${icon("minus")}`, "", `Decrease ${k}`, undefined, !p[k])).join("")}</div>
    <div class="locations"><div class="armor legend">${zones.map((zone) => `<span>${zone}</span>`).join("")}</div><div class="armor">${armor(p)}</div></div>`;
}
function gear(p, expanded, inline) {
  const tiles = p.gear.map((name, i) => {
    const equipped = name === p.weapon;
    const body = name ? `${icon(art[name])}<span>${escapeText(name)}</span>` : icon("plus");
    const pos = i < 9 ? `Slot ${i + 1}` : `Trinket ${i - 8}`;
    return btn(
      "slot:" + i,
      body,
      `${name ? "filled" : ""} ${equipped ? "equipped" : ""}`,
      `${pos}, ${name ?? "empty"}${equipped ? ", equipped" : ""}`,
      slot === i,
    );
  });
  const back = notes
    .map((key, i) => btn("edit:note:" + i, `<b>${key}</b><small>${escapeText(p.text[key] || "Add note")}</small>`))
    .join("");
  const grid = under ? back : tiles.slice(0, 9).join("");
  const choice = slot === null ? null : p.gear[slot];
  const equip = weapons.has(choice)
    ? btn("equip:" + slot, p.weapon === choice ? "Equipped" : "Equip", "", "", undefined, p.weapon === choice)
    : "";
  const tools = choice
    ? `<div class="slot-tools">${equip}${btn("edit:picker", "Replace")}${btn("remove", "Remove", "pink")}</div>`
    : btn("equip:fist", `${icon("fist")} Fist & Tooth <i></i>`, "fist", "Use Fist & Tooth", p.weapon === unarmed);
  const flipGrid = btn(
    "under",
    icon(under ? "layout-grid" : "book-open") + (under ? "Return to gear" : "Under the grid"),
    "unfold",
    "",
    under,
  );
  const more = inline ? btn("edit:sheet", "Gear details" + icon("chevron-right"), "unfold") : "";
  const gridView = `<div class="gear-main"><div class="grid ${under ? "under" : ""}">${grid}</div>
    ${under ? btn("edit:reference", "Fighting arts & abilities" + icon("chevron-right"), "box") : tools}
    <div class="gear-links">${flipGrid}${more}</div></div>`;
  if (inline || under) return gridView;
  return `${gridView}
    <p>Tap a piece, then another slot to move or swap it.</p>
    <h3>Trinkets & baubles</h3><div class="grid trinkets">${tiles.slice(9).join("")}</div>
    ${jump("stats", "Gear bonuses", tokenCount(p))}${jump("affinity", "Armor set & affinities")}`;
}
function jump(cmd, label, hint = "") {
  return btn("edit:" + cmd, `${label}<span>${hint}</span>${icon("chevron-right")}`, "jump");
}
function track(p, key) {
  const [name, max, levels] = milestones[key];
  return `<div class="progress"><b>${name} <small>${p[key]} / ${max}</small></b>
    <div class="pips">${Array.from({ length: max }, (_, i) => btn(`pip:${key}:${i + 1}`, "", levels.includes(i + 1) ? "level-pip" : "", `Set ${name} to ${i + 1}`, i < p[key])).join("")}</div></div>`;
}
function record(p, progress = track) {
  return `${sub("Development", "edit:bio", "Identity")}
    ${Object.keys(milestones)
      .map((k) => progress(p, k))
      .join("")}
    <div class="flags">${toggle(p, "reroll", "Reroll available")}${toggle(p, "wounded", "Wounded monster")}</div>
    ${jump("reference", "Fighting arts & abilities")}
    ${jump("injuries", "Permanent injuries", Object.values(p.injuries).reduce((a, b) => a + b, 0) || "")}
    ${jump("restrictions", "Showdown impairments", p.conditions.length || "")}
    ${jump("status", "Status & survival actions")}
    ${jump("story", "Family, notes & chronicle")}
    ${jump("bio", "Proficiency", escapeText(p.specialty))}`;
}
function sheet(p, expanded = true, inline = false) {
  const shown = expanded ? tab : "Fight";
  const content = { Fight: fight, Gear: gear, Record: record };
  return `${tabsFor(p, shown)}<div class="sheet-content">${content[shown](p, expanded, inline)}</div>${actionBar(p)}`;
}
function boardView() {
  return `${top()}<main>${roster()}<section class="sheet" aria-label="Selected survivor">${sheet(current(), wide.matches, true)}</section>
  ${reminders()}</main>${dock()}`;
}

function numeric(owner, path, label, min = 0, max = 99) {
  const value = path.split(".").reduce((o, k) => o[k], owner);
  return `<div class="counter">${btn(`step:${path}:-1`, icon("minus"), "", `Decrease ${label}`, undefined, value <= min)}
    <b>${value}</b>${btn(`step:${path}:1`, icon("plus"), "", `Increase ${label}`, undefined, value >= max)}</div>`;
}
function field(owner, path, label, min, max) {
  return `<div class="field"><span>${label}</span>${numeric(owner, path, label, min, max)}</div>`;
}
function attributeEditor(owner, mode) {
  const lion = owner === monster();
  const keys = lion ? monsterStats : survivorStats;
  const entry = lion ? "monster" : "stats";
  const tokens = mode === "tokens";
  const group = tokens
    ? '<span class="pink">Negative</span><span class="green">Positive</span>'
    : `<span>Base</span>${lion ? "" : "<span>Gear</span>"}`;
  const rows = keys
    .map((key) => {
      const label = title(key);
      const suffix = lion && key === "accuracy" ? "+" : "";
      let counters;
      if (tokens) {
        counters =
          numeric(owner, `tokens.${key}.negative`, label + " negative tokens") +
          numeric(owner, `tokens.${key}.positive`, label + " positive tokens");
      } else {
        let min = -9;
        if (lion && !["evasion", "luck"].includes(key)) min = 1;
        if (suffix) min = 2;
        counters = numeric(owner, key, `base ${label}`, min, suffix ? 10 : 99);
        if (!lion) counters += numeric(owner, "bonus." + key, `${label} from gear`, -9);
      }
      return `<div class="attribute ${mode === key ? "highlight" : ""}"><span>${label}<b>${stat(owner, key)}${suffix}${delta(owner, key)}</b></span>${counters}</div>`;
    })
    .join("");
  const grid = `<div class="attributes ${lion && !tokens ? "single" : ""}"><div class="attribute headings"><span>Total</span>${group}</div>${rows}</div>`;
  const life = lion && !tokens ? field(owner, "life", "Life", 0, owner.maxLife) : "";
  const clear = tokens ? btn("clear", "Clear tokens", "box", "", undefined, !totalTokens(owner)) : "";
  const hint = lion
    ? `<p>Positive accuracy lowers the hit target. Evasion applies before the 2+ minimum.</p>${tokens ? "" : btn("basic", "Restore 2 / 2+ / 1", "box")}`
    : "<p>Enter gear bonuses separately. The selected weapon contributes its own profile.</p>";
  if (layout.vertical) {
    if (tokens) return `<h3>Tokens ${tokenCount(owner)}</h3>${grid}${clear}`;
    return `${life}${attributeEditor(owner, "tokens")}<h3>${lion ? "Profile" : "Base & gear"}</h3>${grid}${hint}`;
  }
  return `<div class="segments">${btn("mode:" + entry, lion ? "Profile" : "Base & gear", "", "", !tokens)}${btn("mode:" + entry + ":tokens", "Tokens" + tokenCount(owner), "", "", tokens)}</div>
    ${life}${grid}${clear}${hint}`;
}
function vitals(p) {
  return `${field(p, "survival", "Survival", 0, p.limit)}${field(p, "limit", "Survival limit")}${field(p, "insanity", "Insanity")}
    ${toggle(p, "brain", "Brain injury")}
    <h3>Armor & injuries</h3>
    ${zones
      .map(
        (z, i) => `<div class="zone"><span>${kd("location-" + z.toLowerCase())}${z}</span>
    ${numeric(p, "armor." + i, z + " armor")}
    ${i ? btn("light:" + i, "L", "box", z + " light injury", p.light[i]) : "<span></span>"}
    ${btn("heavy:" + i, "H", "box", z + " heavy injury", p.heavy[i])}</div>`,
      )
      .join("")}
    <p>Mark light (L) or heavy (H) injuries separately from armor. The head has only a heavy injury box.</p>
    ${field(p, "bleeding", "Bleeding")}${field(p, "life", "Life", 1)}${field(p, "perfect", "Perfect hit range", 0, 9)}`;
}
function status(p) {
  const flags = {
    down: "Knocked down",
    acted: "Acted",
    threat: "Threat",
    priority: "Priority target",
    blind: "Blind spot",
    controller: "Monster controller",
    wounded: "Wounded monster",
    skip: "Skip next hunt",
    retired: "Retired",
    dead: "Dead",
    gone: "Ceased to exist",
  };
  return `<div class="flags">${Object.entries(flags)
    .map(([key, text]) => toggle(p, key, text))
    .join("")}</div>
    ${field(p, "moves", "Movement left", 0, 9)}${field(p, "activations", "Activations left", 0, 9)}
    <h3>Survival actions used</h3>
    <div class="flags">${actions.map((key) => btn("mark:" + key, `<span>${p.used.includes(key) ? icon("check") : ""}</span>${key}`, "flag", "", p.used.includes(key))).join("")}</div>
    <p>Correcting a check here leaves survival unchanged.</p>${jump("vitals", "Vital signs & armor")}${jump("restrictions", "Impairments")}`;
}
function textField(p, key, label = key) {
  return `<label class="input">${label}<input type="text" value="${escapeText(p[key])}" data-field="${key}" maxlength="${key === "name" ? 22 : 90}"></label>`;
}
function bio(p) {
  return `${textField(p, "name", "Name")}${textField(p, "nickname", "Nickname")}${textField(p, "sex", "Gender")}
    ${textField(p, "specialty", "Weapon proficiency")}${field(p, "year", "Year of birth")}
    ${field(p, "artLimit", "Fighting art limit")}${field(p, "disorderLimit", "Disorder limit")}
    ${textField(p, "death", "Cause of death")}${jump("story", "Family & chronicle")}`;
}
function noteField(p, key) {
  return `<label class="input">${key}<textarea data-note="${key}" rows="3">${escapeText(p.text[key])}</textarea></label>`;
}
function reference(p) {
  const known = Object.keys(traits).filter((k) => p.gear.includes(k) || Object.values(p.text).some((t) => t.split("\n").includes(k)));
  return `${notes
    .slice(0, 4)
    .map((key) => noteField(p, key))
    .join("")}<h3>Rules reference</h3>
    ${known.map((k) => `<section class="rule"><b>${k}</b><p>${traits[k]}</p></section>`).join("")}
    ${jump("restrictions", "Showdown impairments")}`;
}
function injuries(p) {
  return Object.entries(wounds)
    .map(
      ([zone, types], i) => `<h3>${kd("location-" + zone.toLowerCase())} ${zone}</h3>
    ${types
      .map(
        ([label, n], j) => `<div class="injury"><span>${label}</span><div class="pips">
      ${Array.from({ length: n }, (_, k) => btn(`injury:${i}:${j}:${k + 1}`, "", "", `${label} ${k + 1}`, k < (p.injuries[label] || 0))).join("")}
    </div></div>`,
      )
      .join("")}`,
    )
    .join("");
}
function picker(p) {
  return `<div class="picker">${Object.keys(art)
    .map((name, i) => {
      if (name === unarmed || p.gear.includes(name)) return "";
      const w = weapons.get(name);
      return btn("place:" + i, `${icon(art[name])}<span>${name}${w ? `<small>${w[0]} / ${w[1]}+ / ${w[2]}</small>` : ""}</span>`);
    })
    .join("")}</div>`;
}
function phaseMenu() {
  return `${field(state, "round", "Round", 1)}
    <div class="choices">${Object.entries(phases)
      .map(([key, label]) => btn("phase:" + key, label, "box", "", key === state.phase))
      .join("")}</div>
    <p>Choose a phase to view its reminders. Next round resets acted and survival action marks.</p>`;
}
function help() {
  return `${sizePicker()}${jump("round", "Round & phase")}${jump("log", "History")}
    <h3>At the table</h3>
    <p>Tap a name to change sheets. ${layout.vertical ? "Tap a crest to knock a survivor down or stand them up. Tap the weapon to switch it." : "Tap the dot to mark a knockdown or the weapon to switch it. A green dot marks a threat."}</p>
    <p>Tap the gold flame for survival or the blue brain for insanity to spend one. Tap a survival action to mark it and spend one survival.</p>
    <p>Tap a shield for one hit using the current damage. Mark knockdown and resolve severe injuries at the table.</p>
    <p>Open a survivor’s record for gear, injuries, and notes. This preview keeps changes until you reload.</p>
    <a href="../../start/#showdown-previews">All Showdown previews ${icon("chevron-right")}</a>
    ${btn("edit:reset", "Reset preview", "box")}
    <p class="credits">Icons by <a href="https://game-icons.net/" target="_blank" rel="noreferrer">Game-icons.net contributors</a> (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">CC BY 3.0</a>) and Lucide.</p>`;
}
function content(page, subpage, p) {
  switch (page) {
    case "sheet":
      return [escapeText(p.name), layout.sheet ? layout.sheet(p) : sheet(p)];
    case "severe":
      return [
        "Severe injury",
        "<p>Resolve the injury on the physical table. Mark any permanent effects in the survivor’s record.</p>" +
          btn("back", "Done", "box"),
      ];
    case "menu":
      return ["Showdown", help()];
    case "reset":
      return ["Reset preview?", `<p>This clears this session’s marks and notes.</p>${btn("reset", "Reset preview", "box pink")}`];
    case "log":
      return [
        "History",
        snapshot.length
          ? snapshot
              .slice()
              .reverse()
              .map(({ label }) => `<p class="entry">${escapeText(label)}</p>`)
              .join("")
          : "<p>No changes yet.</p>",
      ];
    case "round":
      return ["Round & phase", phaseMenu()];
    case "monster":
      return ["White Lion", attributeEditor(monster(), subpage)];
    case "stats":
      return ["Attributes", attributeEditor(p, subpage)];
    case "status":
      return ["Status", status(p)];
    case "vitals":
      return ["Vital signs", vitals(p)];
    case "bio":
      return ["Survivor details", bio(p)];
    case "injuries":
      return ["Permanent injuries", injuries(p)];
    case "reference":
      return ["Arts & abilities", reference(p)];
    case "note":
      return ["Under the gear grid", noteField(p, notes[subpage]) + jump("reference", "Arts & abilities")];
    case "story":
      return [
        "Chronicle",
        notes
          .slice(4)
          .map((key) => noteField(p, key))
          .join(""),
      ];
    case "affinity":
      return [
        "Gear details",
        textField(p, "armorSet", "Armor set") +
          Object.keys(p.affinities)
            .map((k) => field(p, "affinities." + k, title(k) + " affinity"))
            .join(""),
      ];
    case "restrictions":
      return [
        "Showdown impairments",
        `<div class="choices">${restrictions.map((name, i) => btn("restrict:" + i, `<span>${p.conditions.includes(name) ? icon("check") : ""}</span>${name}`, "flag", "", p.conditions.includes(name))).join("")}</div>`,
      ];
    case "weapon":
      return [
        "Choose a weapon",
        `<div class="choices">${availableWeapons(p)
          .map((name) =>
            btn("equip:" + (name === unarmed ? "fist" : p.gear.indexOf(name)), icon(art[name]) + name, "box", "", p.weapon === name),
          )
          .join("")}</div>`,
      ];
    case "picker":
      return [p.gear[slot] ? "Replace gear" : "Add gear", picker(p)];
    case "cues":
      return [
        "This turn",
        cues()
          .map(
            (c) =>
              `<section class="rule"><b>${kd(c.glyph)} ${c.title} ${c.who === undefined ? "" : escapeText(state.people[c.who].name)}</b><p>${escapeText(c.description)}</p></section>`,
          )
          .join(""),
      ];
  }
}

function remember(label) {
  snapshot.push({ before: structuredClone(state), label });
  if (snapshot.length > 100) snapshot.shift();
  announce.textContent = label;
}
const scrollArea = () => modal.querySelector(".sheet-content") ?? modal.querySelector(".dialog-content");
function render(reset = false) {
  const focused = document.activeElement;
  let cmd = focused?.dataset.cmd;
  if (layers.length && !modal.open) opener = cmd;
  if (!layers.length && modal.open) cmd = opener;
  const returning = layers.length < dialogDepth;
  const panelScroll = !reset || layers.length ? board.querySelector(".sheet-content")?.scrollTop : 0;
  const dialogScroll = layers.length && !reset && !returning && modal.open ? scrollArea()?.scrollTop : 0;
  dialogDepth = layers.length;
  board.innerHTML = layout.board ? layout.board() : boardView();
  if (panelScroll) {
    const panel = board.querySelector(".sheet-content");
    if (panel) panel.scrollTop = panelScroll;
  }
  if (layers.length) {
    const [page, mode] = layers.at(-1).split(":");
    const [heading, body] = content(page, mode, current());
    modal.className = "editor-" + page;
    const back = layers.length > 1 ? btn("back", icon("chevron-right"), "back", "Back") : "";
    modal.innerHTML = `<div class="dialog-bar">${back}<h2 id="dialog-title">${heading}</h2>
    ${btn("undo", icon("undo-2"), "", "Undo", undefined, !snapshot.length)}
    ${btn("close", icon("x"), "", "Close")}</div><div class="dialog-content">${body}</div>`;
    if (!modal.open) modal.showModal();
    const top = returning ? scrollPositions[layers.length - 1] : dialogScroll;
    if (top) scrollArea().scrollTop = top;
  } else if (modal.open) modal.close();
  if (cmd) {
    const next = (modal.open ? modal : board).querySelector(`[data-cmd="${cmd}"]`);
    if (next && !next.disabled) next.focus({ preventScroll: true });
    else if (modal.open) modal.querySelector('[data-cmd="close"]').focus({ preventScroll: true });
  }
}
function open(page) {
  if (layers.length) scrollPositions[layers.length - 1] = scrollArea().scrollTop;
  scrollPositions.length = layers.length;
  layers.push(page);
  render(true);
}
function back() {
  if (layers.at(-1) === "picker") slot = null;
  layers.pop();
  render(true);
}
function flip(list, entry) {
  const i = list.indexOf(entry);
  if (i < 0) list.push(entry);
  else list.splice(i, 1);
}
function nextPhase(phase, advance = false) {
  if (phase === "monster" && advance) {
    state.round++;
    for (const p of state.people) {
      p.acted = false;
      p.used = [];
      p.moves = p.activations = 1;
    }
  }
  state.phase = phase;
  state.start = phase === "survivors";
  armorView = phase === "monster";
  cueIndex = 0;
  layers = [];
}
function hit(p, i) {
  let damage = stat(monster(), "damage");
  const absorbed = Math.min(damage, p.armor[i]);
  if (damage - absorbed > Number(i > 0 && !p.light[i]) + Number(!p.heavy[i])) {
    layers.push("severe");
  }
  p.armor[i] -= absorbed;
  damage -= absorbed;
  if (damage && i > 0 && !p.light[i]) {
    p.light[i] = true;
    damage--;
  }
  if (damage) p.heavy[i] = true;
}
function click(event) {
  const button = event.target.closest("button[data-cmd]");
  if (!button || button.disabled) return;
  const [cmd, key, arg, n] = button.dataset.cmd.split(":");
  const p = current();
  const row = state.people[key];
  const layer = layers.at(-1)?.split(":")[0];
  let reset = false;
  switch (cmd) {
    case "edit":
      if (key === "sheet" && !wide.matches) tab = "Fight";
      return open(button.dataset.cmd.slice(5));
    case "back":
      return back();
    case "close":
      layers = [];
      slot = null;
      break;
    case "mode":
      layers[layers.length - 1] = button.dataset.cmd.slice(5);
      reset = true;
      break;
    case "view":
      armorView = key === "armor";
      break;
    case "pick":
      if (layout.vertical && !wide.matches) {
        selected = Number(key);
        slot = null;
        under = false;
        return open("sheet");
      }
      if (selected === Number(key)) {
        if (!wide.matches) tab = "Fight";
        return open("sheet");
      }
      selected = Number(key);
      slot = null;
      under = false;
      reset = true;
      break;
    case "tab":
      tab = key;
      slot = null;
      under = false;
      if (!wide.matches && !layers.length && tab !== "Fight") return open("sheet");
      reset = true;
      break;
    case "under":
      under = !under;
      slot = null;
      reset = !layout.vertical;
      break;
    case "cue":
      cueIndex++;
      break;
    case "reset":
      state = fresh();
      selected = 0;
      slot = null;
      tab = initialTab;
      under = false;
      cueIndex = 0;
      armorView = state.phase === "monster";
      layers = [];
      snapshot.length = 0;
      reset = true;
      break;
    case "undo": {
      const last = snapshot.pop();
      if (!last) return;
      if (last.before.phase !== state.phase) armorView = last.before.phase === "monster";
      state = last.before;
      if (selected >= state.count) selected = 0;
      if (layer === "picker" || layer === "severe") layers.pop();
      slot = null;
      cueIndex = 0;
      announce.textContent = "Undid " + last.label;
      break;
    }
    case "size":
      if (state.count === Number(key)) return;
      remember(`Set party size to ${key}.`);
      state.count = Number(key);
      if (selected >= state.count) {
        selected = 0;
        slot = null;
      }
      break;
    case "phase":
      remember(`Selected ${phases[key]}.`);
      nextPhase(key);
      break;
    case "next": {
      const next = { departure: "arrival", arrival: "monster", monster: "survivors", survivors: "monster" }[state.phase];
      remember(`${phases[next]} began.`);
      nextPhase(next, state.phase === "survivors");
      break;
    }
    case "wound":
      remember(`White Lion wounded. ${monster().life - 1} life remaining.`);
      monster().life--;
      state.start = false;
      break;
    case "basic":
      remember("Restored basic attack.");
      Object.assign(monster(), basicAttack);
      break;
    case "clear": {
      const owner = layer === "monster" ? monster() : p;
      remember(`Cleared ${owner.name ?? "White Lion"}’s tokens.`);
      owner.tokens = tokensFor(Object.keys(owner.tokens));
      break;
    }
    case "step": {
      let owner = p;
      if (layer === "monster") owner = monster();
      if (layer === "round") owner = state;
      const path = key.split(".");
      const property = path.pop();
      const target = path.reduce((obj, k) => obj[k], owner);
      const label = key.replace("armor." + property, zones[property] + " armor").replaceAll(".", " ");
      remember(`${owner.name ?? (layer === "round" ? "Showdown" : "White Lion")} changed ${label} to ${target[property] + Number(arg)}.`);
      target[property] += Number(arg);
      if (key === "limit") owner.survival = Math.min(owner.limit, owner.survival);
      break;
    }
    case "spend":
      remember(`${row.name} spent 1 ${arg}.`);
      row[arg]--;
      break;
    case "hit":
      remember(`${row.name} took ${stat(monster(), "damage")} damage to ${zones[arg].toLowerCase()}.`);
      hit(row, Number(arg));
      break;
    case "use": {
      const used = row.used.includes(arg);
      remember(`${row.name} ${used ? "undid" : "used"} ${arg}.`);
      row.survival = Math.min(row.limit, row.survival + (used ? 1 : -1));
      flip(row.used, arg);
      state.start = false;
      break;
    }
    case "down":
    case "act":
    case "flag": {
      const target = cmd === "flag" ? p : row;
      let flag = key;
      if (cmd === "down") flag = "down";
      if (cmd === "act") flag = "acted";
      remember(`${target.name} ${target[flag] ? "cleared" : "marked"} ${flag}.`);
      target[flag] = !target[flag];
      if (flag === "acted" && target.acted) state.start = false;
      if (flag === "down") cueIndex = 0;
      if (flag === "dead" && target.dead) target.gone = false;
      if (flag === "gone" && target.gone) target.dead = false;
      break;
    }
    case "mark":
      remember(`${p.name} corrected ${key}.`);
      flip(p.used, key);
      break;
    case "restrict":
      remember(`${p.name} changed an impairment.`);
      flip(p.conditions, restrictions[key]);
      break;
    case "light":
    case "heavy":
      remember(`${p.name} updated ${zones[key].toLowerCase()} injury.`);
      p[cmd][key] = !p[cmd][key];
      break;
    case "pip":
      remember(`${p.name} changed ${milestones[key][0]}.`);
      p[key] = p[key] === Number(arg) ? Number(arg) - 1 : Number(arg);
      break;
    case "injury": {
      const [injury] = wounds[zones[key]][arg];
      remember(`${p.name} updated ${injury}.`);
      p.injuries[injury] = p.injuries[injury] === Number(n) ? Number(n) - 1 : Number(n);
      break;
    }
    case "swap": {
      const choices = availableWeapons(row);
      const name = choices[(choices.indexOf(row.weapon) + 1) % choices.length];
      if (name === row.weapon) {
        selected = row.id;
        slot = null;
        return open("weapon");
      }
      remember(`${row.name} switched to ${name}.`);
      row.weapon = name;
      break;
    }
    case "slot": {
      const i = Number(key);
      if (i === slot) {
        slot = null;
        break;
      }
      if (slot === null) {
        slot = i;
        if (!p.gear[i]) return open("picker");
        break;
      }
      remember(`${p.name} moved ${p.gear[slot]}.`);
      [p.gear[slot], p.gear[i]] = [p.gear[i], p.gear[slot]];
      slot = null;
      break;
    }
    case "equip": {
      let name = p.gear[key];
      if (key === "fist") name = layer !== "weapon" && p.weapon === unarmed ? availableWeapons(p)[0] : unarmed;
      if (p.weapon !== name) {
        remember(`${p.name} equipped ${name}.`);
        p.weapon = name;
      }
      slot = null;
      if (layer === "weapon") layers.pop();
      break;
    }
    case "remove":
    case "place": {
      const old = p.gear[slot];
      const name = cmd === "place" ? Object.keys(art)[key] : null;
      remember(`${p.name} ${name ? "added " + name : "removed " + old}.`);
      p.gear[slot] = name;
      if (old === p.weapon) p.weapon = weapons.has(name) ? name : unarmed;
      if (cmd === "place") layers.pop();
      slot = null;
      break;
    }
    default:
      return;
  }
  render(reset);
}
document.addEventListener("click", click);
modal.addEventListener("cancel", (event) => {
  event.preventDefault();
  back();
});
modal.addEventListener("click", (event) => {
  if (event.target === modal) {
    layers = [];
    slot = null;
    render();
  }
});
modal.addEventListener("input", (event) => {
  const input = event.target;
  const { note, field } = input.dataset;
  if (!field && !note) return;
  const p = current();
  if (!input.dataset.editing) {
    remember(`${p.name} updated ${note ?? field}.`);
    input.dataset.editing = "true";
    modal.querySelector('[data-cmd="undo"]').disabled = false;
  }
  if (note) p.text[note] = input.value;
  else p[field] = field === "name" ? input.value.trim() || "Unnamed" : input.value;
});
export function mount(design = {}) {
  layout = design;
  if (!wide.matches && params.has(layout.vertical ? "sheet" : "tab")) layers.push("sheet");
  wide.addEventListener("change", () => render(true));
  render();
}

export {
  state,
  selected,
  wide,
  current,
  people,
  phases,
  monster,
  top,
  dock,
  reminders,
  escapeText,
  btn,
  icon,
  kd,
  metrics,
  targets,
  armor,
  posture,
  survivalAction,
  actionBar,
  gear,
  record,
  toggle,
  jump,
  sub,
  numeric,
  tokenCount,
  vitalButtons,
};
