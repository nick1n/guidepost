const study = document.getElementById("study"),
  base = document.getElementById("base"),
  layer = document.getElementById("layer"),
  note = document.getElementById("note");
const get = (q, el = study) => el.querySelector(q);
const zones = ["Head", "Arms", "Body", "Waist", "Legs"],
  vitals = ["Survival", "Insanity", "Bleeding"],
  attrs = ["Movement", "Speed", "Accuracy", "Strength", "Luck", "Evasion"];
const profile = ["Speed", "Accuracy", "Damage", "Toughness", "Movement", "Evasion", "Luck"],
  natural = [2, 2, 1, 12, 7, 0, 0];
const roster = [
  ["Erza", "#B4745A", [4, 3, 1], [3, 2, 3, 1, 2], [5, 0, 1, 3, 0, 1], ["King Spear", "stone-spear", 2, 5, 6, 10]],
  ["Zachary", "#7C562B", [2, 1, 0], [1, 2, 2, 1, 1], [4, 1, 0, 4, 1, 0], ["Bone Blade", "broadsword", 3, 6, 6, 9]],
  ["Allister", "#A4B3A6", [1, 4, 2], [1, 2, 1, 2, 1], [4, 0, 1, 3, 0, 2], ["Bone Axe", "battle-axe", 2, 5, 5, 10]],
  ["Lucy", "#307FA7", [3, 2, 0], [2, 1, 2, 1, 2], [5, 1, 1, 2, 0, 1], ["Cat Gut Bow", "pocket-bow", 3, 6, 7, 10]],
  ["Nora", "#957B90", [3, 3, 1], [2, 1, 2, 1, 1], [5, 0, 1, 2, 1, 0], ["Scrap Sword", "pointy-sword", 2, 5, 4, 9]],
  ["Iris", "#648985", [4, 2, 0], [1, 2, 1, 3, 2], [5, 1, 0, 2, 1, 1], ["Bone Dagger", "hook-swords", 3, 7, 7, 9]],
];
function original() {
  return {
    count: 5,
    round: 3,
    attack: false,
    start: false,
    life: 9,
    tokens: natural.map(() => 0),
    people: roster.map(([name, tone, v, a, stats, w], id) => ({
      name,
      tone,
      id,
      v: [...v],
      a: [...a],
      stats: [...stats],
      injury: a.map(() => 0),
      used: [],
      down: id === 2,
      done: id === 1,
      move: id > 1 ? 1 : 0,
      act: id === 1 ? 0 : 1,
      weapon: 0,
      weapons: [[...w], ["Fist & Tooth", "fist", 2, 8, 9, 10]],
      slam: id === 0,
      stand: false,
    })),
  };
}
let data = original(),
  focus = -1,
  panel = null,
  toast,
  lastOpener,
  blockedUntil = 0;
let topOfList = 0,
  leftOfList = 0,
  positions = roster.map(() => 0);
const undoStack = [];
const symbol = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const kd = (c) => `<i aria-hidden="true">${c}</i>`,
  die = (n) => kd(n >= 10 ? ":" : String.fromCharCode(65 + Math.max(n, 1)));
const chevron = symbol("chevron-right");
const btn = (what, inside, style = "", label = "", off = false) =>
  `<button type="button" class="${style}" data-event="${what}" ${label ? `aria-label="${label}" title="${label}"` : ""} ${off ? "disabled" : ""}>${inside}</button>`;
