import {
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
} from "./profile.js";

const paths = {
  switch: "M3 7h17l-4-4m5 14H4l4 4",
  fist: "M5 12V6a2 2 0 0 1 4 0v4-6a2 2 0 0 1 4 0v6-5a2 2 0 0 1 4 0v6-4a2 2 0 0 1 4 0v7l-4 5v3H8v-3l-5-6q-2-5 2-3l4 3 3 1-1 3",
  drop: "M12 2C8 9 5 12 5 15a7 7 0 1 0 14 0c0-3-3-6-7-13ZM9 15q0 3 3 3",
  leaf: "M3 21 15 9M6 18C1 4 16 7 21 3c-2 6 1 20-15 15Z",
  bandages: "M3 15 15 3q3-3 6 0t0 6L9 21q-3 3-6 0t0-6ZM7 11l6 6M11 7l6 6",
  token: "M12 2 21 7v10l-9 5-9-5V7ZM8 12h8m-4-4v8",

  box: "M5 4h14q1 0 1 1v14q0 1-1 1H5q-1 0-1-1V5q0-1 1-1Z",
  menu: "M3 6h18M3 12h18M3 18h18",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  target: "M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0ZM12 2v5m0 10v5M2 12h5m10 0h5",

  notes: "M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18m3-13h5m-5 4h4",
  reset: "M4 4v6h6M4 10a8 8 0 1 1 1 7",

  arrow: "M4 12h16m-7-7 7 7-7 7",
  down: "m6 9 6 6 6-6",
  right: "m9 5 7 7-7 7",
  undo: "M9 5 3 11l6 6M3 11h11a6 6 0 0 1 0 12h-2",
  log: "M4 6V1M4 6h5M4 6a10 10 0 1 1-1.7 8M12 7v6l3 2",
  heart: "M12 21C8 17 2 13 2 8a5.5 5.5 0 0 1 10-3A5.5 5.5 0 0 1 22 8c0 5-6 9-10 13Z",

  shield: "M12 2 3 5v5q0 8 9 12 9-4 9-12V5Zm0 4v11",
  clover: "M12 12C5 6 7 1 12 4c5-3 7 2 0 8 6-7 11-5 8 0 3 5-2 7-8 0 7 6 5 11 0 8-5 3-7-2 0-8-6 7-11 5-8 0-3-5 2-7 8 0Zm0 0q-3 7-10 10",

  check: "m4 12 5 5L20 6",
  fall: "M2 19h20M5 15l4-5 6 4 3-2m-9-2-2-5m8 9-1-6m8 6a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0Z",
  dodge: "M4 16h4M1 12h7m-4-4h6m1 12 3-6 5-1m-5 1-2-4 5-4 2 4h3m-4-7a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z",

  settings: "M4 7h4m4 0h8M4 17h8m4 0h4M8 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0Zm4 10a2 2 0 1 1 4 0 2 2 0 1 1-4 0Z",
  close: "M5 5l14 14M19 5 5 19",

  mind: "M12 5C11 0 5 2 6 6 3 6 2 10 4 12c-3 2-2 6 1 6 0 5 6 5 7 1 1 4 7 4 7-1 3 0 4-4 1-6 2-2 1-6-2-6 1-4-5-6-6-1Zm0 0v14M6 6q0 3 2 3m8 6q2-3 4-3M5 18q2 0 3-3",
};
// Glyphs shared with the /kdm/icons gallery (KD_ICONS in src/lib/constants.ts).
const glyphs = {
  lantern: "e",
  eye: "z",
  sword: "n",
  bolt: "q",
  foot: "m",
  level: "l",
  head: "+",
  arms: "-",
  body: ",",
  waist: ".",
  legs: "/",
};
function glyph(code, classes = "") {
  return `<span class="kd ${classes}" aria-hidden="true">&#${code.codePointAt(0)};</span>`;
}
function icon(name) {
  if (Object.hasOwn(glyphs, name)) return glyph(glyphs[name], "icon");
  const fill = name === "heart" ? "currentColor" : "none";
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${fill}"><path d="${paths[name]}"/></svg>`;
}
const flourish = `<svg viewBox="0 0 60 34" fill="currentColor"><path d="M2 33C7 22-3 4 16 3C29 2 40 7 60 2C42 11 25 1 15 6C4 10 8 25 2 33ZM5 5C11 1 22 0 27 1C14 2 8 6 1 15ZM10 19C9 8 18 5 27 9C15 8 15 17 10 19Z"/><path d="M17 12Q23 8 32 10M9 27L11 23" fill="none" stroke="currentColor"/></svg>`;
const engraving = `<span class="engraving" aria-hidden="true">${flourish}${flourish}</span>`;

const board = document.querySelector("#board");
const sheet = document.querySelector("dialog");
const announcement = document.querySelector("#announcement");
const locations = ["Head", "Arms", "Body", "Waist", "Legs"];
const phases = {
  departure: "Departure",
  arrival: "Arrival",
  monster: "Monster’s turn",
  survivors: "Survivors’ turn",
};
const nextPhase = { departure: "arrival", arrival: "monster", monster: "survivors", survivors: "monster" };

const erzaNotes = [
  ["Analyze", "Start of the survivors’ turn", "If Erza is standing next to the monster, reveal the top AI card and put it back."],
  [
    "Twilight Sword",
    "During the wielder’s act",
    "Slow limits the attack to one die. Cumbersome spends movement and activation together. No sword attack with Surge.",
  ],
  ["Mighty Strike", "On a perfect hit", "Gain +2 strength until the end of the attack."],
  ["Stalwart", "When knocked down", "Ignore knockdown from brain trauma and intimidation. Other causes still knock Erza down."],
  ["Partner", "On arrival", "Erza and Zachary both gain survival up to the limit."],
  ["Binge Eating", "Before departure", "Erza needs consumable gear in her grid to depart."],
  [
    "Piercer",
    "Against Knights",
    "Daggers and swords gain Precision 1. On a perfect hit, the first hit location you resolve is an automatic critical wound.",
  ],
  [
    "Infinite Lives",
    "Gaining a fighting art or disorder",
    "Instead, start a new lifetime. Choose a new name and gain a once-per-lifetime reroll.",
  ],
];

