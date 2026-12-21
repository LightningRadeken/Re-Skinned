// ================================================================
// Re-Skinned: game.js
// ================================================================

// ---------- Tunable rules ----------
const HAND_SIZE = 5;       // cards drawn at the start of each turn
const MAX_ENERGY = 3;      // energy refilled each turn
const PLAYER_MAX_HP = 40;
const STARTER_DECK = [
  "claw", "claw", "claw", "claw",
  "carapace", "carapace", "carapace", "carapace",
  "warp", "warp",
];

// ---------- Data + saved progress ----------
const DATA = { cards: [], enemies: [] };
const SAVE_KEY = "reskinned.save";

const save = loadSave();

function loadSave() {
  const defaults = { seen: [], settings: { volume: 70, speed: "normal", shake: true } };
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
    return {
      seen: raw.seen || defaults.seen,
      settings: { ...defaults.settings, ...(raw.settings || {}) },
    };
  } catch {
    return defaults;
  }
}

function persist() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
}

function markSeen(cardId) {
  if (!save.seen.includes(cardId)) {
    save.seen.push(cardId);
    persist();
  }
}

const cardById = (id) => DATA.cards.find((c) => c.id === id);
const $ = (id) => document.getElementById(id);

// ---------- Screens ----------
function showScreen(id) {
  for (const s of document.querySelectorAll(".screen")) s.classList.add("hidden");
  $(id).classList.remove("hidden");
}

// ---------- Settings ----------
function speedMultiplier() {
  return { slow: 1.6, normal: 1, fast: 0.5 }[save.settings.speed] ?? 1;
}

function applySettings() {
  document.documentElement.style.setProperty("--speed", speedMultiplier());
  document.body.classList.toggle("no-shake", !save.settings.shake);
}

function openSettings() {
  $("set-volume").value = save.settings.volume;
  $("set-speed").value = save.settings.speed;
  $("set-shake").checked = save.settings.shake;
  $("settings").classList.remove("hidden");
}

function wireSettings() {
  $("set-volume").oninput = (e) => { save.settings.volume = Number(e.target.value); persist(); };
  $("set-speed").onchange = (e) => { save.settings.speed = e.target.value; persist(); applySettings(); };
  $("set-shake").onchange = (e) => { save.settings.shake = e.target.checked; persist(); applySettings(); };
  $("btn-settings-close").onclick = () => $("settings").classList.add("hidden");
}

// ---------- Card rendering ----------
function describe(card) {
  return card.effects.map((fx) => {
    if (fx.type === "damage") return `Deal ${fx.amount} damage.`;
    if (fx.type === "armor") return `Gain ${fx.amount} armor.`;
    if (fx.type === "draw") return `Draw ${fx.amount} card${fx.amount > 1 ? "s" : ""}.`;
    return "";
  }).join(" ");
}

function cardEl(card) {
  const el = document.createElement("div");
  el.className = "card";
  el.dataset.faction = card.faction;
  el.innerHTML = `
    <div class="cost">${card.cost}</div>
    <div class="name">${card.name}</div>
    <div class="art"></div>
    <div class="text">${describe(card)}</div>
    <div class="faction">${card.faction}</div>`;
  return el;
}

// ---------- Collection ----------
function renderCollection() {
  const grid = $("collection-grid");
  grid.innerHTML = "";
  for (const card of DATA.cards) {
    if (save.seen.includes(card.id)) {
      grid.appendChild(cardEl(card));
    } else {
      const el = document.createElement("div");
      el.className = "card locked";
      el.innerHTML = `<div class="name">?</div><div>Not found yet</div>`;
      grid.appendChild(el);
    }
  }
  $("collection-count").textContent = `${save.seen.length} of ${DATA.cards.length} found`;
}