const party = () => data.people.slice(0, data.count);
const total = (i) => natural[i] + data.tokens[i];
const selected = (p) => p.weapons[p.weapon];
const face = (p) => Math.min(10, Math.max(1, natural[1] - data.tokens[1] + p.stats[5]));
const shown = (n) => (n > 0 ? "+" + n : String(n));
const threshold = (n) => (n === 10 ? "10" : n + "+");
const menu = () => btn("menu", symbol("menu"), "menu", "Showdown menu");
const undo = (extra = "") => btn("undo", symbol("undo-2") + extra, "undo", "Undo last change", !undoStack.length);
function status(p) {
  if (p.down) return "Down";
  if (data.attack) return "Threat";
  return p.done ? "Acted" : "Ready";
}
function stateTag(p, full = false) {
  let word = status(p),
    cls = "good";
  if (word === "Down") cls = "bad";
  if (word === "Acted") cls = "muted";
  if (full && word === "Ready") word = "Standing";
  return `<span class="status ${cls}">${word}</span>`;
}
function resource(p, n, full = false) {
  const num = p.v[n],
    change = n === 2 ? "Add 1" : "Spend 1";
  const cap = full && n === 0 ? '<span class="limit">/5</span>' : "";
  return btn(
    "res " + n,
    `<span class="sigil">${symbol(["flame", "brain", "drop"][n])}<span class="serif">${num}${cap}</span></span>${full ? vitals[n] : ""}`,
    "stack vital v" + n,
    `${p.name}, ${vitals[n]} ${num}. ${change}. Hold to adjust.`,
  );
}
function armor(p, n, full = false) {
  const count = p.injury[n],
    num = p.a[n];
  const boxes = Array.from({ length: n ? 2 : 1 }, (_, j) => `<span class="${j < count ? "mark" : ""}"></span>`).join("");
  return btn(
    "armor " + n,
    `<span class="shield">${kd("+-,./"[n])}<b>${num}</b></span>${full ? `${zones[n]}<span class="boxes">${boxes}</span>` : ""}`,
    "guard " + (num ? "" : "broken ") + (count ? "injured" : ""),
    `${p.name}, ${zones[n]}, ${num} armor, ${count} injuries. Take 1 damage. Hold to adjust.`,
  );
}
function action(p, label, plate = false) {
  const spent = p.used.includes(label),
    icon = { Dash: kd("m"), Surge: kd("q"), Dodge: symbol("undo-2").replace("<svg ", '<svg class="dodge" ') }[label];
  return btn(
    "survival " + label,
    `${spent ? symbol("check") : icon}${label}`,
    `stack action ${plate ? "plate" : ""} ${spent ? "chosen" : ""}`,
    `${p.name}, ${label}${spent ? " used, tap to restore" : ", spend 1 survival"}`,
    !spent && (!p.v[0] || (p.down && label !== "Dodge")),
  );
}
function finish(p, full = false) {
  let title = p.done ? "Acted" : "End act",
    event = "done",
    mark = symbol(p.done ? "circle-check" : "check");
  if (p.down) {
    title = "Stand";
    event = "posture";
    mark = symbol("circle-arrow-up");
  } else if (data.attack) {
    title = "Knock down";
    event = "posture";
  }
  if (full)
    return btn(
      event,
      title,
      `filled ${[2].includes(p.id) ? "light" : ""}`,
      `${p.name}, ${p.done && event === "done" ? "restore act" : title}`,
    );
  return btn(
    event,
    mark + `<small>${title}</small>`,
    "stack finish " + (p.done ? "good" : "muted"),
    `${p.name}, ${p.done ? "restore act" : title}`,
  );
}
function preview(p) {
  const [name, art, dice, hit, wound, crit] = selected(p);
  return `<div class="mini-weapon divider">${btn("weapons", `<span class="serif">${name}</span><span class="narrow-weapon">${symbol(art)}</span><span class="numbers"><b>${dice}</b>${die(hit)}${die(wound)}${die(crit)}</span>`, "stack readout", `${p.name}, ${name}. ${dice} dice, hit ${hit}+, wound ${wound}+, critical ${threshold(crit)}. Change weapon.`)}${finish(p)}</div>`;
}
function mini(p) {
  const hit = btn("hit", `${die(face(p))}Hit`, "stack action hit divider", `${p.name}, monster hits on ${face(p)}+`);
  const defense = `<div class="posture divider">${btn("stat 5", `<small>Eva</small>${p.stats[5]}`, "stack", p.name + ", adjust evasion")}${btn("posture", p.down ? "Stand" : "Knock<br>down", p.down ? "solid" : "plate")}</div>`;
  const named = btn(
    "open",
    `<span class="serif">${p.name}${chevron}</span>${stateTag(p)}`,
    "open",
    `Open ${p.name}’s sheet, ${status(p)}. Hold to adjust attributes.`,
  );
  return `<article class="mini" data-person="${p.id}" style="--tone:${p.tone}" aria-label="${p.name}">
 <div class="upper">${named}${p.v.map((_, i) => resource(p, i)).join("")}${data.attack ? hit + action(p, "Dodge") : action(p, "Dash") + action(p, "Surge")}</div>
 <div class="lower">${p.a.map((_, i) => armor(p, i)).join("")}${data.attack ? defense : preview(p)}</div></article>`;
}
function reminder(p) {
  if (p.down && p.id === 2 && !p.stand && data.attack)
    return ["Turn start", "Fist & Tooth", "Stand at the start of either turn, once per round.", "Stand", "stand"];
  if (p.id === 2 && p.down)
    return ["Check knockdown", "Stalwart", "Ignore knockdown from brain trauma or intimidation.", "Stand", "posture"];
  if (p.down) return ["Knocked down", "Down", "Check for a chance to stand before the next act.", "Stand", "posture"];
  if (data.attack)
    return [
      "Monster turn",
      "Hit on " + face(p) + "+",
      "Take " + total(2) + " damage per hit. Tap a shield for each point.",
      "Details",
      "hit",
    ];
  if (p.id === 0 && p.slam && p.act)
    return [
      "After Slam",
      "Skewer",
      "Move 1 space and attack with +2 strength. Apply a spear wound roll to the next hit location.",
      "Use",
      "skewer",
    ];
  if (p.id === 0 && p.move && !p.done)
    return [
      "Screaming Coat",
      "Slam",
      "Move straight ahead. After 4+ spaces ending adjacent, apply knockback 1 and −1 toughness this round.",
      "Use",
      "slam",
    ];
  if (p.id === 3)
    return ["Survivors’ turn start", "Analyze", "If standing adjacent to the monster, reveal the top AI card and put it back."];
  if (p.id === 1) return ["Perfect hit", "Mighty Strike", "Gain +2 strength until the end of this attack."];
  if (p.id === 2) return ["On knockdown", "Stalwart", "Ignore knockdown from brain trauma or intimidation."];
  if (p.id === 4) return ["At the start of your act", "Antelope Mask", "If insane, gain 1 extra movement action."];
  if (p.id === 0)
    return [
      "Screaming Horns",
      "Scream",
      "Non-deaf insane survivors gain +1 movement this round. Other non-deaf survivors gain 1 insanity.",
    ];
  return ["Severe injury", "Waist", "Check your waist modifier before resolving a severe injury."];
}
function context(p) {
  const [when, title, desc, verb, event] = reminder(p);
  const cost = { slam: kd("m"), skewer: kd("q") };
  return `<section class="context"><div class="spread"><div><small class="accent">${when}</small><h3>${cost[event] || ""} ${title}</h3></div>${verb ? btn(event, verb, "solid") : ""}</div><p>${desc}</p></section>`;
}
function record(p) {
  const loadout = [
    ["horned-helm", p.id === 4 ? "Antelope Mask" : "Screaming Horns"],
    ["leather-vest", "Screaming Coat"],
    ["bracers", "Bracers"],
    [p.weapons[0][1], p.weapons[0][0]],
    ["skirt", "Waistguard"],
    ["greaves", "Greaves"],
    ["bandage-roll", "Bandages"],
  ];
  const refs = [
    ["Hunt XP", 4 + p.id],
    ["Courage", 3],
    ["Understanding", 4],
    ["Proficiency", p.id === 2 ? "Fist & Tooth" : "Spear"],
    ["Fighting arts", p.id === 1 ? "Mighty Strike" : "Piercer"],
    ["Abilities", ["Slam, Skewer", "Partner", "Stalwart", "Analyze", "Partner", "Infinite Lives"][p.id]],
    ["Disorders", "Binge Eating"],
  ];
  return `<div class="details"><div class="gear">${loadout.map(([ico, n], i) => btn("gear " + i, symbol(ico) + n, "plate stack")).join("")}<span></span><span></span></div><h3>Survivor record</h3>${refs.map(([k, v]) => `<div class="spread">${k}<small>${v}</small></div>`).join("")}</div>`;
}
function sheet(p, single) {
  const [name, art, ...values] = selected(p);
  const top = `<header class="sheet-top">${btn(single ? "stat" : "open", `<span class="serif">${p.name}</span>${single ? "" : symbol("maximize-2")}`, "open", single ? "Adjust " + p.name + "’s attributes" : "Open " + p.name + "’s sheet")}${btn("posture", stateTag(p, true), "", p.down ? "Stand" : "Knock down")}${btn("move", kd("m") + p.move, p.move ? "" : "spent", "Movement remaining")}${btn("act", kd("q") + p.act, p.act ? "" : "spent", "Activation remaining")}</header>`;
  const targets = values
    .map((n, i) =>
      btn(
        "target " + i,
        `<small>${["Dice", "Hit", "Wound", "Crit"][i]}</small>${i ? die(n) : `<span class="serif">${n}</span>`}`,
        "stack " + (i === 3 ? "bad" : ""),
        `${["Dice", "Hit", "Wound", "Critical"][i]} ${n}`,
      ),
    )
    .join("");
  return `<article data-person="${p.id}" style="--tone:${p.tone}" class="sheet" aria-label="${p.name}">
 <div class="entry scroll">${top}
 <div class="triad">${p.v.map((_, i) => resource(p, i, true)).join("")}</div>
 <div class="armor">${p.a.map((_, i) => armor(p, i, true)).join("")}</div>
 <div class="stats">${p.stats.map((val, i) => btn("stat " + i, `<small>${["Move", "Speed", "Acc", "Str", "Luck", "Eva"][i]}</small><span class="serif">${val}</span>`, "stack " + (i ? "divider" : ""), `Adjust ${attrs[i]}, ${val}`)).join("")}</div>
 ${btn("weapons", `${symbol("arrow-left-right")}<span class="serif">${name}</span>${symbol(art)}`, "weapon plate", "Change weapon, " + name)}
 <div class="targets">${targets}</div>${context(p)}
 ${btn("record", "Gear &amp; record" + symbol("chevron-down"), "record")}${record(p)}</div>
 <footer class="local">${["Dodge", "Dash", "Surge"].map((a) => action(p, a, true)).join("")}${finish(p, true)}${single ? menu() : ""}</footer></article>`;
}
function overview() {
  const partyNow = party(),
    ready = partyNow.filter((p) => !p.down && (data.attack || !p.done)).length;
  const active = data.attack ? "Monster turn" : "Survivors’ turn";
  const phaseCount = ready + (data.attack ? " threat" + (ready === 1 ? "" : "s") : " ready");
  const tokens = data.tokens
    .map((v, i) => (v ? `${profile[i].slice(0, 3)} ${shown(v)}` : ""))
    .filter(Boolean)
    .join(", ");
  const life = `<span class="meter"><b>${data.life} / 15</b><span class="track">${Array.from({ length: 15 }, (_, j) => `<s class="${j < data.life ? "lit" : ""}"></s>`).join("")}</span></span>`;
  const monster = `<div class="beast">${btn("lion", `<span class="serif">White Lion</span><span class="level">${kd("l")} 2</span>`, "", "White Lion, level 2. Edit attack and tokens.")}${btn("lion", life, "", `White Lion, ${data.life} life remaining`)}${btn("lion", `<span class="tough flex">Tough ${total(3)}${chevron}</span><span class="wide profile">${[3, 0, 1, 2].map((i) => `<span><small>${profile[i]}</small><b>${i === 1 ? 2 - data.tokens[1] + "+" : total(i)}</b></span>`).join("")}</span>`, "", "Monster profile and tokens")}</div>`;
  let cuePerson = partyNow[0];
  if (data.start) cuePerson = partyNow[3];
  if (data.attack || (partyNow[2].down && partyNow[2].justDown)) cuePerson = partyNow[2];
  const cue = reminder(cuePerson);
  const hint = btn(
    "reminders",
    `<span class="flex leading"><span class="accent">${cuePerson.name}</span><span class="serif">${cue[1]}</span></span><span class="snippet">${cue[0]}</span><span class="badge">${partyNow.length}</span>${chevron}`,
  );
  return `<header class="mast side ${data.attack ? "combat" : ""}"><div class="headrow"><h1>Showdown</h1><b>Round ${data.round}<span class="wide">${active}</span></b><span class="small-screen" style="justify-self:end">${undo()}</span></div>
 ${monster}<div class="spread phase small-screen"><h2>${active}</h2>${btn(tokens ? "lion" : "menu", tokens ? `<span>${tokens}</span>` : phaseCount + chevron, tokens ? "tokens" : "muted")}</div><div class="wide">${undo("Undo")}${menu()}</div></header>
 <section class="mobile-list side scroll" aria-label="Party"><div class="list-inner">${partyNow.map(mini).join("")}</div></section>
 <div class="parallel" aria-label="Survivor sheets">${partyNow.map((p) => sheet(p, false)).join("")}</div>
 <footer class="bottom side"><div class="cue" style="--tone:${cuePerson.tone}">${hint}</div><div class="wide">${btn("menu", `<span class="serif ready-count">${phaseCount}</span>${chevron}`)}${btn("reminders", `<span class="accent">Reminders</span>`, "muted")}${tokens ? btn("lion", tokens, "tokens") : ""}</div>
 <div class="global">${btn("wound", symbol("bleeding-wound") + "Wound", "cut", "Record a monster wound", !data.life)}${btn("phase", (data.attack ? "Survivors’ turn" : "Monster turn") + chevron, "solid")}${menu()}</div></footer>`;
}
function singleView() {
  return `<div class="single"><div class="pager side">${btn("back", symbol("chevron-left") + "Showdown", "back")}
 <div class="flex">${btn("prev", symbol("chevron-left"), "", "Previous survivor")}<span class="index" aria-live="polite"></span>${btn("next", chevron, "", "Next survivor")}</div>${undo()}</div>
 <div class="deck" aria-label="Swipe between survivor sheets">${party()
   .map((p) => sheet(p, true))
   .join("")}</div></div>`;
}
function collect() {
  const rows = get(".mobile-list"),
    parallel = get(".parallel");
  if (rows?.clientWidth) topOfList = rows.scrollTop;
  if (parallel?.clientWidth) leftOfList = parallel.scrollLeft;
  for (const x of base.querySelectorAll(".sheet")) if (x.clientWidth) positions[Number(x.dataset.person)] = get(".entry", x).scrollTop;
}
function setIndex(i) {
  focus = i;
  get(".index").textContent = i + 1 + " / " + data.count;
  get('[data-event="prev"]').disabled = i === 0;
  get('[data-event="next"]').disabled = i === data.count - 1;
  base.querySelectorAll(".sheet").forEach((el, j) => (el.inert = j !== i));
}
function paint(animate = false) {
  base.style.setProperty("--n", data.count);
  base.innerHTML = focus < 0 ? overview() : singleView();
  if (animate) {
    base.classList.remove("enter");
    void base.offsetWidth;
    base.classList.add("enter");
  }
  for (const x of base.querySelectorAll(".sheet")) get(".entry", x).scrollTop = positions[Number(x.dataset.person)];
  if (focus >= 0) {
    const deck = get(".deck");
    deck.scrollLeft = deck.clientWidth * focus;
    setIndex(focus);
    deck.onscroll = () => {
      if (!deck.isConnected || !deck.clientWidth) return;
      const i = Math.min(data.count - 1, Math.max(0, Math.round(deck.scrollLeft / deck.clientWidth)));
      if (i !== focus) setIndex(i);
    };
  } else {
    get(".mobile-list").scrollTop = topOfList;
    get(".parallel").scrollLeft = leftOfList;
  }
}
function closePanel(restore = true) {
  panel = null;
  base.inert = false;
  layer.replaceChildren();
  if (restore && lastOpener?.isConnected) lastOpener.focus({ preventScroll: true });
}
function notify(msg) {
  clearTimeout(toast);
  note.hidden = !msg;
  note.textContent = msg;
  if (msg) toast = setTimeout(() => (note.hidden = true), 1350);
}
function zoom(id) {
  const from = focus;
  notify("");
  collect();
  closePanel(false);
  focus = id;
  paint(true);
  if (id < 0) {
    for (const node of base.querySelectorAll(`[data-person="${from}"]`)) {
      if (!node.clientWidth) continue;
      node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      get(".open", node)?.focus({ preventScroll: true });
    }
  } else get(".back").focus({ preventScroll: true });
}
function slide(dir) {
  const deck = get(".deck");
  if (!deck) return;
  const index = Math.max(0, Math.min(data.count - 1, focus + dir));
  deck.scrollTo({
    left: deck.clientWidth * index,
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}
function show(kind, id = focus, idx = 0) {
  if (!panel) lastOpener = document.activeElement;
  const existingTop = panel ? get(".dialog")?.scrollTop : 0;
  base.inert = true;
  notify("");
  panel = { kind, id, idx };
  const p = data.people[id],
    who = p?.name;
  let title = "",
    html = "";
  const step = (key, label, val) =>
    `<div class="step"><span>${label}</span>${btn(`delta ${key} -1`, symbol("minus"), "plate", "Decrease " + label)}<strong>${val}</strong>${btn(`delta ${key} 1`, symbol("plus"), "plate", "Increase " + label)}</div>`;
  const option = (code, heading, right = chevron, cls = "plate") => btn(code, heading + right, "option " + cls);
  switch (kind) {
    case "menu":
      title = "Showdown";
      html = `<h3>Party size</h3><div class="picker">${[4, 5, 6].map((n) => btn("count " + n, n + " survivors", n === data.count ? "solid" : "plate")).join("")}</div>`;
      html += option("lion", "White Lion", "<span>" + data.life + " / 15</span>") + option("reminders", "Turn reminders");
      if (p) html += option("back", "Back to showdown") + option("weapons", "Change " + who + "’s weapon");
      html +=
        `<p>Tap a name to open a sheet. Hold it for quick attribute changes. Swipe sideways or use the arrows to change survivors. Pinch in or tap Showdown to return.</p><p>Tap a flame or brain to spend 1, a drop to add 1 bleeding or a shield to take 1 damage. Hold a counter or shield to adjust it either way.</p>` +
        option("reset", "Reset this preview", symbol("undo-2"));
      break;
    case "lion":
      title = "White Lion";
      html =
        `<p>Level 2. Base attack with 2 speed, 2+ accuracy and 1 damage.</p>` +
        step("life", "Life", data.life) +
        `<p>Attribute tokens</p>` +
        profile.map((label, i) => step("token" + i, label, shown(data.tokens[i]))).join("");
      break;
    case "reminders":
      title = data.attack ? "Monster turn" : "Survivors’ turn";
      html = party()
        .map((person) => {
          const [when, name, msg, verb, op] = reminder(person);
          return `<div data-person="${person.id}" style="--tone:${person.tone}"><div class="spread"><b class="accent">${person.name}</b><small>${when}</small></div>${option(op || "open", name, verb || chevron)}<p class="hint">${msg}</p></div>`;
        })
        .join("");
      break;
    case "hit":
      title = who;
      html =
        `<h3>Hit on ${face(p)}+</h3><p>${total(0)} speed, ${2 - data.tokens[1]} accuracy, ${p.stats[5]} evasion. Take ${total(2)} damage per hit. Use your physical dice and tap each affected armor location.</p>` +
        option("stat 5", "Evasion", `<b>${p.stats[5]}</b>`) +
        option("lion", "Monster tokens");
      break;
    case "weapons":
      title = who + "’s weapons";
      html = p.weapons
        .map(
          ([name, art, dice, hit, wound, crit], i) =>
            option(
              "equip " + i,
              `<span class="flex">${symbol(art)} ${name}</span>`,
              i === p.weapon ? symbol("check") : chevron,
              i === p.weapon ? "chosen" : "plate",
            ) + `<p class="hint">${dice} dice, hit ${hit}+, wound ${wound}+, critical ${threshold(crit)}</p>`,
        )
        .join("");
      break;
    case "res":
      title = who;
      html = vitals.map((k, i) => step("v" + i, k, p.v[i])).join("");
      break;
    case "armor":
      title = who + "’s " + zones[idx].toLowerCase();
      html =
        step("a" + idx, "Armor", p.a[idx]) +
        step("i" + idx, "Injury boxes", p.injury[idx]) +
        `<p>${idx ? "The second box is heavy." : "The head has only a heavy injury box."}</p>`;
      break;
    case "stat":
      title = who + "’s attributes";
      html = attrs.map((name, i) => step("s" + i, name, p.stats[i])).join("");
      break;
    case "target":
      title = selected(p)[0];
      html =
        ["Dice", "Hit", "Wound", "Crit"].map((name, i) => step("t" + i, name, selected(p)[i + 2])).join("") +
        `<p>Reference values for your physical rolls.</p>`;
      break;
    case "gear":
      title = ["Screaming Horns", "Screaming Coat", "Bracers", p.weapons[0][0], "Waistguard", "Greaves", "Bandages"][idx];
      if (idx === 0 && p.id === 4) title = "Antelope Mask";
      html = `<p>${["Scream. Non-deaf insane survivors gain +1 movement for this round. All other non-deaf survivors gain 1 insanity.", "Slam. Full move straight ahead. If you move 4+ spaces and stop adjacent to the monster, it suffers knockback 1 and −1 toughness until the end of the round.", "Arm armor", "Equipped weapon", "Waist armor", "Leg armor", "Remove bleeding from yourself or an adjacent survivor."][idx]}</p>`;
      if (title === "Antelope Mask") html = "<p>At the start of your act, gain 1 movement action if insane.</p>";
      if (idx === 3) html += option("weapons", "Switch weapon");
      break;
  }
  layer.innerHTML = `<div class="veil"><section class="dialog scroll" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><header class="spread"><h2 id="dialog-title">${title}</h2>${btn("close", symbol("x"), "", "Close")}</header>${html}</section></div>`;
  if (existingTop) get(".dialog").scrollTop = existingTop;
  get('[data-event="close"]').focus({ preventScroll: true });
}
function change(key, step, p) {
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n + step));
  if (key === "life") {
    data.life = clamp(data.life, 0, 15);
    return;
  }
  if (key.startsWith("token")) {
    const j = Number(key.slice(5));
    data.tokens[j] = clamp(data.tokens[j], -5, 5);
    return;
  }
  const j = Number(key.slice(1));
  switch (key[0]) {
    case "v":
      p.v[j] = clamp(p.v[j], 0, [5, 99, 5][j]);
      break;
    case "a":
      p.a[j] = clamp(p.a[j], 0, 99);
      break;
    case "i":
      p.injury[j] = clamp(p.injury[j], 0, j ? 2 : 1);
      break;
    case "s":
      p.stats[j] = clamp(p.stats[j], -9, 20);
      break;
    case "t":
      selected(p)[j + 2] = clamp(selected(p)[j + 2], 1, 10);
      break;
  }
}
function activate(button) {
  const [op, arg, value] = button.dataset.event.split(" "),
    n = Number(arg);
  const id = Number(button.closest("[data-person]")?.dataset.person ?? panel?.id ?? focus);
  const p = data.people[id];
  const key = button.dataset.event;
  switch (op) {
    case "close":
      return closePanel();
    case "back":
      return zoom(-1);
    case "open":
      return zoom(id);
    case "next":
      return slide(1);
    case "prev":
      return slide(-1);
    case "menu":
    case "weapons":
    case "hit":
    case "stat":
    case "target":
    case "lion":
    case "reminders":
    case "gear":
      return show(op, id, n);
    case "record": {
      const parent = button.closest(".entry");
      const below = button.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      parent.scrollTo({
        top: below < 20 ? 0 : parent.scrollTop + below,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
      return;
    }
    case "undo": {
      if (!undoStack.length) return;
      collect();
      data = undoStack.pop();
      focus = Math.min(focus, data.count - 1);
      paint();
      notify("Change undone");
      return;
    }
  }
  collect();
  undoStack.push(structuredClone(data));
  if (undoStack.length > 55) undoStack.shift();
  let msg = "";
  switch (op) {
    case "reset":
      data = original();
      positions.fill(0);
      topOfList = 0;
      leftOfList = 0;
      focus = -1;
      break;
    case "delta":
      change(arg, Number(value), p);
      break;
    case "count":
      data.count = n;
      if (focus >= n) focus = -1;
      break;
    case "wound":
      data.life = Math.max(0, data.life - 1);
      break;
    case "phase":
      data.attack = !data.attack;
      data.start = !data.attack;
      for (const person of data.people) person.justDown = false;
      if (data.attack) {
        data.round++;
        for (const person of data.people) {
          person.used = [];
          person.stand = false;
        }
      } else {
        for (const person of data.people) {
          person.done = false;
          person.move = 1;
          person.act = 1;
          person.slam = false;
        }
      }
      break;
    case "res":
      if (n !== 2 && !p.v[n]) {
        undoStack.pop();
        return show("res", id, n);
      }
      change("v" + n, n === 2 ? 1 : -1, p);
      break;
    case "armor":
      if (p.a[n]) p.a[n]--;
      else if (p.injury[n] < (n ? 2 : 1)) {
        p.injury[n]++;
        const heavy = p.injury[n] === (n ? 2 : 1);
        msg = p.name + ", " + zones[n].toLowerCase() + (heavy ? " heavy injury" : " light injury");
        if (heavy) p.down = true;
      } else {
        undoStack.pop();
        notify(p.name + ", check severe " + zones[n].toLowerCase() + " injury");
        return;
      }
      break;
    case "survival":
      if (p.used.includes(arg)) {
        p.used = p.used.filter((x) => x !== arg);
        p.v[0] = Math.min(5, p.v[0] + 1);
      } else {
        p.used.push(arg);
        p.v[0] = Math.max(0, p.v[0] - 1);
      }
      break;
    case "equip":
      p.weapon = n;
      break;
    case "posture":
      p.down = !p.down;
      p.justDown = p.down;
      if (p.id === 2 && p.down) msg = "Stalwart ignores brain trauma and intimidation knockdowns.";
      break;
    case "move":
    case "act":
      p[op] = 1 - p[op];
      break;
    case "done":
      data.start = false;
      p.done = !p.done;
      p.act = p.move = p.done ? 0 : 1;
      break;
    case "stand":
      p.down = false;
      p.stand = true;
      break;
    case "skewer":
      data.start = false;
      p.slam = false;
      p.act = 0;
      msg = "Skewer used. Apply +2 strength for this attack.";
      break;
    case "slam":
      data.start = false;
      p.slam = true;
      p.move = 0;
      break;
  }
  if (op !== "delta") closePanel(false);
  paint();
  if (op === "delta") show(panel.kind, panel.id, panel.idx);
  const scope = op === "delta" ? layer : base;
  const replacement = [...scope.querySelectorAll("[data-event]")].find(
    (el) =>
      el.clientWidth && el.dataset.event === key && (op === "delta" || Number(el.closest("[data-person]")?.dataset.person ?? focus) === id),
  );
  replacement?.focus({ preventScroll: true });
  notify(msg);
}
let hold = null,
  pressPoint = null;
function release() {
  clearTimeout(hold);
  hold = null;
  pressPoint = null;
}
function adjust(btn) {
  if (!btn) return;
  const [type, n] = btn.dataset.event.split(" ");
  if (!["res", "armor", "open"].includes(type)) return;
  blockedUntil = performance.now() + 480;
  show(type === "open" ? "stat" : type, Number(btn.closest("[data-person]").dataset.person), Number(n));
}
study.addEventListener("pointerdown", (event) => {
  release();
  const btn = event.target.closest('[data-event^="res "],[data-event^="armor "],[data-event="open"]');
  if (!event.isPrimary || !btn || event.button !== 0) return;
  pressPoint = [event.clientX, event.clientY];
  hold = setTimeout(() => adjust(btn), 520);
});
study.addEventListener("pointermove", (e) => {
  if (pressPoint && Math.hypot(e.clientX - pressPoint[0], e.clientY - pressPoint[1]) > 9) release();
});
for (const type of ["pointerup", "pointercancel", "pointerleave"]) study.addEventListener(type, release);
study.addEventListener("contextmenu", (e) => {
  const btn = e.target.closest('[data-event^="res "],[data-event^="armor "],[data-event="open"]');
  if (!btn) return;
  e.preventDefault();
  release();
  adjust(btn);
});
study.addEventListener("click", (e) => {
  if (performance.now() < blockedUntil && e.detail) return;
  if (e.target.classList.contains("veil")) return closePanel();
  const button = e.target.closest("button[data-event]");
  if (button && !button.disabled) activate(button);
});
let pinch = 0,
  wantsParty = false;
const span = (touches) => Math.hypot(touches[1].clientX - touches[0].clientX, touches[1].clientY - touches[0].clientY);
function unzoomed() {
  return (window.visualViewport?.scale ?? 1) <= 1.02;
}
study.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches.length !== 2 || panel || focus < 0 || !unzoomed()) return;
    release();
    pinch = span(e.touches);
    wantsParty = false;
  },
  { passive: true },
);
study.addEventListener(
  "touchmove",
  (e) => {
    if (!pinch || e.touches.length !== 2) return;
    const size = span(e.touches);
    if (size > 1.07 * pinch || !unzoomed()) {
      pinch = 0;
      wantsParty = false;
    } else {
      if (size < pinch && e.cancelable) e.preventDefault();
      wantsParty = pinch - size > 30 && size < 0.73 * pinch;
    }
  },
  { passive: false },
);
function finishPinch() {
  if (wantsParty && focus >= 0 && !panel && unzoomed()) {
    blockedUntil = performance.now() + 420;
    zoom(-1);
  }
  wantsParty = false;
  pinch = 0;
}
study.addEventListener("touchend", finishPinch, { passive: true });
study.addEventListener(
  "touchcancel",
  () => {
    pinch = 0;
    wantsParty = false;
  },
  { passive: true },
);
document.addEventListener("keydown", (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === "Escape") {
    if (panel) closePanel();
    else if (focus >= 0) zoom(-1);
    return;
  }
  if (panel && e.key === "Tab") {
    const all = [...layer.querySelectorAll("button:not(:disabled)")],
      first = all[0],
      last = all.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    }
    if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
  if (panel) return;
  if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && focus >= 0) {
    e.preventDefault();
    slide(e.key === "ArrowRight" ? 1 : -1);
  }
  if ((e.key === "+" || e.key === "-") && document.activeElement?.matches('button[data-event^="res "],button[data-event^="armor "]'))
    adjust(document.activeElement);
});
new ResizeObserver(() => {
  const deck = get(".deck");
  if (deck && focus >= 0) deck.scrollLeft = focus * deck.clientWidth;
}).observe(study);
paint();