function initial(phase, count) {
  const setup = phase === "departure" || phase === "arrival";
  return {
    phase,
    count,
    round: setup ? 1 : 3,
    life: setup ? 15 : 9,
    maxLife: 15,
    toughness: 12,
    movement: 7,
    evasion: 0,
    luck: 0,
    ...basicAttack,
    tokens: tokensFor(monsterStats),
    party: makeParty(setup),
    analyze: phase === "survivors",
    stalwart: false,
    partner: false,
  };
}
const query = new URLSearchParams(location.search);
const startPhase = query.get("phase");
const startSize = Number(query.get("party"));
let state = initial(Object.hasOwn(phases, startPhase) ? startPhase : "survivors", [4, 5, 6].includes(startSize) ? startSize : 5);
const history = [];
const party = () => state.party.slice(0, state.count);
const isSetup = () => ["arrival", "departure"].includes(state.phase);

function dieFace(n) {
  if (n > 10) return "<small>None</small>";
  const text = n < 10 ? `${n}+` : "10";
  return `<span class="die">${glyph(String.fromCharCode((n < 10 ? 65 : 48) + n))}<span class="sr">${text}</span></span>`;
}
function labelForArmor(n) {
  if (n >= 0) return `${n} armor`;
  return n === -1 ? "Light injury" : "Heavy injury";
}
function mark(key, id) {
  return `data-do="${key}"${id === undefined ? "" : ` data-id="${id}"`}`;
}
function button(action, label, content, id, disabled = false, extras = "") {
  return `<button ${mark(action, id)} aria-label="${label}" ${disabled ? "disabled" : ""} ${extras}>${content}</button>`;
}
const monsterValue = (key) => stat(state, key);
// Apply evasion before limiting the final target to a die face.
const incoming = (p) => clamp(state.accuracy - net(state.tokens.accuracy) + stat(p, "evasion"));
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const titleCase = (s) => s[0].toUpperCase() + s.slice(1);
function tokenMark(owner, key) {
  const t = owner.tokens[key];
  if (!t.positive && !t.negative) return "";
  const amount = net(t);
  return `<sup class="modifier ${tone(amount)}" title="${t.positive} positive, ${t.negative} negative tokens">${amount ? signed(amount) : "±"}</sup>`;
}
function tone(amount) {
  if (amount > 0) return "gain";
  if (amount < 0) return "loss";
  return "";
}
function tokenBadge(owner) {
  const count = totalTokens(owner);
  return count ? `<span class="token-badge">${icon("token")}${count}</span>` : "";
}
function attackControls() {
  return `<div class="attack-profile" role="group" aria-label="Monster attack">${attackStats
    .map((key) => {
      const name = titleCase(key);
      const suffix = key === "accuracy" ? "+" : "";
      const n = monsterValue(key);
      const token = tokenMark(state, key);
      const controls = `data-key="${key}"`;
      return `<div>
      ${button("change", `Decrease base ${key}`, icon("minus"), undefined, state[key] <= minBase(key), `${controls} data-by="-1"`)}
      ${button(token ? "monster-tokens" : "monster", `${name} ${n}${suffix}, edit ${token ? "tokens" : "attack"}`, `<small>${name}</small><b>${n}${suffix}${token}</b>`)}
      ${button("change", `Increase base ${key}`, icon("plus"), undefined, state[key] >= (suffix ? 10 : 99), `${controls} data-by="1"`)}
    </div>`;
    })
    .join("")}</div>`;
}
function header() {
  const setup = isSetup();
  const stats = [
    ["shield", "toughness"],
    ["foot", "movement"],
    ["eye", "evasion"],
    ["clover", "luck"],
  ];
  const life = Array.from({ length: state.maxLife }, (_, i) => `<i class="${i < state.life ? "filled" : ""}"></i>`).join("");
  const tokens = totalTokens(state);
  const summary = stats.map(([, key]) => `${key} ${monsterValue(key)}`).join(", ");
  return `<header><div class="wrap bar">
    <span class="brand">${icon("lantern")}<span class="wide">Showdown</span></span>
    <button class="phase" ${mark("phase")}>${setup ? "" : `<span>Round ${state.round}</span><i></i>`}${phases[state.phase]}${icon("down")}</button>
    <div class="tools">${button("undo", "Undo", icon("undo") + '<span class="wide">Undo</span>', undefined, !history.length)}${button("history", "Showdown log", icon("log") + '<span class="wide">Log</span>')}</div>
  </div></header>
  <section class="quarry" aria-label="Monster">
   <div class="wrap monster-inner">
    <img class="crest" src="../lantern/white-lion.webp" alt="">
    <div class="lion">
      <div class="title"><h1>White Lion</h1><span class="level">${icon("level")}<span class="sr">Level </span>2</span>
      ${button(tokens ? "monster-tokens" : "monster", tokens ? `Manage ${tokens} White Lion tokens` : "Edit White Lion profile and tokens", tokens ? tokenBadge(state) : icon("settings"), undefined, false, 'class="edit-monster"')}
      <span class="life">${icon("heart")}<strong>${state.life}</strong> / ${state.maxLife}</span></div>
      <div class="life-bar" aria-hidden="true">${life}</div>
    </div>
    <button class="stats" ${mark("monster")} aria-label="Edit White Lion attributes, ${summary}">${stats.map(([symbol, key]) => `<span><small>${titleCase(key)}</small>${icon(symbol)}<b>${monsterValue(key)}${tokenMark(state, key)}</b></span>`).join("")}</button>
   </div>
  </section>`;
}

function partySize() {
  return `<div class="size" role="group" aria-label="Party size"><h2>Party</h2>${[4, 5, 6].map((n) => button("size", `${n} survivors`, n, n, false, `aria-pressed="${state.count === n}"`)).join("")}</div>`;
}

function cue(symbol, name, who, body, action = "") {
  return `<div class="cue">${icon(symbol)}<div><h3>${name} <span>${who}</span></h3><p>${body}</p>${action}</div></div>`;
}

