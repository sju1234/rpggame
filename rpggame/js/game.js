/* 에테르 크로니클 - MCP 밸런스: Lv20 HP ≈ 320 (Jupyter) */

let state = {
  screen: "title",
  player: null,
  zone: "village",
  gold: 100,
  inventory: ["potion_hp", "potion_hp"],
  equipment: { weapon: null, armor: null },
  quests: {},
  kills: {},
  flags: {},
  battle: null,
  mapMode: "world",
  dungeonId: null,
  playerPos: null,
  discovered: {},
  explored: {},
  overworldReturn: null,
  uiMenuOpen: false,
  uiSettingsOpen: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function showScreen(name) {
  state.screen = name;
  $$(".screen").forEach((el) => el.classList.toggle("active", el.id === `screen-${name}`));
  document.body.classList.toggle("in-game-play", name === "game");
  document.body.classList.toggle("in-battle", name === "battle");
  if (name !== "game") closeGameOverlays();
}

function closeGameOverlays() {
  state.uiMenuOpen = false;
  state.uiSettingsOpen = false;
  $("#game-menu-overlay")?.classList.remove("open");
  $("#game-settings-overlay")?.classList.remove("open");
  $("#game-menu-overlay")?.setAttribute("aria-hidden", "true");
  $("#game-settings-overlay")?.setAttribute("aria-hidden", "true");
}

function toggleGameMenu() {
  state.uiMenuOpen = !state.uiMenuOpen;
  if (state.uiMenuOpen) {
    state.uiSettingsOpen = false;
    $("#game-settings-overlay")?.classList.remove("open");
    $("#game-settings-overlay")?.setAttribute("aria-hidden", "true");
  }
  const el = $("#game-menu-overlay");
  if (!el) return;
  el.classList.toggle("open", state.uiMenuOpen);
  el.setAttribute("aria-hidden", state.uiMenuOpen ? "false" : "true");
}

function toggleGameSettings() {
  state.uiSettingsOpen = !state.uiSettingsOpen;
  if (state.uiSettingsOpen) {
    state.uiMenuOpen = false;
    $("#game-menu-overlay")?.classList.remove("open");
    $("#game-menu-overlay")?.setAttribute("aria-hidden", "true");
    World.renderLocationList();
  }
  const el = $("#game-settings-overlay");
  if (!el) return;
  el.classList.toggle("open", state.uiSettingsOpen);
  el.setAttribute("aria-hidden", state.uiSettingsOpen ? "false" : "true");
}

function isGameOverlayOpen() {
  return state.uiMenuOpen || state.uiSettingsOpen;
}

function handleGameUiKey(e) {
  if (state.screen !== "game" || state.battle) return;
  if (e.repeat) return;

  if (e.code === "KeyQ") {
    e.preventDefault();
    toggleGameMenu();
    return;
  }
  if (e.code === "KeyR") {
    e.preventDefault();
    toggleGameSettings();
    return;
  }
  if (isGameOverlayOpen()) return;
  if (document.querySelector(".modal-overlay.active") || $("#dialogue-overlay")?.classList.contains("active")) {
    return;
  }

  if (e.code === "KeyI") {
    e.preventDefault();
    renderInventory();
    $("#inventory-modal")?.classList.add("active");
  } else if (e.code === "KeyH") {
    e.preventDefault();
    restAtInn();
  } else if (e.code === "KeyT") {
    e.preventDefault();
    if (!World.isInTown()) return toast("마을에서만 대화할 수 있습니다");
    showDialogue(NPC_DIALOGUES.elder);
  } else if (e.code === "KeyB") {
    e.preventDefault();
    if (!World.isInTown()) return toast("마을에서만 상점을 이용할 수 있습니다");
    openShop();
  }
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2500);
}

function log(msg, cls = "") {
  const panel = $("#game-log");
  if (!panel) return;
  const div = document.createElement("div");
  div.className = `log-entry ${cls}`;
  div.textContent = msg;
  panel.appendChild(div);
  panel.scrollTop = panel.scrollHeight;
  while (panel.children.length > 80) panel.removeChild(panel.firstChild);
}