// ---------- Placeholder art ----------
// Swap this for <img src="..."> once you have real illustrations.
function sprite(color, eyes = 2, spikes = true) {
  const xs = eyes === 1 ? [80] : eyes === 3 ? [55, 80, 105] : [62, 98];
  const eyeSvg = xs.map((x) =>
    `<circle cx="${x}" cy="78" r="9" fill="#f4ecd8"/><circle cx="${x + 2}" cy="79" r="4" fill="#15101c"/>`
  ).join("");
  const spikeSvg = spikes
    ? [45, 70, 95].map((x) => `<path d="M${x} 50 L${x + 10} 14 L${x + 20} 50Z" fill="${color}"/>`).join("")
    : "";
  return `<svg viewBox="0 0 160 180" aria-hidden="true">
    ${spikeSvg}
    <path d="M30 165 C8 110 20 50 80 40 C140 50 152 110 130 165 Z" fill="${color}"/>
    <ellipse cx="80" cy="135" rx="34" ry="26" fill="rgba(0,0,0,.2)"/>
    ${eyeSvg}
    <path d="M60 112 Q80 128 100 112" stroke="#15101c" stroke-width="4" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// ================================================================
// COMBAT
// ================================================================
let run = null;   // the current run: { hp, maxHp, deck: [cardId, ...] }
let c = null;     // the current combat

const wait = (ms) => new Promise((r) => setTimeout(r, ms * speedMultiplier()));

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function startRun() {
  run = { hp: PLAYER_MAX_HP, maxHp: PLAYER_MAX_HP, deck: [...STARTER_DECK] };
  startCombat();
}

function startCombat() {
  // Pick two enemies for now. Factions will filter this pool later.
  const picks = shuffle([...DATA.enemies]).slice(0, 2).map((e) => ({
    ...e, maxHp: e.hp, armor: 0, step: 0,
  }));

  c = {
    hp: run.hp,
    maxHp: run.maxHp,
    armor: 0,
    energy: MAX_ENERGY,
    drawPile: shuffle(run.deck.map((id) => ({ ...cardById(id) }))),
    hand: [],
    discard: [],
    enemies: picks,
    selected: null,
    busy: false,
    over: false,
  };

  showScreen("combat");
  startTurn();
}

function startTurn() {
  c.energy = MAX_ENERGY;
  c.armor = 0;
  drawCards(HAND_SIZE);
  c.busy = false;
  render();
}

// Draw n cards. If the deck runs out, shuffle the discard pile back in.
function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (c.drawPile.length === 0) {
      if (c.discard.length === 0) break;       // nothing left anywhere
      c.drawPile = shuffle(c.discard);
      c.discard = [];
    }
    const card = c.drawPile.pop();
    markSeen(card.id);
    c.hand.push(card);
  }
}

function dealDamage(target, amount) {
  const blocked = Math.min(target.armor, amount);
  target.armor -= blocked;
  target.hp = Math.max(0, target.hp - (amount - blocked));
}

const livingEnemies = () => c.enemies.filter((e) => e.hp > 0);
const needsTarget = (card) => card.effects.some((fx) => fx.type === "damage");

function onCardClick(card) {
  if (c.busy || c.over || c.energy < card.cost) return;

  if (!needsTarget(card)) return playCard(card, null);

  const alive = livingEnemies();
  if (alive.length === 1) return playCard(card, alive[0]);

  c.selected = c.selected === card ? null : card;   // click again to cancel
  render();
}

function onEnemyClick(enemy) {
  if (c.selected && enemy.hp > 0) playCard(c.selected, enemy);
}

function playCard(card, target) {
  c.energy -= card.cost;
  c.selected = null;

  for (const fx of card.effects) {
    if (fx.type === "damage") dealDamage(target, fx.amount);
    if (fx.type === "armor") c.armor += fx.amount;
    if (fx.type === "draw") drawCards(fx.amount);
  }

  c.hand.splice(c.hand.indexOf(card), 1);
  c.discard.push(card);
  render();

  if (target) flash(`enemy-${c.enemies.indexOf(target)}`);
  if (livingEnemies().length === 0) finish(true);
}

async function endTurn() {
  if (c.busy || c.over) return;
  c.busy = true;

  // Unplayed cards go to the discard pile
  c.discard.push(...c.hand);
  c.hand = [];
  c.selected = null;
  render();

  for (const [i, e] of c.enemies.entries()) {
    if (e.hp <= 0) continue;
    await wait(450);
    e.armor = 0;
    const action = e.actions[e.step % e.actions.length];
    if (action.type === "attack") {
      dealDamage(c, action.amount);
      render();
      flash("player");
    } else if (action.type === "block") {
      e.armor += action.amount;
      render();
    }
    e.step++;
    render();
    if (c.hp <= 0) return finish(false);
  }

  await wait(300);
  startTurn();
}

function finish(won) {
  c.over = true;
  run.hp = c.hp;
  $("result-title").textContent = won ? "Victory" : "Defeated";
  $("result-text").textContent = won
    ? "The rift quiets. Rewards and the next fight come later in development."
    : "Your skin tears. Try a new run.";
  setTimeout(() => $("result").classList.remove("hidden"), 400 * speedMultiplier());
}

// ---------- Combat rendering ----------
function flash(id) {
  const el = document.querySelector(`[data-id="${id}"]`);
  if (!el) return;
  el.classList.remove("hit");
  void el.offsetWidth;            // restart the animation
  el.classList.add("hit");
}

function combatantEl({ id, name, hp, maxHp, armor, art, intent, dead, targetable, onClick }) {
  const el = document.createElement("div");
  el.className = "combatant" + (dead ? " dead" : "") + (targetable ? " targetable" : "");
  el.dataset.id = id;
  el.innerHTML = `
    <div class="intent ${intent ? intent.type : ""}">${intent ? intentText(intent) : ""}</div>
    <div class="hpbar">
      <div class="fill" style="width:${(hp / maxHp) * 100}%"></div>
      <div class="label">${hp} / ${maxHp}</div>
    </div>
    <div class="armor-badge">${armor > 0 ? "Armor " + armor : ""}</div>
    ${art}
    <div class="name">${name}</div>`;
  if (onClick) el.onclick = onClick;
  return el;
}

function intentText(a) {
  return a.type === "attack" ? `Attack ${a.amount}` : `Block ${a.amount}`;
}

function render() {
  // Characters
  const playerSide = $("player-side");
  playerSide.innerHTML = "";
  playerSide.appendChild(combatantEl({
    id: "player", name: "You", hp: c.hp, maxHp: c.maxHp, armor: c.armor,
    art: sprite("#7a4fa3", 2, true),
  }));

  const enemySide = $("enemy-side");
  enemySide.innerHTML = "";
  c.enemies.forEach((e, i) => {
    const dead = e.hp <= 0;
    enemySide.appendChild(combatantEl({
      id: `enemy-${i}`, name: e.name, hp: e.hp, maxHp: e.maxHp, armor: e.armor,
      art: sprite(e.color, e.eyes, false),
      intent: dead ? null : e.actions[e.step % e.actions.length],
      dead,
      targetable: !!c.selected && !dead,
      onClick: () => onEnemyClick(e),
    }));
  });

  // Piles + energy
  $("draw-pile").querySelector(".pile-count").textContent = c.drawPile.length;
  $("discard-pile").querySelector(".pile-count").textContent = c.discard.length;
  $("energy").textContent = `${c.energy}/${MAX_ENERGY}`;
  $("btn-end-turn").disabled = c.busy || c.over;

  // Hand, fanned out slightly
  const hand = $("hand");
  hand.innerHTML = "";
  const mid = (c.hand.length - 1) / 2;
  c.hand.forEach((card, i) => {
    const el = cardEl(card);
    el.style.setProperty("--r", `${(i - mid) * 3}deg`);
    el.style.setProperty("--y", `${Math.abs(i - mid) * 4}px`);
    if (card.cost > c.energy) el.classList.add("unaffordable");
    if (card === c.selected) el.classList.add("selected");
    el.onclick = () => onCardClick(card);
    hand.appendChild(el);
  });
}

// ================================================================
// STARTUP
// ================================================================
function wireMenu() {
  $("btn-new-run").onclick = startRun;
  $("btn-collection").onclick = () => { renderCollection(); showScreen("collection"); };
  $("btn-collection-back").onclick = () => showScreen("menu");
  $("btn-settings").onclick = openSettings;
  $("btn-end-turn").onclick = endTurn;
  $("btn-abandon").onclick = () => { if (confirm("Abandon this run?")) showScreen("menu"); };
  $("btn-result-menu").onclick = () => { $("result").classList.add("hidden"); showScreen("menu"); };
}

async function start() {
  const [cards, enemies] = await Promise.all([
    fetch("data/cards.json").then((r) => r.json()),
    fetch("data/enemies.json").then((r) => r.json()),
  ]);
  DATA.cards = cards;
  DATA.enemies = enemies;

  applySettings();
  wireSettings();
  wireMenu();
  showScreen("menu");
}

start();