function reminders() {
  const erza = state.party[0];
  const monster = state.phase === "monster";
  const survivors = state.phase === "survivors";
  const canAttack = survivors && ready(erza) && canSwing(erza);
  let lead = "";
  let extra = "";
  let detail = "";
  let detailOwner = 0;
  if (state.phase === "departure") {
    lead = cue("notes", "Binge Eating", "Erza", "Check for consumable gear before departing.");
  }
  if (state.phase === "arrival" && erza.noAbilities) {
    lead = cue("lantern", "Arrival", "", "Check arrival effects.");
  } else if (state.phase === "arrival") {
    lead = cue(
      "heart",
      "Partner",
      "Erza & Zachary",
      state.partner ? "Survival restored on arrival." : "Fill both survival tracks.",
      state.partner ? "" : button("partner", "Restore both", "Restore both"),
    );
  }
  if (survivors && state.analyze && standing(erza) && !erza.noAbilities) {
    lead = cue("eye", "Analyze", "Erza", "If adjacent, reveal and return the top AI card.");
  }
  if (canAttack && !erza.noArts) {
    const mighty = cue("target", "Mighty Strike", "Erza", `Perfect hit? +2 strength this attack. Wound on ${attack(erza, state).mighty}+.`);
    if (lead) {
      extra = mighty;
      detail = "Perfect hit +2 strength";
    } else lead = mighty;
  }
  if (survivors) {
    const wielder = party().find((p) => p.weapon === sword && canSwing(p));
    if (wielder) {
      detailOwner = wielder.id;
      extra =
        cue("sword", sword, wielder.name, "Slow limits you to 1 die. Cumbersome uses movement and activation. No Surge attack.") + extra;
      detail = `${wielder.id === 0 ? "" : wielder.name + " "}Slow &amp; cumbersome${detail ? "<i></i>" + detail : ""}`;
    }
    if (!lead) lead = cue("log", "Last move", "", history.at(-1)?.message ?? "Survivors’ turn began.");
  }
  if (monster) {
    const names = party()
      .filter(threat)
      .map((p) => p.name);
    const count = `${names.length} ${names.length === 1 ? "threat" : "threats"}`;
    lead = cue("target", count, "", names.length ? names.join(", ") : "No standing threats.");
    extra = cue(
      "shield",
      "Taking hits",
      "",
      `Tap a location for ${monsterValue("damage")} damage. For a dodged hit, tap Dodge instead to spend 1 survival.`,
    );
  }
  if (state.stalwart && !erza.noAbilities && erza.down && alive(erza)) {
    const injury = state.stalwart === "injury";
    const reminder = cue(
      "shield",
      "Stalwart",
      "Erza",
      injury ? "Heavy injury still knocks Erza down." : "Brain trauma or intimidation?",
      injury ? "" : button("ignore", "Ignore knockdown", "Ignore", 0),
    );
    if (monster) extra = lead + extra;
    lead = reminder;
  }
  return `<aside aria-label="Reminders">
    ${monster ? attackControls() : ""}
    <section class="paper">${engraving}
      <h2 class="paper-title">${icon("lantern")} ${isSetup() ? phases[state.phase] : "This turn"}</h2>
      ${lead}
      ${detail ? `<button class="traits" ${mark("info", detailOwner)}>${icon("sword")}${detail}${icon("right")}</button>` : ""}
      <div class="extra">${extra}</div>
    </section>
    <section class="recent wide"><button ${mark("history")}>Recent moves ${icon("right")}</button>${logList(3)}</section>
  </aside>`;
}

function logList(count) {
  const lines = history
    .slice(-count)
    .reverse()
    .map(({ message }) => message);
  if (!lines.length) lines.push(`${phases[state.phase]} began.`);
  return `<ol>${lines.map((line) => `<li>${line}</li>`).join("")}</ol>`;
}
function identity(p, detail) {
  const selectable = detail === undefined && availableWeapons(p).length > 1;
  const weapon = selectable
    ? button(
        "cycle",
        `${p.name}, switch weapon from ${p.weapon}`,
        `<span>${p.weapon}</span>${icon("switch")}`,
        p.id,
        false,
        'class="weapon switch"',
      )
    : `<span class="weapon">${detail ?? p.weapon}</span>`;
  const flags = (p.priority ? "Priority target, " : "") + (p.bleeding ? `${p.bleeding} bleeding, ` : "");
  const tokens = totalTokens(p);
  const indicator = tokens ? "token" : "down";
  return `<div class="identity">
    <button class="who" ${mark("info", p.id)} aria-label="${p.name}, ${flags}${p.survival} survival. ${tokens ? tokens + " attribute tokens. " : ""}Open survivor sheet">
      <span class="person">${p.name}${icon(p.priority ? "target" : indicator)}</span>
      <span class="survival">${p.bleeding ? `<span class="bleeding">${icon("drop")}${p.bleeding}</span>` : ""}${icon("heart")}${p.survival}</span>
    </button>
    ${weapon}
  </div>`;
}
function stance(p) {
  let label = "Standing";
  if (state.phase === "monster") label = threat(p) ? "Threat" : "Safe";
  if (p.down) label = "Down";
  if (!alive(p)) label = p.gone ? "Gone" : "Dead";
  return button(
    "stance",
    `${p.name} ${label}, ${p.down ? "stand up" : "knock down"}`,
    p.down ? icon("fall") + label : `<i></i>${label}`,
    p.id,
    !alive(p),
    `class="stance" aria-pressed="${p.down}"`,
  );
}
function survivalAction(p, key, label, symbol) {
  const spent = p[key];
  const disabled = !alive(p) || p.noSurvival || !p.survival || spent || (p.down && key !== "dodge");
  return button(
    key,
    `${label} ${p.name}${spent ? ", spent" : ", costs 1 survival"}`,
    `${icon(spent ? "check" : symbol)}${label}`,
    p.id,
    disabled,
    `aria-pressed="${spent}"`,
  );
}
const diceLabels = ["Dice", "Hit", "Wound", "Crit"];
function dice(p) {
  const targets = attack(p, state);
  return `<div class="dice">
    <span class="dice-count">${targets.dice}<span class="sr"> ${targets.dice === 1 ? "die" : "dice"}</span></span>
    ${[targets.hit, targets.wound, targets.crit].map((n, i) => `<span><span class="sr">${diceLabels[i + 1]} </span>${dieFace(n)}</span>`).join("")}
  </div>`;
}
function strikeRow(p) {
  const control = button(
    "act",
    `${p.name} ${p.acted ? "restore act" : "mark acted"}`,
    `${icon(p.acted ? "check" : "box")}Acted`,
    p.id,
    !standing(p),
    `aria-pressed="${p.acted}"`,
  );
  let detail;
  if (p.down) detail = "Knocked down";
  if (!alive(p)) detail = p.gone ? "Ceased to exist" : "Dead";
  let targets = dice(p);
  if (!standing(p)) targets = `<span class="unavailable">${icon("fall")} Cannot act</span>`;
  else if (!canSwing(p)) targets = `<span class="unavailable">Needs full act</span>`;
  return `${identity(p, detail)}${targets}
    <div class="actions">${stance(p)}${control}${survivalAction(p, "surge", "Surge", "bolt")}${survivalAction(p, "dash", "Dash", "foot")}</div>`;
}