function spawnParticles(x, y, char) {
  const container = $(".particles") || (() => {
    const p = document.createElement("div");
    p.className = "particles";
    document.body.appendChild(p);
    return p;
  })();
  for (let i = 0; i < 5; i++) {
    const el = document.createElement("span");
    el.className = "particle";
    el.textContent = char;
    el.style.left = `${x + (Math.random() - 0.5) * 40}px`;
    el.style.top = `${y}px`;
    container.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
}

function calcMaxStats(p) {
  const c = CLASSES[p.classId];
  const lv = p.level;
  const eqAtk = (p.equipment.weapon && ITEMS[p.equipment.weapon]?.atk) || 0;
  const eqDef = (p.equipment.armor && ITEMS[p.equipment.armor]?.def) || 0;
  return {
    maxHp: c.stats.hp + lv * 12,
    maxMp: c.stats.mp + lv * 5,
    atk: c.stats.atk + lv * 2 + eqAtk,
    def: c.stats.def + Math.floor(lv * 0.8) + eqDef,
    spd: c.stats.spd + Math.floor(lv * 0.3),
  };
}

function xpToLevel(lv) {
  return Math.floor(40 * Math.pow(1.35, lv - 1));
}

function updateHud() {
  const p = state.player;
  if (!p) return;
  const s = calcMaxStats(p);
  $("#hud-name").textContent = p.name;
  $("#hud-class").textContent = CLASSES[p.classId].name;
  $("#hud-level").textContent = p.level;
  $("#hud-gold").textContent = state.gold;
  $("#hp-bar").style.width = `${(p.hp / s.maxHp) * 100}%`;
  $("#mp-bar").style.width = `${(p.mp / s.maxMp) * 100}%`;
  $("#xp-bar").style.width = `${(p.xp / xpToLevel(p.level)) * 100}%`;
  $("#hp-text").textContent = `${Math.ceil(p.hp)}/${s.maxHp}`;
  $("#mp-text").textContent = `${Math.ceil(p.mp)}/${s.maxMp}`;
  $("#xp-text").textContent = `${p.xp}/${xpToLevel(p.level)}`;
}

function createPlayer(classId) {
  const c = CLASSES[classId];
  const nickname = Auth.getNickname();
  return {
    name: nickname,
    classId,
    level: 1,
    xp: 0,
    hp: c.stats.hp,
    mp: c.stats.mp,
    equipment: { ...state.equipment },
    status: {},
  };
}

let selectedClass = null;

function resetGameState() {
  state.player = null;
  state.zone = "village";
  state.gold = 100;
  state.inventory = ["potion_hp", "potion_hp"];
  state.equipment = { weapon: null, armor: null };
  state.quests = {};
  state.kills = {};
  state.flags = {};
  state.battle = null;
  state.mapMode = "world";
  state.dungeonId = null;
  state.playerPos = null;
  state.discovered = {};
  state.explored = {};
  state.overworldReturn = null;
  initAllWorldDiscovered();
  const logPanel = $("#game-log");
  if (logPanel) logPanel.innerHTML = "";
}

function updateWelcome() {
  const el = $("#welcome-user");
  if (!el || !Auth.isLoggedIn()) return;
  el.textContent = `${Auth.getNickname()}님, 환영합니다`;
  const loadBtn = $("#btn-load");
  if (loadBtn) loadBtn.disabled = !Auth.accountHasSave();
}

function initAuth() {
  $("#form-login").onsubmit = async (e) => {
    e.preventDefault();
    const err = $("#login-error");
    err.textContent = "";
    const result = await Auth.login(
      $("#login-nickname").value,
      $("#login-password").value
    );
    if (!result.ok) {
      err.textContent = result.msg;
      return;
    }
    Auth.migrateLegacySave();
    toast(result.msg);
    $("#login-password").value = "";
    showScreen("title");
    updateWelcome();
  };

  $("#form-register").onsubmit = async (e) => {
    e.preventDefault();
    const err = $("#register-error");
    err.textContent = "";
    const result = await Auth.register(
      $("#reg-nickname").value,
      $("#reg-password").value,
      $("#reg-password-confirm").value
    );
    if (!result.ok) {
      err.textContent = result.msg;
      return;
    }
    toast(result.msg);
    $("#reg-password").value = "";
    $("#reg-password-confirm").value = "";
    showScreen("title");
    updateWelcome();
  };

  $("#go-register").onclick = () => {
    $("#login-error").textContent = "";
    showScreen("register");
  };
  $("#go-login").onclick = () => {
    $("#register-error").textContent = "";
    showScreen("login");
  };
}

function initTitle() {
  $("#btn-start").onclick = () => {
    if (Auth.accountHasSave()) {
      const ok = confirm(
        "기존 저장 데이터가 있습니다. 새 모험을 시작하면 덮어씁니다. 계속할까요?"
      );
      if (!ok) return;
      Auth.deleteSave();
      updateWelcome();
    }
    resetGameState();
    showClassSelect();
  };

  $("#btn-load").onclick = loadGame;

  $("#btn-logout").onclick = () => {
    if (state.player && !confirm("로그아웃하면 저장하지 않은 진행이 사라질 수 있습니다. 로그아웃할까요?")) {
      return;
    }
    Auth.logout();
    resetGameState();
    $("#login-nickname").value = "";
    $("#login-password").value = "";
    showScreen("login");
    toast("로그아웃되었습니다.");
  };

  $("#btn-class-confirm").onclick = () => {
    if (!selectedClass) return toast("직업을 선택하세요");
    if (!Auth.isLoggedIn()) return toast("로그인이 필요합니다");
    state.player = createPlayer(selectedClass);
    state.player.equipment = state.equipment;
    QUESTS.forEach((q) => {
      state.quests[q.id] = { progress: 0, done: false };
    });
    showDialogue(STORY_INTRO, () => {
      const v = WORLD_LOCATIONS.find((l) => l.id === "star_village");
      initAllWorldDiscovered();
      state.playerPos = {
        x: v.x + Math.floor(v.w / 2),
        y: v.y + Math.floor(v.h / 2),
      };
      showScreen("game");
      initGame();
      log("에테르 대륙에 도착했습니다. 넓은 맵을 걸어 마을과 던전으로 가세요.", "highlight");
      saveGame();
    });
  };

  const grid = $("#class-grid");
  grid.innerHTML = "";
  Object.values(CLASSES).forEach((c) => {
    const card = document.createElement("div");
    card.className = "class-card";
    card.innerHTML = `<div class="icon">${c.icon}</div><h3>${c.name}</h3><p>${c.desc}</p>`;
    card.onclick = () => {
      $$(".class-card").forEach((x) => x.classList.remove("selected"));
      card.classList.add("selected");
      selectedClass = c.id;
    };
    grid.appendChild(card);
  });
}

function showClassSelect() {
  const nick = Auth.getNickname();
  const display = $("#class-nickname-display");
  if (display) {
    display.innerHTML = `모험가 <strong class="gold-text">${nick}</strong> <span class="nickname-badge">닉네임 변경 불가</span>`;
  }
  selectedClass = null;
  $$(".class-card").forEach((x) => x.classList.remove("selected"));
  showScreen("class");
}

function showDialogue(lines, onDone) {
  const overlay = $("#dialogue-overlay");
  let idx = 0;
  overlay.classList.add("active");
  const advance = () => {
    if (idx >= lines.length) {
      overlay.classList.remove("active");
      overlay.onclick = null;
      onDone?.();
      return;
    }
    const line = lines[idx++];
    $("#dialogue-speaker").textContent = line.speaker;
    $("#dialogue-text").textContent = line.text;
  };
  overlay.onclick = advance;
  advance();
}

function getZoneEnemies() {
  return Object.entries(ENEMIES)
    .filter(([, e]) => e.zones.includes(state.zone) && (!e.boss || state.zone === "sky"))
    .map(([id]) => id);
}

function startEncounter(forceBoss = false) {
  if (state.battle) return;
  const pool = getZoneEnemies();
  if (!pool.length) return;
  let enemyId = pool[Math.floor(Math.random() * pool.length)];
  if (forceBoss) enemyId = "voidlord";

  const template = ENEMIES[enemyId];
  const scale = 1 + (state.player.level - 1) * 0.08;
  const enemy = {
    id: enemyId,
    name: template.name,
    icon: template.icon,
    maxHp: Math.floor(template.hp * scale),
    hp: Math.floor(template.hp * scale),
    atk: Math.floor(template.atk * scale),
    def: template.def,
    xp: template.xp,
    gold: template.gold,
    boss: template.boss,
    status: {},
  };

  state.battle = { enemy, turn: "player", log: [] };
  showScreen("battle");
  renderBattle();
  log(`⚔ ${enemy.name} 출현!`, "damage");
}

function renderBattle() {
  const p = state.player;
  const b = state.battle;
  if (!p || !b) return;
  const c = CLASSES[p.classId];
  const s = calcMaxStats(p);
  p.equipment = state.equipment;

  $("#battle-player-sprite").textContent = c.icon;
  $("#battle-enemy-sprite").textContent = b.enemy.icon;
  $("#battle-player-name").textContent = p.name;
  $("#battle-enemy-name").textContent = b.enemy.name;
  $("#battle-player-hp").style.width = `${(p.hp / s.maxHp) * 100}%`;
  $("#battle-enemy-hp").style.width = `${(b.enemy.hp / b.enemy.maxHp) * 100}%`;

  const actions = $("#battle-actions");
  actions.innerHTML = "";
  c.skills.forEach((sk) => {
    const btn = document.createElement("button");
    btn.className = "btn skill-btn";
    btn.disabled = b.turn !== "player" || p.mp < sk.mp;
    btn.innerHTML = `${sk.name}<small>${sk.mp ? sk.mp + " MP" : "—"} · ${sk.desc}</small>`;
    btn.onclick = () => playerSkill(sk);
    actions.appendChild(btn);
  });

  const itemBtn = document.createElement("button");
  itemBtn.className = "btn";
  itemBtn.textContent = "물약";
  itemBtn.disabled = b.turn !== "player";
  itemBtn.onclick = battleUsePotion;
  actions.appendChild(itemBtn);

  const fleeBtn = document.createElement("button");
  fleeBtn.className = "btn";
  fleeBtn.textContent = "도주";
  fleeBtn.disabled = b.turn !== "player" || b.enemy.boss;
  fleeBtn.onclick = () => {
    if (Math.random() < 0.5) {
      endBattle(false);
      log("전투에서 도주했습니다.");
    } else {
      log("도주 실패!");
      b.turn = "enemy";
      setTimeout(enemyTurn, 600);
    }
  };
  actions.appendChild(fleeBtn);
  updateHud();
}

function calcDamage(attacker, defender, skill) {
  const isPlayer = attacker === state.player;
  const stats = isPlayer ? calcMaxStats(attacker) : { atk: attacker.atk, def: attacker.def || 0 };
  const def = isPlayer ? defender.def : calcMaxStats(state.player).def;
  let base = stats.atk * (skill?.power ?? 1);
  if (skill?.type === "magic") base = stats.atk * 1.3 * skill.power;
  let dmg = Math.max(1, Math.floor(base - def * 0.45));
  let crit = Math.random() < 0.12 + (skill?.critBonus || 0);
  if (crit) dmg = Math.floor(dmg * 1.75);
  if (skill?.id === "shield_bash" && Math.random() < 0.35) defender.status.stun = 1;
  if (skill?.type === "poison") defender.status.poison = 3;
  return { dmg, crit };
}

function applyDamage(target, amount, isEnemy) {
  const el = isEnemy ? $("#battle-enemy-sprite").parentElement : $("#battle-player-sprite").parentElement;
  const atkEl = isEnemy ? $("#battle-player-sprite").parentElement : $("#battle-enemy-sprite").parentElement;
  atkEl.classList.add("attacking");
  el.classList.add("hit");
  setTimeout(() => {
    atkEl.classList.remove("attacking");
    el.classList.remove("hit");
  }, 400);

  if (isEnemy) {
    state.battle.enemy.hp = Math.max(0, state.battle.enemy.hp - amount);
    spawnParticles(200, 180, "💥");
  } else {
    state.player.hp = Math.max(0, state.player.hp - amount);
    spawnParticles(600, 180, "💔");
  }
  renderBattle();
}

function playerSkill(skill) {
  const b = state.battle;
  const p = state.player;
  if (!b || b.turn !== "player") return;
  if (p.mp < skill.mp) return;
  p.mp -= skill.mp;

  const { dmg, crit } = calcDamage(p, b.enemy, skill);
  applyDamage(b.enemy, dmg, true);
  log(`${skill.name}! ${dmg} 대미지${crit ? " (치명타!)" : ""}`, crit ? "highlight" : "damage");

  if (b.enemy.hp <= 0) {
    setTimeout(() => winBattle(), 500);
    return;
  }
  b.turn = "enemy";
  renderBattle();
  setTimeout(enemyTurn, 700);
}

function battleUsePotion() {
  const idx = state.inventory.indexOf("potion_hp");
  if (idx === -1) return toast("체력 물약이 없습니다");
  state.inventory.splice(idx, 1);
  const s = calcMaxStats(state.player);
  state.player.hp = Math.min(s.maxHp, state.player.hp + 50);
  log("체력 물약 사용", "heal");
  state.battle.turn = "enemy";
  renderBattle();
  setTimeout(enemyTurn, 600);
}

function enemyTurn() {
  const b = state.battle;
  const p = state.player;
  if (!b || b.turn !== "enemy" || p.hp <= 0) return;

  if (b.enemy.status.stun > 0) {
    b.enemy.status.stun--;
    log(`${b.enemy.name} 기절 중!`);
    b.turn = "player";
    renderBattle();
    return;
  }

  if (b.enemy.status.poison > 0) {
    const pd = 8;
    b.enemy.hp -= pd;
    b.enemy.status.poison--;
    log(`독 대미지 ${pd}`, "magic");
    if (b.enemy.hp <= 0) {
      winBattle();
      return;
    }
  }

  const skill = { power: 1, type: "physical" };
  const { dmg, crit } = calcDamage(b.enemy, p, skill);
  applyDamage(p, dmg, false);
  log(`${b.enemy.name} 공격! ${dmg} 대미지`, "damage");

  if (p.hp <= 0) {
    setTimeout(() => gameOver(), 600);
    return;
  }
  b.turn = "player";
  renderBattle();
}

function winBattle() {
  const e = state.battle.enemy;
  state.gold += e.gold;
  gainXp(e.xp);
  state.kills[e.id] = (state.kills[e.id] || 0) + 1;
  checkQuests(e.id);
  log(`승리! +${e.xp} XP, +${e.gold} G`, "highlight");
  toast(`승리! +${e.gold} 골드`);

  if (e.id === "voidlord") {
    state.flags.game_clear = true;
    showDialogue([
      { speaker: "내레이션", text: "공허의 군주가 쓰러졌다. 성운이 다시 빛나기 시작한다..." },
      { speaker: "내레이션", text: "에테르 크로니클 — 당신의 전설이 완성되었다." },
    ], () => {});
    completeQuest("q3");
  }

  endBattle(true);
}

function gainXp(amount) {
  const p = state.player;
  p.xp += amount;
  while (p.xp >= xpToLevel(p.level)) {
    p.xp -= xpToLevel(p.level);
    p.level++;
    const s = calcMaxStats(p);
    p.hp = s.maxHp;
    p.mp = s.maxMp;
    log(`레벨 업! Lv.${p.level}`, "highlight");
    toast(`레벨 업! Lv.${p.level}`);
    spawnParticles(window.innerWidth / 2, window.innerHeight / 2, "⬆️");
  }
  updateHud();
}

function endBattle(won) {
  state.battle = null;
  showScreen("game");
  updateHud();
  if (won) saveGame();
}

function gameOver() {
  state.battle = null;
  const p = state.player;
  p.hp = Math.floor(calcMaxStats(p).maxHp * 0.3);
  state.gold = Math.max(0, state.gold - 30);
  showScreen("game");
  World.teleportToVillage();
  log("전투 패배... 별빛 마을로 돌아갔습니다.", "damage");
  toast("패배 — 별빛 마을에서 회복");
  updateHud();
  saveGame();
}

function restAtInn() {
  if (!World.isInTown()) return toast("마을에서만 휴식할 수 있습니다");
  if (state.gold < 15) return toast("골드 15 필요");
  state.gold -= 15;
  const s = calcMaxStats(state.player);
  state.player.hp = s.maxHp;
  state.player.mp = s.maxMp;
  log("여관에서 휴식했습니다.", "heal");
  updateHud();
  toast("HP/MP 전부 회복");
}

function checkQuests(enemyId) {
  QUESTS.forEach((q) => {
    const st = state.quests[q.id];
    if (!st || st.done) return;
    if (q.target.enemy === enemyId) {
      st.progress = (state.kills[enemyId] || 0);
      if (st.progress >= q.target.count) completeQuest(q.id);
    }
  });
}

function completeQuest(id) {
  const q = QUESTS.find((x) => x.id === id);
  const st = state.quests[id];
  if (!q || !st || st.done) return;
  st.done = true;
  state.gold += q.reward.gold || 0;
  if (q.reward.xp) gainXp(q.reward.xp);
  if (q.reward.item) state.inventory.push(q.reward.item);
  log(`퀘스트 완료: ${q.title}`, "highlight");
  toast(`퀘스트 완료: ${q.title}`);
  renderQuestModal();
}

function openShop() {
  const body = $("#shop-body");
  body.innerHTML = "";
  SHOP_ITEMS.forEach((id) => {
    const item = ITEMS[id];
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `<span>${item.icon} ${item.name} — ${item.price}G</span>`;
    const buy = document.createElement("button");
    buy.className = "btn";
    buy.textContent = "구매";
    buy.onclick = () => {
      if (state.gold < item.price) return toast("골드 부족");
      state.gold -= item.price;
      state.inventory.push(id);
      log(`${item.name} 구매`);
      updateHud();
      toast("구매 완료");
    };
    row.appendChild(buy);
    body.appendChild(row);
  });
  $("#shop-modal").classList.add("active");
}

function renderInventory() {
  const body = $("#inventory-body");
  body.innerHTML = "";
  if (!state.inventory.length) {
    body.innerHTML = "<p>인벤토리가 비었습니다.</p>";
    return;
  }
  const counts = {};
  state.inventory.forEach((id) => {
    counts[id] = (counts[id] || 0) + 1;
  });
  Object.entries(counts).forEach(([id, count]) => {
    const item = ITEMS[id];
    const row = document.createElement("div");
    row.className = "item-row";
    const equipped =
      (item.slot === "weapon" && state.equipment.weapon === id) ||
      (item.slot === "armor" && state.equipment.armor === id);
    if (equipped) row.classList.add("equipped");
    row.innerHTML = `<span>${item.icon} ${item.name} x${count}</span>`;
    const btn = document.createElement("button");
    btn.className = "btn";
    if (item.type === "consumable") {
      btn.textContent = "사용";
      btn.onclick = () => useItem(id);
    } else if (item.slot) {
      btn.textContent = equipped ? "해제" : "장착";
      btn.onclick = () => equipItem(id, item.slot);
    }
    row.appendChild(btn);
    body.appendChild(row);
  });
}

function useItem(id) {
  const item = ITEMS[id];
  const idx = state.inventory.indexOf(id);
  if (idx === -1) return;
  if (state.screen === "battle") return battleUsePotion();
  state.inventory.splice(idx, 1);
  const s = calcMaxStats(state.player);
  if (item.effect.hp) state.player.hp = Math.min(s.maxHp, state.player.hp + item.effect.hp);
  if (item.effect.mp) state.player.mp = Math.min(s.maxMp, state.player.mp + item.effect.mp);
  log(`${item.name} 사용`, "heal");
  updateHud();
  renderInventory();
}

function equipItem(id, slot) {
  if (state.equipment[slot] === id) {
    state.equipment[slot] = null;
  } else {
    const idx = state.inventory.indexOf(id);
    if (idx === -1) return;
    if (state.equipment[slot]) state.inventory.push(state.equipment[slot]);
    state.equipment[slot] = id;
    state.inventory.splice(idx, 1);
  }
  state.player.equipment = state.equipment;
  renderInventory();
  updateHud();
  toast("장비 변경");
}

function renderQuestModal() {
  const body = $("#quest-body");
  body.innerHTML = "";
  QUESTS.forEach((q) => {
    const st = state.quests[q.id];
    const div = document.createElement("div");
    div.className = `quest-item ${st?.done ? "done" : ""}`;
    let prog = st?.done ? "완료" : "";
    if (q.target.enemy && st) prog = `${state.kills[q.target.enemy] || 0}/${q.target.count}`;
    div.innerHTML = `<strong>${q.title}</strong><br>${q.desc}<br>보상: ${q.reward.gold}G, ${q.reward.xp || 0}XP ${prog ? `· ${prog}` : ""}`;
    body.appendChild(div);
  });
}

function getSavePayload() {
  return {
    player: state.player,
    zone: state.zone,
    gold: state.gold,
    inventory: state.inventory,
    equipment: state.equipment,
    quests: state.quests,
    kills: state.kills,
    flags: state.flags,
    mapMode: state.mapMode,
    dungeonId: state.dungeonId,
    playerPos: state.playerPos,
    discovered: state.discovered,
    explored: state.explored,
    overworldReturn: state.overworldReturn,
    accountNickname: Auth.getNickname(),
  };
}

function applySavePayload(data) {
  if (data.accountNickname && data.accountNickname !== Auth.getNickname()) {
    toast("다른 계정의 저장 데이터입니다.");
    return false;
  }
  if (data.player?.name && data.player.name !== Auth.getNickname()) {
    data.player.name = Auth.getNickname();
  }
  Object.assign(state, {
    player: data.player,
    zone: data.zone ?? "village",
    gold: data.gold ?? 100,
    inventory: data.inventory ?? [],
    equipment: data.equipment ?? { weapon: null, armor: null },
    quests: data.quests ?? {},
    kills: data.kills ?? {},
    flags: data.flags ?? {},
    mapMode: data.mapMode ?? "world",
    dungeonId: data.dungeonId ?? null,
    playerPos: data.playerPos ?? null,
    discovered: data.discovered ?? {},
    explored: data.explored ?? {},
    overworldReturn: data.overworldReturn ?? null,
  });
  state.battle = null;
  initAllWorldDiscovered();
  return true;
}

function saveGame() {
  if (!Auth.isLoggedIn()) return toast("로그인이 필요합니다");
  if (!state.player) return toast("저장할 게임이 없습니다");
  try {
    Auth.saveGameData(getSavePayload());
    toast("저장 완료");
    updateWelcome();
  } catch {
    toast("저장 실패");
  }
}

function loadGame() {
  if (!Auth.isLoggedIn()) return toast("로그인이 필요합니다");
  const data = Auth.loadGameData();
  if (!data) return toast("저장 데이터 없음");
  if (!applySavePayload(data)) return;
  showScreen("game");
  initGame();
  log(`${Auth.getNickname()}님, 모험을 이어갑니다.`, "highlight");
  toast("불러오기 완료");
}

function initGame() {
  state.player.equipment = state.equipment;
  updateHud();

  World.setHandlers({
    onInteract: (type, loc) => {
      if (type === "town") {
        state.zone = loc.zone;
        log(`${loc.name} — E키로 상점·대화·휴식`, "highlight");
      }
    },
    onEncounter: (zone, forceBoss) => {
      state.zone = zone;
      startEncounter(forceBoss);
    },
    onDiscover: (loc) => {
      const msg = loc._msg || `${loc.name}`;
      log(msg, "highlight");
      toast(msg);
    },
    onLocationHint: (text) => {
      const hint = $("#menu-location-hint");
      if (hint) hint.textContent = text;
    },
  });

  World.start();

  $("#btn-interact").onclick = () => World.interact();
  $("#btn-npc-elder").onclick = () => {
    if (!World.isInTown()) return toast("마을에서만 대화할 수 있습니다");
    showDialogue(NPC_DIALOGUES.elder);
  };
  $("#btn-npc-shop").onclick = () => {
    if (!World.isInTown()) return toast("마을에서만 상점을 이용할 수 있습니다");
    openShop();
  };
  $("#btn-inn").onclick = restAtInn;
  $("#btn-inventory").onclick = () => {
    renderInventory();
    $("#inventory-modal").classList.add("active");
  };
  $("#btn-quests").onclick = () => {
    renderQuestModal();
    $("#quest-modal").classList.add("active");
  };
  $("#btn-save").onclick = saveGame;
  $("#btn-save-settings")?.addEventListener("click", saveGame);
  $("#btn-logout-game")?.addEventListener("click", () => {
    if (!confirm("로그아웃할까요?")) return;
    saveGame();
    World.stop();
    Auth.logout();
    closeGameOverlays();
    showScreen("login");
    toast("로그아웃했습니다");
  });

  $$("[data-close]").forEach((btn) => {
    btn.onclick = () => btn.closest(".modal-overlay").classList.remove("active");
  });

  World.renderLocationList();
}

function initGameUiKeys() {
  if (window._gameUiKeysBound) return;
  window._gameUiKeysBound = true;
  document.addEventListener("keydown", handleGameUiKey);
  $("#game-menu-overlay")?.addEventListener("click", (e) => {
    if (e.target.id === "game-menu-overlay") toggleGameMenu();
  });
  $("#game-settings-overlay")?.addEventListener("click", (e) => {
    if (e.target.id === "game-settings-overlay") toggleGameSettings();
  });
}

function initAllWorldDiscovered() {
  WORLD_LOCATIONS.forEach((loc) => {
    state.discovered[loc.id] = true;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initGameUiKeys();
  initAuth();
  initTitle();
  Auth.loadSession();
  if (Auth.isLoggedIn()) {
    Auth.migrateLegacySave();
    showScreen("title");
    updateWelcome();
  } else {
    showScreen("login");
  }
});
