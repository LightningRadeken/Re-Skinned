let characters, cards, enemies;
let selected, run, enemy, drawPile, hand, discard;

const MAX_LEVEL = 10;

const xpForLevel = n => 5*n*n+15*n;

const $ = id => document.getElementById(id);

function showScreen(screen) {
  ["menu", "select", "battle", "reward"].forEach(id => $(id).hidden = id !== screen);
}

const loadJSON = async file => (await fetch(file)).json();

async function load() {
  characters = await loadJSON("data/characters.json");
  cards = await loadJSON("data/cards.json");
  enemies = await loadJSON("data/enemies.json");

  characters.forEach(character => {
    const button = document.createElement("button");
    button.textContent = character.model;
    button.onclick = () => showCharacter(character);
    $("roster").appendChild(button);
  });
}

function showCharacter(character) {
  selected = character;
  $("model").textContent = character.model;
  $("name").textContent = character.name;
  $("stats").textContent = `HP ${character.hp} | Energy ${character.energy} | Cards ${character.deck.length}`;
  $("confirm").disabled = false;
}

// A "run" is your progress across battles
function startRun() {
    run = { hp: selected.hp, maxHp: selected.hp, maxEnergy: selected.energy,
        deck: selected.deck.map(id=> ({id, discount:0})), xp: 0, level: 0, wins: 0 };
    run.pending = 0;
    startBattle();
}

function startBattle() {
  const next = Math.min(run.wins, enemies.length - 1);
  enemy = { ...enemies[next] };
  enemy.xp += run.wins *5;
  drawPile = shuffle([...run.deck]);
  discard = [];
  hand = [];
  startTurn();
  showScreen("battle");
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function startTurn() {
  run.energy = run.maxEnergy;
  run.block = 0;
  discard.push(...hand);
  hand = [];
  while (hand.length < 5 && (drawPile.length || discard.length)) {
    if (!drawPile.length) {
      drawPile = shuffle(discard);
      discard = [];
    }
    hand.push(drawPile.pop());
  }
  render();
}

const costOf = item => Math.max(0, cards[item.id].cost - item.discount);

function makeCard(item, onClick) {
  const card = cards[item.id];
  const button = document.createElement("button");
  button.className = "card";
  const effect = card.damage ? `Deal ${card.damage}` : `Block ${card.block}`;
  button.innerText = `${card.name}\nCost ${costOf(item)}\n${effect}`;
  button.onclick = onClick;
  return button;
}

function render() {
  $("info").textContent = `Level ${run.level + 1} | XP ${run.xp} | Energy ${run.energy}`;
  $("enemy").textContent = `${enemy.model} ${enemy.name}: HP ${enemy.hp}, attacks for ${enemy.attack}`;
  $("player").textContent = `${selected.model} HP ${run.hp}/${run.maxHp} | Block ${run.block}`;
  $("hand").innerHTML = "";
  hand.forEach((item, i) => {
    const button = makeCard(item, () => playCard(i));
    button.disabled = costOf(item) > run.energy;
    $("hand").appendChild(button);
  });
}

function playCard(i) {
  const item = hand[i];
  const card = cards[item.id];
  run.energy -= costOf(item);
  run.block += card.block || 0;
  enemy.hp -= card.damage || 0;
  discard.push(...hand.splice(i, 1));
  if (enemy.hp <= 0) winBattle();
  else render();
}

function endTurn() {
  run.hp -= Math.max(0, enemy.attack - run.block);
  if (run.hp <= 0) {
    alert("You were defeated!");
    showScreen("menu");
  } else startTurn();
}

function winBattle() {
  run.wins++;
  run.xp += enemy.xp;
  while (run.level < MAX_LEVEL - 1 && run.xp >= xpForLevel(run.level + 1)) {
    run.level++;
    run.pending++;
  }
  run.hp = Math.min(run.maxHp, run.hp + 10);   // small heal
  showScreen("reward");
  if (run.pending) showLevelUp();
  else showCardReward();
}

function addChoice(text, onClick) {
  const button = document.createElement("button");
  button.textContent = text;
  button.onclick = onClick;
  $("choices").appendChild(button);
}

function clearChoices(title) {
  $("result").textContent = title;
  $("choices").innerHTML = "";
  $("skip").hidden = true;
}

function finishLevelUp() {
  run.pending--;
  if (run.pending) showLevelUp();
  else showCardReward();
}

function showLevelUp() {
  clearChoices("Level up! Choose a boost:");
  addChoice("+10 max HP", () => {
    run.maxHp += 10;
    run.hp += 10;
    finishLevelUp();
  });
  addChoice("+1 energy", () => {
    run.maxEnergy++;
    finishLevelUp();
  });
  if (run.deck.some(item => costOf(item) > 0)) {
    addChoice("Reduce a card's cost", showDiscounts);
  }
}

function showDiscounts() {
  clearChoices("Which card should cost 1 less?");
  new Set(run.deck).forEach(item => {
    if (costOf(item) === 0) return;
    $("choices").appendChild(makeCard(item, () => {
      item.discount++;
      finishLevelUp();
    }));
  });
  addChoice("Back", showLevelUp);
}

function showCardReward() {
  clearChoices("Victory! Pick a card:");
  $("skip").hidden = false;
  shuffle(Object.keys(cards)).slice(0, 3).forEach(id => {
    const item = { id, discount: 0};
    $("choices").appendChild(makeCard(item, () => {
      run.deck.push(item);
      startBattle();
    }));
  });
}

$("start").onclick = () => showScreen("select");
$("confirm").onclick = startRun;
$("end").onclick = endTurn;
$("skip").onclick = startBattle;
load();