function armor(p) {
  return `<div class="armor">${locations
    .map((location, index) => {
      const n = p.armor[index];
      const value = n < 0 ? labelForArmor(n).split(" ")[0] : n;
      return button(
        "hit",
        `${p.name} ${location}, ${labelForArmor(n)}. Take ${monsterValue("damage")} damage`,
        `${icon(location.toLowerCase())}<b>${value}</b>`,
        p.id,
        !alive(p),
        `data-zone="${index}" class="${n < 0 ? "injury" : ""}"`,
      );
    })
    .join("")}</div>`;
}
function defendRow(p) {
  return `${identity(p, `${icon("eye")} ${stat(p, "evasion")} evasion`)}${armor(p)}
  <div class="actions">
    ${stance(p)}
    <span class="hit-target">Hit on <strong>${incoming(p)}+</strong></span>
    ${survivalAction(p, "dodge", "Dodge", "dodge")}
  </div>`;
}
function prepRow(p) {
  return `${identity(p)}<div class="prep"><span>${icon("mind")}${p.insanity} insanity</span><span>${icon("eye")}${stat(p, "evasion")} evasion</span></div>`;
}
function row(p) {
  const classes = ["row"];
  if (!standing(p)) classes.push("down");
  if (p.acted) classes.push("acted");
  let contents;
  if (isSetup()) contents = prepRow(p);
  else contents = state.phase === "monster" ? defendRow(p) : strikeRow(p);
  return `<section class="${classes.join(" ")}" style="--identity:${p.color}" aria-label="${p.name}">${contents}</section>`;
}
function roster() {
  const monster = state.phase === "monster";
  const count = party().filter(monster ? threat : standing).length;
  const headers = monster ? locations : diceLabels;
  const status = monster ? `${count} ${count === 1 ? "threat" : "threats"}` : `${count} standing`;
  return `<section class="roster" aria-label="Survivors">
    <div class="columns">
      ${partySize()}
      ${isSetup() ? "" : `<div class="legend">${headers.map((label) => `<span>${label}</span>`).join("")}</div><span class="wide count">${status}</span>`}
    </div>
    ${party().map(row).join("")}
  </section>`;
}
function footer() {
  const monster = state.phase === "monster";
  const next = nextPhase[state.phase];
  let label = phases[next];
  if (state.phase === "survivors") label = "Next round";
  if (state.phase === "arrival") label = "Begin showdown";
  const count = party().filter(monster ? threat : standing).length;
  const summary = monster ? `${count} of ${state.count} threats` : `${party().filter(ready).length} of ${state.count} ready`;
  return `<footer><div class="wrap bottom">
    <div class="wide progress">${isSetup() ? phases[state.phase] : summary}</div>
    ${isSetup() ? "" : button("wound", "Wound White Lion", `${icon("sword")}${state.life ? "Wound" : "0 life"}`, undefined, !state.life)}
    ${button("next", label, `${label} ${icon("arrow")}`)}
    ${button("menu", "Open menu", icon("menu"))}
  </div></footer>`;
}
function matchButton(container, focus) {
  const selector = Object.entries(focus.dataset)
    .map(([key, value]) => `[data-${key}="${value}"]`)
    .join("");
  return selector && container.querySelector(selector);
}
function render() {
  const focus = document.activeElement;
  board.innerHTML = `${header()}<main class="wrap ${state.phase} ${isSetup() ? "setup" : ""}" data-count="${state.count}">${reminders()}${roster()}</main>${footer()}`;
  if (focus?.dataset.do && !sheet.open) {
    matchButton(board, focus)?.focus({ preventScroll: true });
  }
}

