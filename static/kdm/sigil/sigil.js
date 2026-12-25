import { alive, standing, threat, ready, clamp, net, stat, survivorStats } from "../chorus/profile.js";
import { milestones } from "../folio/records.js";
import {
  mount,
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
  metrics,
  targets,
  armor,
  posture,
  survivalAction,
  actionBar,
  gear,
  record,
  toggle,
  sub,
  numeric,
  tokenCount,
  vitalButtons,
} from "../folio/folio.js";

const crests = ["butterfly", "wolf-head", "ram-profile", "stag-head", "raven", "scarab-beetle"];

function resource(p, key, symbol) {
  return btn(
    `spend:${p.id}:${key}`,
    `${icon(symbol)}${p[key]}`,
    `spend ${key}`,
    `Decrease ${p.name}’s ${key}, ${p[key]} left`,
    undefined,
    !p[key],
  );
}
function nameplate(p, defending) {
  const status = posture(p);
  let hint = status;
  if (threat(p)) {
    hint = p.acted ? "Acted" : "Ready";
    if (defending) hint = "Threat";
    if (p.priority) hint = "Priority";
  }
  const stamp = btn(
    `down:${p.id}`,
    icon(crests[p.id]) + (standing(p) ? "" : icon("falling")),
    "crest",
    `${p.name}, ${status}. ${p.down ? "Stand up" : "Knock down"}`,
    p.down,
    !alive(p),
  );
  const badge = p.bleeding ? `<small class="bleed">${icon("droplet")}${p.bleeding}</small>` : "";
  return (
    stamp +
    btn(
      `pick:${p.id}`,
      `<strong>${escapeText(p.name)}</strong><small>${hint}${badge}${tokenCount(p)}</small>`,
      "person",
      `Open ${p.name}’s record, ${hint}`,
    )
  );
}
function strip(p) {
  const defending = state.phase === "monster";
  const m = monster();
  const threshold = clamp(m.accuracy - net(m.tokens.accuracy) + stat(p, "evasion"));
  const actions = defending
    ? `<div class="incoming"><small>Hit on</small><b>${threat(p) ? threshold + "+" : "N/A"}</b></div>${survivalAction(p, "Dodge")}`
    : survivalAction(p, "Surge") + survivalAction(p, "Dash");
  const act = btn(
    `act:${p.id}`,
    `<span>${p.acted ? icon("check") : ""}</span>Acted`,
    "acted",
    `Mark ${p.name} acted`,
    p.acted,
    !standing(p),
  );
  const weapon = btn(
    `swap:${p.id}`,
    `${icon("arrow-left-right")}<span>${escapeText(p.weapon)}</span>`,
    "exchange",
    `Switch ${p.name}’s weapon, ${p.weapon}`,
  );
  const offense = `<div class="offense">${weapon}
      <div class="rolls">${standing(p) ? '<div class="legend targets"><span>Dice</span><span>Hit</span><span>Wound</span><span>Crit</span></div>' : ""}
      <div class="targets">${targets(p)}</div></div>${act}</div>`;
  const defense = `<div class="armor">${armor(p, true)}</div>`;
  return `<article aria-label="${escapeText(p.name)}" class="strip ${crests[p.id]} ${threat(p) ? "threat" : "safe"} ${standing(p) ? "" : "fallen"} ${selected === p.id && wide.matches ? "chosen" : ""}">
      <div class="summary">${nameplate(p, defending)}
      ${resource(p, "survival", "flame")}${resource(p, "insanity", "brain")}
      <div class="moves">${actions}</div></div>
      ${defending && !wide.matches ? "" : offense}
      ${defending || wide.matches ? defense : ""}
    </article>`;
}

function roster() {
  const defending = state.phase === "monster";
  const n = people().filter(defending ? threat : ready).length;
  let count = `${n} of ${state.count} ready`;
  if (defending) count = `Threats ${n} / ${state.count}`;
  return `<section aria-label="Survivors" class="roster">
      <div class="turn">${btn("edit:round", phases[state.phase] + icon("chevron-down"), "phase-name")}<b>${count}</b></div>
      ${reminders()}
      <div class="stack">${people().map(strip).join("")}</div>
    </section>`;
}

// The printed checkpoints are a scale. Only the two large stepper buttons are interactive.
function progress(p, key) {
  const [name, max, levels] = milestones[key];
  const scale = Array.from(
    { length: max },
    (_, i) => `<i class="${i < p[key] ? "filled" : ""} ${levels.includes(i + 1) ? "checkpoint" : ""}"></i>`,
  ).join("");
  return `<div class="field development"><span>${name}<span aria-hidden="true" class="scale">${scale}</span></span>${numeric(p, key, name, 0, max)}</div>`;
}

function sheet(p, side = false) {
  const crest = crests[p.id];
  const identity = side
    ? btn("edit:sheet", `${icon(crest)}<strong>${escapeText(p.name)}</strong>${icon("maximize-2")}`, "enlarge", `Expand ${p.name}’s record`)
    : "";
  const stance = btn(
    `down:${p.id}`,
    `${icon(standing(p) ? crest : "falling")}${posture(p)}`,
    "position",
    `Change posture, ${posture(p)}`,
    p.down,
    !alive(p),
  );
  const heading = `<div class="record-heading ${crest}">${identity}${stance}${side ? "" : btn("edit:status", "Status" + icon("chevron-right"), "link")}</div>`;
  const vital = `${vitalButtons(p)}<div class="flags">${toggle(p, "blind", "Blind spot")}${toggle(p, "priority", "Priority target")}</div>`;
  return `${heading}
      <div class="sheet-content ${crest}">
        <div class="totals">${metrics(p, survivorStats)}</div>
        ${side ? "" : vital}
        ${sub("Gear grid", "edit:weapon", "Weapon")}
        ${gear(p, true, false)}
        ${side ? vital : ""}
        ${record(p, progress)}
      </div>
      ${actionBar(p)}`;
}
function board() {
  return `${top()}<main>${roster()}${wide.matches ? `<aside aria-label="Selected survivor">${sheet(current(), true)}</aside>` : ""}</main>${dock()}`;
}

mount({ vertical: true, board, sheet });