let opener;
let editor;
function show(title, html, tabs = "", reset = false) {
  if (!sheet.open) opener = document.activeElement;
  const active = sheet.contains(document.activeElement) ? document.activeElement : null;
  const scrollTop = sheet.open && !reset ? sheet.querySelector(".sheet-body")?.scrollTop : 0;
  sheet.classList.toggle("editor", Boolean(tabs));
  const undo = tabs
    ? button("undo", "Undo last edit", icon("undo"), undefined, !history.length || editor.openedAfter === history.at(-1))
    : "";
  sheet.innerHTML = `<div class="sheet-top"><h2 id="sheet-title">${title}</h2>${undo}${button("close", "Close", icon("close"))}</div>${tabs}<div class="sheet-body">${html}</div>`;
  if (!sheet.open) {
    sheet.showModal();
    sheet.scrollTop = 0;
  } else {
    const next = active ? matchButton(sheet, active) : null;
    (next && !next.disabled ? next : sheet.querySelector('[data-do="close"]')).focus({ preventScroll: true });
    if (scrollTop) sheet.querySelector(".sheet-body").scrollTop = scrollTop;
  }
}
function openEditor(id, tab) {
  editor = { id, tab, openedAfter: history.at(-1), mode: "base", slot: null, picking: false };
  refreshEditor(true);
}
function refreshEditor(reset = false) {
  const { id, tab } = editor;
  const p = state.party[id];
  const tabs = p ? ["Fight", "Gear", "Stats", "Status", "Notes"] : ["Profile", "Tokens"];
  const navigation = `<div class="sheet-tabs" role="group" aria-label="Sheet sections">${tabs
    .map((name) => {
      let badge = "";
      if (name === "Tokens") badge = tokenBadge(state);
      if (name === "Stats") badge = tokenBadge(p);
      return button("tab", name, name + badge, name, false, `aria-pressed="${tab === name}"`);
    })
    .join("")}</div>`;
  const pages = {
    Fight: fightPage,
    Gear: gearPage,
    Stats: statsPage,
    Status: statusPage,
    Notes: notesPage,
    Profile: monsterPage,
    Tokens: monsterTokens,
  };
  show(p?.name ?? "White Lion", pages[tab](p), navigation, reset);
  if (tab === "Notes") sheet.querySelector("textarea").value = p.notes;
}
function counter(owner, key, label, value, min, max, part = "", display = value) {
  const data = `data-key="${key}" data-part="${part}"`;
  return `<div class="counter">
    ${button("change", `Decrease ${label}`, icon("minus"), owner.id, value <= min, `${data} data-by="-1"`)}
    <b>${display}</b>
    ${button("change", `Increase ${label}`, icon("plus"), owner.id, value >= max, `${data} data-by="1"`)}
  </div>`;
}
function field(owner, key, label, min = 0, max = 99, part = "") {
  const n = part ? owner[part][key] : owner[key];
  return `<div class="field"><span>${label}</span>${counter(owner, key, label, n, min, max, part)}</div>`;
}
function attributeTable(owner, keys, mode) {
  const tokens = mode === "tokens";
  const monster = owner === state;
  let columns = "<span>Base</span><span>Gear</span>";
  if (monster) columns = "<span>Base</span>";
  if (tokens) columns = '<span class="loss">Negative</span><span class="gain">Positive</span>';
  return `<div class="attributes ${monster && !tokens ? "single" : ""}">
    <div class="stat-line labels"><span>Effective</span>${columns}</div>
    ${keys
      .map((key) => {
        const name = titleCase(key);
        const t = owner.tokens[key];
        const suffix = monster && key === "accuracy" ? "+" : "";
        let controls;
        if (tokens) {
          controls =
            counter(owner, key, `negative ${name} tokens`, t.negative, 0, 99, "negative") +
            counter(owner, key, `positive ${name} tokens`, t.positive, 0, 99, "positive");
        } else {
          const minimum = monster ? minBase(key) : -9;
          controls = counter(owner, key, `base ${name}`, owner[key], minimum, suffix ? 10 : 99, "", owner[key] + suffix);
          if (!monster) controls += counter(owner, key, `${name} gear bonus`, owner.bonus[key], -9, 99, "bonus");
        }
        return `<div class="stat-line"><span>${name}<strong>${stat(owner, key)}${suffix}${tokenMark(owner, key)}</strong></span>${controls}</div>`;
      })
      .join("")}
  </div>`;
}
function minBase(key) {
  if (key === "accuracy") return 2;
  if (key === "evasion" || key === "luck") return -9;
  return 1;
}
function tokenActions(owner) {
  const count = totalTokens(owner);
  return `<div class="token-total"><span>${count} ${count === 1 ? "token" : "tokens"} in play</span>
    ${button("clear", "Clear tokens", "Clear tokens", owner.id, !count)}</div>`;
}
function profileSummary() {
  return `<div class="profile-summary">${attackStats.map((key) => `<div><small>${titleCase(key)}</small><b>${monsterValue(key)}${key === "accuracy" ? "+" : ""}</b></div>`).join("")}</div>`;
}
function monsterPage() {
  return `${field(state, "life", "Life", 0, state.maxLife)}
    <div class="subhead"><h3>Attack profile</h3>${button(
      "basic",
      "Reset base attack to 2, 2+, 1",
      "Reset to 2 / 2+ / 1",
      undefined,
      attackStats.every((k) => state[k] === basicAttack[k]),
    )}</div>
    ${attributeTable(state, attackStats, "base")}
    <h3>Attributes</h3>${attributeTable(state, monsterStats.slice(3), "base")}
    <p>Effective values include tokens. Adjust the base for the current AI card.</p>`;
}
function monsterTokens() {
  return `${profileSummary()}${attributeTable(state, monsterStats, "tokens")}${tokenActions(state)}
    <p>Positive accuracy lowers the hit target. Apply evasion before the 2+ minimum. Tokens carry across rounds.</p>`;
}
function toggle(p, key, label, disabled = false) {
  const checked = Boolean(p[key]);
  return button(
    "toggle",
    label,
    `${icon(checked ? "check" : "box")}${label}`,
    p.id,
    disabled,
    `data-key="${key}" aria-pressed="${checked}"`,
  );
}
function fightPage(p) {
  const [speed, accuracy, strength, luck] = weapons.get(p.weapon);
  const controls = availableWeapons(p)
    .map((name) =>
      button(
        "equip",
        `Use ${name}`,
        icon(name === unarmed ? "fist" : "sword") + name,
        p.id,
        false,
        `aria-pressed="${p.weapon === name}" data-key="${name}"`,
      ),
    )
    .join("");
  const record = erzaNotes
    .filter(([name]) => (name === sword ? p.gear.includes(sword) : p.id === 0))
    .map(([name, when, description]) => `<section class="reference"><h3>${name}</h3><b>${when}</b><p>${description}</p></section>`)
    .join("");
  return `<div class="summary">
    <div class="legend"><span>Survival</span><span>Insanity</span><span>Evasion</span></div>
    <div class="vitals">
      ${button("survival", `Decrease survival by 1, ${p.survival} of ${p.limit} remaining`, `${icon("heart")}<b>${p.survival} / ${p.limit}</b>`, p.id, !p.survival)}
      ${button("insanity", `Decrease insanity by 1, ${p.insanity} remaining`, `${icon("mind")}<b>${p.insanity}</b>`, p.id, !p.insanity)}
      <span>${icon("eye")}<b>${stat(p, "evasion")}</b></span>
    </div>
  </div>
  <div class="subhead"><h3>Weapon</h3>${button("tab", "Manage gear", "Gear grid" + icon("right"), "Gear")}</div>
  <div class="segments weapons">${controls}</div>
  <p class="weapon-stats">${speed} ${speed === 1 ? "die" : "dice"}, ${accuracy}+ accuracy, ${strength} strength, ${luck} luck</p>
  <div class="legend">${diceLabels.map((label) => `<span>${label}</span>`).join("")}</div>${dice(p)}
  <div class="segments tactics">${toggle(p, "blind", "Blind spot")}${toggle(p, "priority", "Priority target")}</div>
  <div class="subhead"><h3>Armor</h3>${button("tab", "Edit armor", "Edit" + icon("right"), "Status")}</div>
  <p>Tap a location to take ${monsterValue("damage")} damage.</p>
  <div class="legend zones">${locations.map((label) => `<span>${label}</span>`).join("")}</div>${armor(p)}
  <div class="subhead"><h3>Attributes</h3>${button("tab", "Edit attributes and tokens", "Edit" + icon("right"), "Stats")}</div>
  <div class="trait-grid">${survivorStats.map((key) => `<div><small>${titleCase(key)}</small><strong>${stat(p, key)}${tokenMark(p, key)}</strong></div>`).join("")}</div>
  ${record ? `<h3>Abilities & gear</h3>${record}` : ""}`;
}
function statsPage(p) {
  const tokens = editor.mode === "tokens";
  return `<div class="segments">
      ${button("mode", "Base and gear", "Base & gear", "base", false, `aria-pressed="${!tokens}"`)}
      ${button("mode", "Attribute tokens", "Tokens" + tokenBadge(p), "tokens", false, `aria-pressed="${tokens}"`)}
    </div>
    ${attributeTable(p, survivorStats, editor.mode)}
    ${tokens ? tokenActions(p) : "<p>Enter bonuses from the gear grid here. Weapon profiles are added separately.</p>"}
    <h3>Vitals</h3>
    ${field(p, "survival", "Survival", 0, p.limit)}
    ${field(p, "limit", "Survival limit")}
    ${field(p, "insanity", "Insanity")}
    ${field(p, "life", "Life", 1)}
    ${field(p, "perfect", "Perfect hit range", 0, 9)}
    ${field(p, "artLimit", "Fighting art limit")}
    ${field(p, "disorderLimit", "Disorder limit")}`;
}
const statuses = {
  down: "Knocked down",
  acted: "Acted",
  threat: "Threat",
  priority: "Priority target",
  blind: "Blind spot",
  controller: "Monster controller",
  insane: "Insane",
  deaf: "Deaf",
  blinded: "Blind",
  retired: "Retired",
  dead: "Dead",
  gone: "Ceased to exist",
};
function statusPage(p) {
  return `${field(p, "bleeding", "Bleeding", 0, p.life)}
  <div class="subhead"><h3>Armor & injuries</h3></div>
  ${locations
    .map((name, i) => {
      const n = p.armor[i];
      const shown = n < 0 ? labelForArmor(n).split(" ")[0] : n;
      return `<div class="field"><span>${icon(name.toLowerCase())}${name}</span>${counter(p, i, name, n, -2, 99, "armor", shown)}</div>`;
    })
    .join("")}
  <h3>Status</h3>
  <div class="flags">${Object.entries(statuses)
    .map(([key, label]) => toggle(p, key, label))
    .join("")}</div>
  <h3>Remaining this turn</h3>
  ${field(p, "moves", "Movement", 0, 9)}${field(p, "activations", "Activations", 0, 9)}
  <h3>Survival actions used</h3>
  <div class="flags">${["surge", "dash", "dodge"].map((key) => toggle(p, key, titleCase(key))).join("")}</div>`;
}
function notesPage(p) {
  return `<label class="notes-label" for="notes">Showdown notes</label>
  <textarea id="notes" rows="4" placeholder="Fighting arts, disorders, injuries or gear effects"></textarea>
  <h3>Development</h3>${field(p, "experience", "Hunt XP")}${field(p, "courage", "Courage")}${field(p, "understanding", "Understanding")}${field(p, "proficiency", "Weapon proficiency")}
  <h3>Restrictions</h3>
  <div class="flags">${toggle(p, "noSurvival", "No survival actions")}${toggle(p, "noArts", "No fighting arts")}${toggle(p, "noAbilities", "No abilities")}${toggle(p, "noConsume", "Cannot consume")}</div>`;
}
function itemIcon(name) {
  if (name === unarmed) return "fist";
  return items.get(name) ?? "sword";
}
function gearTile(p, name, i) {
  const selected = i === editor.slot;
  const active = name === p.weapon;
  const slot = i < 9 ? `Gear ${i + 1}` : `Trinket ${i - 8}`;
  const content = name ? `${icon(itemIcon(name))}<span>${name}</span>${active ? `<small>Equipped</small>` : ""}` : icon("plus");
  return button(
    "slot",
    `${slot}, ${name ?? "empty"}${active ? ", equipped" : ""}`,
    content,
    p.id,
    false,
    `data-slot="${i}" aria-pressed="${selected}" class="${name ? "filled-slot" : "empty-slot"}"`,
  );
}
function gearPage(p) {
  const { slot, picking } = editor;
  const selected = p.gear[slot];
  if (picking) {
    const choices = [...weapons.keys(), ...items.keys()].filter((name) => name !== unarmed && !p.gear.includes(name));
    return `<div class="subhead"><h3>${selected ? "Replace gear" : "Add gear"}</h3>${button("back-grid", "Back to gear", "Back to grid", p.id)}</div>
      <div class="picker">${choices
        .map((name) => {
          const profile = weapons.get(name);
          const stats = profile ? `<small>${profile[0]} / ${profile[1]}+ / ${profile[2]}</small>` : "";
          return button("place", `Place ${name}`, `${icon(itemIcon(name))}${name}${stats}`, p.id, false, `data-key="${name}"`);
        })
        .join("")}</div>`;
  }
  const tiles = p.gear.map((item, i) => gearTile(p, item, i));
  const actions = selected
    ? `<div class="slot-actions">
    ${weapons.has(selected) ? button("equip", `Use ${selected}`, p.weapon === selected ? "Equipped" : "Equip", p.id, p.weapon === selected, `data-key="${selected}"`) : ""}
    ${button("replace", "Replace gear", "Replace", p.id)}${button("remove", "Remove gear", "Remove", p.id)}
  </div>`
    : "<p>Tap gear to select it, then another slot to move or swap. Tap an empty slot to add gear.</p>";
  return `<div class="subhead"><h3>Gear grid</h3>${button("equip", "Use Fist & Tooth", icon("fist") + unarmed, p.id, false, `data-key="${unarmed}" aria-pressed="${p.weapon === unarmed}"`)}</div>
    <div class="gear-grid">${tiles.slice(0, 9).join("")}</div>
    <div class="gear-actions">${actions}</div>
    <h3>Trinkets & baubles</h3>
    <div class="gear-grid trinkets">${tiles.slice(9).join("")}</div>
    <div class="subhead"><span>Equipped weapon</span><strong>${p.weapon}</strong></div>
    ${button("tab", "Edit gear bonuses", "Edit gear bonuses" + icon("right"), "Stats")}
    <h3>Affinities</h3>
    ${field(p, "red", "Red", 0, 99, "affinities")}
    ${field(p, "blue", "Blue", 0, 99, "affinities")}
    ${field(p, "green", "Green", 0, 99, "affinities")}`;
}

function showPhase() {
  show(
    "Jump to a phase",
    `<div class="choices">${Object.entries(phases)
      .map(([key, label]) => button("jump", label, label + (key === state.phase ? icon("check") : ""), key))
      .join("")}</div>`,
  );
}
function showMenu() {
  show(
    "Chorus",
    `<p>Showdown preview 6 uses example stats. Changes last until you reload.</p>
  <div class="choices">${button("phase", "Jump to a phase", "Jump to a phase" + icon("right"))}${button("history", "Showdown log", "Showdown log" + icon("log"))}
  <a href="../start/#showdown-previews">All Showdown previews ${icon("arrow")}</a>
  ${button("restart", "Reset preview", "Reset preview" + icon("reset"))}</div>
  <h3>At the table</h3>
  <p>Tap a name to edit the survivor. Tap their weapon to switch between weapons and Fist &amp; Tooth. Standing and Down switch posture. Downed survivors stand after the next full monster turn. Acted is optional. Surge, Dash and Dodge each cost 1 survival.</p>
  <p>Tap the White Lion’s stats to change the profile and tokens. On the monster’s turn, use + and − to adjust the base attack for an AI card. Roll at the table. Tap each hit location to record damage, or tap Dodge instead. Undo reverses the latest change, including a phase change.</p>`,
  );
}

function changePhase(phase) {
  if (phase === "monster" && state.phase === "survivors") state.round++;
  const setup = phase === "arrival" || phase === "departure";
  if (setup) {
    state.round = 1;
    state.life = state.maxLife;
    state.partner = false;
  }
  for (const p of state.party) {
    if (phase === "survivors" && p.down && p.fellIn < state.round) p.down = false;
    if (phase === "monster" || setup) {
      p.surge = false;
      p.dash = false;
      p.dodge = false;
    }
    p.moves = p.activations = 1;
    p.acted = false;
    p.blind = false;
    if (setup) p.down = false;
  }
  state.analyze = phase === "survivors" && standing(state.party[0]);
  state.stalwart = false;
  state.phase = phase;
}
function damage(p, zone) {
  const location = locations[zone].toLowerCase();
  let remaining = p.armor[zone] - monsterValue("damage");
  // The head skips the light injury box.
  if (zone === 0 && remaining < 0 && p.armor[zone] >= 0) remaining--;
  p.armor[zone] = Math.max(-2, remaining);
  if (remaining <= -2) setDown(p, true, "injury");
  if (remaining < -2) {
    show("Severe injury", `<p>Resolve ${p.name}’s ${location} injury on the physical table.</p>${button("close", "Done", "Done")}`);
    return `${p.name} took damage to ${location} (severe injury).`;
  }
  return `${p.name} took damage to ${location} (${labelForArmor(remaining)}).`;
}
function setDown(p, down, cause = "manual") {
  p.down = down;
  p.fellIn = state.round;
  if (p.id === 0) {
    state.stalwart = down ? cause : false;
    if (!down && cause !== "ignore") state.analyze = false;
  }
}
function adjust(owner, key, part, by) {
  let data = owner;
  let prop = key;
  let label = key.replace(/([A-Z])/g, " $1").toLowerCase();
  if (part === "positive" || part === "negative") {
    data = owner.tokens[key];
    prop = part;
    label = `${part} ${key} tokens`;
  } else if (part) {
    data = owner[part];
    if (part === "armor") label = locations[key].toLowerCase();
    if (part === "affinities") label = `${key} affinity`;
    if (part === "bonus") label = `${key} gear bonus`;
  }
  data[prop] += Number(by);
  if (part === "armor") {
    if (key === "0" && data[prop] === -1) data[prop] = by === "1" ? 0 : -2;
    if (data[prop] === -2) setDown(owner, true, "injury");
    return `${owner.name}’s ${label} has ${labelForArmor(data[prop])}.`;
  }
  if (key === "limit") owner.survival = Math.min(owner.limit, owner.survival);
  if (key === "moves" || key === "activations") {
    if (owner.moves || owner.activations) owner.acted = false;
  }
  if ((key === "bleeding" || key === "life") && owner !== state && owner.bleeding >= owner.life) {
    owner.dead = true;
    owner.gone = false;
  }
  return `${owner.name ?? "White Lion"}’s ${label} set to ${data[prop]}.`;
}
function toggleStatus(p, key) {
  if (key === "down") setDown(p, !p.down);
  else p[key] = !p[key];
  if (key === "acted") {
    if (p.acted) {
      p.beforeAct = [p.moves, p.activations];
      p.moves = p.activations = 0;
    } else [p.moves, p.activations] = p.beforeAct ?? [1, 1];
    state.analyze = false;
  }
  if (key === "gone" && p.gone) p.dead = false;
  if (key === "dead" && p.dead) p.gone = false;
  if ((key === "priority" || key === "controller") && p[key]) {
    for (const other of state.party) if (p !== other) other[key] = false;
  }
  const label = statuses[key] ?? titleCase(key.replace(/([A-Z])/g, " $1"));
  return `${p.name} set ${label.toLowerCase()} ${p[key] ? "on" : "off"}.`;
}
function handleClick(event) {
  const control = event.target.closest("button[data-do]");
  if (!control || control.disabled) return;
  const { do: action, id, zone, by, key, part, slot } = control.dataset;
  const p = state.party[id];
  const owner = p ?? state;
  const before = structuredClone(state);
  let message;
  let returnToTop = false;
  let topOfSheet = false;
  switch (action) {
    case "close":
      return sheet.close();
    case "menu":
      return showMenu();
    case "info":
      return openEditor(p.id, "Fight");
    case "monster":
      return openEditor(undefined, "Profile");
    case "monster-tokens":
      return openEditor(undefined, "Tokens");
    case "tab":
      editor.tab = id;
      editor.slot = null;
      editor.picking = false;
      editor.mode = "base";
      return refreshEditor(true);
    case "mode":
      editor.mode = id;
      return refreshEditor(true);
    case "phase":
      return showPhase();
    case "history":
      return show("Showdown log", logList(history.length));
    case "undo": {
      const last = history.pop();
      if (!last) return;
      state = last.before;
      announcement.textContent = `Undid ${last.message}`;
      if (sheet.open && editor) {
        editor.slot = null;
        editor.picking = false;
        refreshEditor();
      }
      return render();
    }
    case "restart":
      sheet.close();
      history.length = 0;
      state = initial("survivors", state.count);
      message = "Preview reset.";
      returnToTop = true;
      break;
    case "next":
    case "jump": {
      const phase = action === "next" ? nextPhase[state.phase] : id;
      sheet.close();
      if (phase === state.phase) return;
      changePhase(phase);
      message = phases[phase] + " began.";
      returnToTop = true;
      break;
    }
    case "size":
      if (state.count === Number(id)) return;
      state.count = Number(id);
      message = `Party set to ${id} survivors.`;
      break;
    case "change":
      message = adjust(owner, key, part, by);
      break;
    case "basic":
      Object.assign(state, basicAttack);
      message = "Restored the White Lion’s basic attack.";
      break;
    case "clear":
      owner.tokens = tokensFor(Object.keys(owner.tokens));
      message = `Cleared ${owner.name ?? "White Lion"}’s attribute tokens.`;
      break;
    case "wound":
      state.life--;
      state.analyze = false;
      message = `White Lion wounded. ${state.life} life left.`;
      break;
    case "stance":
    case "ignore":
      setDown(p, !p.down, action);
      message = p.name + (p.down ? " was knocked down." : " is standing.");
      break;
    case "partner":
      for (const partner of state.party.slice(0, 2)) partner.survival = partner.limit;
      state.partner = true;
      message = "Erza and Zachary restored survival.";
      break;
    case "act":
      toggleStatus(p, "acted");
      message = p.name + (p.acted ? " acted." : " is ready.");
      break;
    case "toggle":
      message = toggleStatus(p, key);
      break;
    case "cycle":
    case "equip": {
      const choices = availableWeapons(p);
      const next = key ?? choices[(choices.indexOf(p.weapon) + 1) % choices.length];
      if (p.weapon === next) return;
      p.weapon = next;
      message = `${p.name} switched to ${next}.`;
      break;
    }
    case "slot": {
      const dest = Number(slot);
      const origin = editor.slot;
      if (origin === null || origin === dest) {
        editor.slot = origin === dest ? null : dest;
        editor.picking = !p.gear[dest];
        return refreshEditor(editor.picking);
      }
      [p.gear[origin], p.gear[dest]] = [p.gear[dest], p.gear[origin]];
      editor.slot = null;
      message = `${p.name} moved ${p.gear[dest]}.`;
      break;
    }
    case "back-grid":
      editor.slot = null;
      editor.picking = false;
      return refreshEditor(true);
    case "replace":
      editor.picking = true;
      return refreshEditor(true);
    case "place":
    case "remove": {
      const old = p.gear[editor.slot];
      p.gear[editor.slot] = key ?? null;
      if (old === p.weapon) p.weapon = weapons.has(key) ? key : unarmed;
      else if (p.weapon === unarmed && weapons.has(key) && availableWeapons(p).length === 2) p.weapon = key;
      editor.slot = null;
      editor.picking = false;
      topOfSheet = true;
      message = key ? `${p.name} added ${key}.` : `${p.name} removed ${old}.`;
      break;
    }
    case "survival":
    case "insanity":
      p[action]--;
      message = `${p.name} lost 1 ${action}.`;
      break;
    case "surge":
    case "dash":
    case "dodge":
      p[action] = true;
      p.survival--;
      state.analyze = false;
      message = `${p.name} spent 1 survival to ${action}.`;
      break;
    case "hit":
      message = damage(p, Number(zone));
      break;
    default:
      return;
  }
  recordChange(before, message);
  if (sheet.open && sheet.classList.contains("editor")) refreshEditor(topOfSheet);
  render();
  if (returnToTop) window.scrollTo(0, 0);
}

function recordChange(before, message) {
  history.push({ before, message });
  if (history.length > 80) history.shift();
  announcement.textContent = message;
}

document.addEventListener("click", handleClick);
sheet.addEventListener("input", (event) => {
  const input = event.target;
  if (input.id !== "notes") return;
  const p = state.party[editor.id];
  // Undo a note as one edit, even when typing several lines.
  if (!input.dataset.editing) {
    recordChange(structuredClone(state), `Updated ${p.name}’s notes.`);
    input.dataset.editing = "true";
    sheet.querySelector('[data-do="undo"]').disabled = false;
    render();
  }
  p.notes = input.value;
});
sheet.addEventListener("close", () => {
  editor = undefined;
  if (opener?.dataset.do && !opener.isConnected) matchButton(board, opener)?.focus({ preventScroll: true });
});
sheet.addEventListener("click", (event) => {
  if (event.target === sheet) sheet.close();
});
render();
