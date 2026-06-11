/**
 * 3D 월드 탐험 (Three.js)
 */
const World = (() => {
  const MOVE_SPEED = 4.8;
  const CHUNK_RADIUS = 42;
  const DUNGEON_BUILD_RADIUS = 64;
  const CAM_DIST_MIN = 6;
  const CAM_DIST_MAX = 28;
  const CAM_PITCH_MIN = 0.2;
  const CAM_PITCH_MAX = 1.15;

  let viewportEl;
  let renderer, scene, camera, playerGroup, playerSprite, terrainGroup, propGroup, markerGroup;
  let terrainTiles = new Map();
  let propMeshes = new Map();
  let chunkCenter = { x: -9999, y: -9999 };
  let builtMapKey = "";
  let animId = null;
  let keys = {};
  let time = 0;
  let lastFrameTime = 0;
  let renderPos = { x: null, y: null };
  let playerRotY = 0;
  let playerRotTarget = 0;
  let lastTileX = null;
  let lastTileY = null;
  let camTarget;
  let camYaw = Math.PI * 0.2;
  let camPitch = 0.52;
  let camDistance = 14;
  let camDistTarget = 14;
  let camDrag = false;
  let camLastX = 0;
  let camLastY = 0;
  let camCanvas = null;
  let onCamPointerDown;
  let onCamPointerMove;
  let onCamPointerUp;
  let onCamWheel;
  let onInteract, onEncounter, onDiscover, onLocationHint;

  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function getTile(mapRows, x, y) {
    if (y < 0 || y >= mapRows.length || x < 0 || x >= mapRows[0].length) return TILE.MOUNTAIN;
    return mapRows[y][x];
  }

  function isWalkable(tile) {
    if (tile === "E" || tile === "B") return true;
    return TILE_INFO[tile]?.walk ?? false;
  }

  function getCurrentMap() {
    if (state.mapMode === "dungeon" && state.dungeonId) {
      return DUNGEON_MAPS[state.dungeonId];
    }
    return { rows: WORLD_MAP_ROWS, isWorld: true };
  }

  function getPlayerPos() {
    return state.playerPos;
  }

  function setPlayerPos(x, y) {
    state.playerPos = { x, y };
  }

  function getRenderTilePos() {
    const pos = getPlayerPos();
    return {
      x: renderPos.x ?? pos.x,
      y: renderPos.y ?? pos.y,
    };
  }

  function syncRenderToGrid() {
    const pos = getPlayerPos();
    if (!pos) return;
    renderPos.x = pos.x;
    renderPos.y = pos.y;
    lastTileX = pos.x;
    lastTileY = pos.y;
  }

  function getCameraForwardXZ() {
    return { x: Math.sin(camYaw), z: Math.cos(camYaw) };
  }

  function getCameraRightXZ() {
    return { x: Math.cos(camYaw), z: -Math.sin(camYaw) };
  }

  function getWishDirection() {
    const fwd = getCameraForwardXZ();
    const right = getCameraRightXZ();
    let wx = 0;
    let wz = 0;
    if (keys.KeyW || keys.ArrowUp) {
      wx += fwd.x;
      wz += fwd.z;
    }
    if (keys.KeyS || keys.ArrowDown) {
      wx -= fwd.x;
      wz -= fwd.z;
    }
    if (keys.KeyA || keys.ArrowLeft) {
      wx -= right.x;
      wz -= right.z;
    }
    if (keys.KeyD || keys.ArrowRight) {
      wx += right.x;
      wz += right.z;
    }
    const len = Math.hypot(wx, wz);
    if (len < 0.001) return null;
    return { x: wx / len, z: wz / len };
  }

  function isWalkableAt(mapRows, gx, gy) {
    return isWalkable(getTile(mapRows, gx, gy));
  }

  function tryMoveAxis(mapRows, axis, delta) {
    const next = { x: renderPos.x, y: renderPos.y };
    if (axis === "x") next.x += delta;
    else next.y += delta;
    const gx = Math.floor(next.x);
    const gy = Math.floor(next.y);
    if (!isWalkableAt(mapRows, gx, gy)) return false;
    renderPos.x = next.x;
    renderPos.y = next.y;
    return true;
  }

  function onEnteredTile(tile, map) {
    const gx = Math.floor(renderPos.x);
    const gy = Math.floor(renderPos.y);
    if (gx === lastTileX && gy === lastTileY) return;
    lastTileX = gx;
    lastTileY = gy;
    setPlayerPos(gx, gy);
    applyStepEvents(tile, map);
  }

  function applyStepEvents(tile, map) {
    if (map.isWorld) tryWorldEncounter(tile);
    else {
      tryDungeonEncounter();
      checkDungeonBossTile();
    }
    updateLocationHint();
  }

  function updatePlayerMovement(dt) {
    if (state.screen !== "game" || state.battle) return;
    const pos = getPlayerPos();
    if (!pos) return;
    if (renderPos.x === null) syncRenderToGrid();

    if (isInputBlocked()) return;

    const wish = getWishDirection();
    const map = getCurrentMap();
    const sec = dt / 1000;
    const step = MOVE_SPEED * sec;

    if (wish) {
      playerRotTarget = Math.atan2(wish.x, wish.z);
      const prevX = renderPos.x;
      const prevY = renderPos.y;
      const dx = wish.x * step;
      const dz = wish.z * step;
      if (!tryMoveAxis(map.rows, "x", dx)) renderPos.x = prevX;
      if (!tryMoveAxis(map.rows, "y", dz)) renderPos.y = prevY;
      const tile = getTile(map.rows, Math.floor(renderPos.x), Math.floor(renderPos.y));
      onEnteredTile(tile, map);
    } else {
      const pull = Math.min(1, dt * 0.008);
      renderPos.x += (pos.x - renderPos.x) * pull;
      renderPos.y += (pos.y - renderPos.y) * pull;
    }

    playerRotY = lerpAngle(playerRotY, playerRotTarget, Math.min(1, dt * 0.014));
  }

  function isInsideLocation(pos, loc) {
    return pos.x >= loc.x && pos.x < loc.x + loc.w && pos.y >= loc.y && pos.y < loc.y + loc.h;
  }

  function getLocationAt(pos) {
    if (state.mapMode !== "world") return null;
    return WORLD_LOCATIONS.find((loc) => isInsideLocation(pos, loc)) || null;
  }

  function getNearDungeonEntrance() {
    const pos = getPlayerPos();
    return WORLD_LOCATIONS.find((loc) => {
      if (loc.type !== "dungeon") return false;
      const cx = loc.x + loc.w / 2;
      const cy = loc.y + loc.h / 2;
      return Math.hypot(pos.x - cx, pos.y - cy) <= 3;
    });
  }

  function updateLocationHint() {
    if (!onLocationHint) return;
    if (state.mapMode === "dungeon") {
      const d = DUNGEON_MAPS[state.dungeonId];
      const pos = getPlayerPos();
      if (getTile(d.rows, pos.x, pos.y) === "E") {
        onLocationHint("E — 월드로 나가기");
        return;
      }
      if (d.bossTile && pos.x === d.bossTile.x && pos.y === d.bossTile.y) {
        onLocationHint("E — 공허의 군주 도전");
        return;
      }
      onLocationHint(`${d.name} 탐색 중`);
      return;
    }
    const loc = getLocationAt(getPlayerPos());
    if (loc) {
      onLocationHint(
        loc.type === "town"
          ? `E — ${loc.name} (상점·대화·휴식)`
          : `E — ${loc.name} 던전 (Lv.${loc.minLevel || 1}+)`
      );
      return;
    }
    const near = getNearDungeonEntrance();
    if (near) {
      onLocationHint(`E — ${near.name}`);
      return;
    }
    onLocationHint("WASD 이동 · 드래그 시점 · 휠 줌 · E 상호작용 · Q/R 메뉴");
  }

  function tryWorldEncounter(tile) {
    const info = TILE_INFO[tile];
    if (!info?.encounter || getLocationAt(getPlayerPos())) return;
    if (Math.random() < info.encounter) onEncounter?.(state.zone || "forest", false);
  }

  function tryDungeonEncounter() {
    const d = DUNGEON_MAPS[state.dungeonId];
    if (!d) return;
    const pos = getPlayerPos();
    if (getTile(d.rows, pos.x, pos.y) === "E") return;
    if (d.bossTile && pos.x === d.bossTile.x && pos.y === d.bossTile.y) return;
    if (Math.random() < d.encounter) onEncounter?.(d.zone, false);
  }

  function checkDungeonBossTile() {
    const d = DUNGEON_MAPS[state.dungeonId];
    if (!d?.bossTile) return;
    const pos = getPlayerPos();
    if (pos.x === d.bossTile.x && pos.y === d.bossTile.y) {
      onLocationHint("E — 공허의 군주 도전");
    }
  }

  function interact() {
    if (state.mapMode === "dungeon") {
      const d = DUNGEON_MAPS[state.dungeonId];
      const pos = getPlayerPos();
      if (getTile(d.rows, pos.x, pos.y) === "E") {
        exitDungeon();
        return;
      }
      if (d.bossTile && pos.x === d.bossTile.x && pos.y === d.bossTile.y) {
        onEncounter?.("sky", true);
      }
      return;
    }
    const loc = getLocationAt(getPlayerPos()) || getNearDungeonEntrance();
    if (!loc) return;
    if (loc.type === "town") {
      state.zone = loc.zone;
      onInteract?.("town", loc);
      return;
    }
    const lv = state.player?.level ?? 1;
    if (loc.minLevel && lv < loc.minLevel) {
      onDiscover?.({ name: loc.name, _msg: `Lv.${loc.minLevel} 이상 필요` });
      return;
    }
    state.overworldReturn = { ...getPlayerPos() };
    enterDungeon(loc.id);
  }

  function enterDungeon(dungeonId) {
    const d = DUNGEON_MAPS[dungeonId];
    if (!d) return;
    state.mapMode = "dungeon";
    state.dungeonId = dungeonId;
    state.zone = d.zone;
    setPlayerPos(d.entrance.x, d.entrance.y);
    syncRenderToGrid();
    onDiscover?.({ name: d.name, _msg: `${d.name} 입장` });
    updateLocationHint();
    if (typeof checkLocationQuest === "function") checkLocationQuest(dungeonId);
    rebuildWorldMeshes(true);
  }

  function exitDungeon() {
    const prev = state.overworldReturn;
    state.mapMode = "world";
    state.dungeonId = null;
    if (prev) setPlayerPos(prev.x, prev.y);
    syncRenderToGrid();
    state.zone = getLocationAt(getPlayerPos())?.zone || "village";
    onDiscover?.({ name: "월드", _msg: "대륙으로 돌아왔습니다" });
    updateLocationHint();
    rebuildWorldMeshes(true);
  }

  function shade(hex, amt) {
    if (!hex || hex[0] !== "#" || hex.length < 7) return hex || "#888888";
    const n = parseInt(hex.slice(1, 7), 16);
    if (Number.isNaN(n)) return hex;
    const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (n & 255) + amt));
    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  }

  function getTerrainBio(tile) {
    if (tile === TILE.WATER || tile === "~") return "water";
    if (tile === TILE.LAVA) return "lava";
    if (tile === TILE.MOUNTAIN || tile === "#") return "rock";
    if (tile === TILE.SAND) return "sand";
    if (tile === TILE.SNOW) return "snow";
    if (tile === TILE.FOREST || tile === "f") return "forest";
    if (tile === TILE.FLOWER) return "meadow";
    if (tile === TILE.WALL || tile === "O") return "stone";
    if (tile === TILE.PLAZA || tile === "P") return "marble";
    if (tile === TILE.ROAD || tile === "R") return "cobble";
    if (tile === TILE.PATH || tile === "=" || tile === "E") return "dirt";
    if (tile === TILE.BRIDGE) return "wood";
    if (tile === TILE.DOCK || tile === "K") return "dock";
    if (tile === TILE.TOWN || tile === "T") return "packed";
    if (tile === TILE.HOUSE || tile === "H") return "cobble";
    if (tile === TILE.GARDEN || tile === "G") return "garden";
    if (tile === TILE.CASTLE || tile === "C") return "marble";
    if (tile === TILE.DUNGEON || tile === "D" || tile === "B") return "void";
    if (tile === TILE.LAMP || tile === "L") return "cobble";
    return "grass";
  }

  const MAP_STYLE = {
    grass: { fill: "#72b86a", light: "#8ece7e", dark: "#5a9a52" },
    meadow: { fill: "#7ec492", light: "#9ad8a8", dark: "#62a878" },
    forest: { fill: "#3a6b48", light: "#4a8058", dark: "#2a5038" },
    water: { deep: "#1a4d78", fill: "#2a6a9a", light: "#3a88b8" },
    rock: { fill: "#8a9098", light: "#a8b0b8", dark: "#5a6268" },
    dirt: { fill: "#a89068", light: "#c0a880", dark: "#887050" },
    cobble: { fill: "#9a9488", light: "#b0a8a0", dark: "#787068" },
    packed: { fill: "#8a8898", light: "#a0a0b0", dark: "#686878" },
    marble: { fill: "#b8b0c0", light: "#d0c8d8", dark: "#908898" },
    garden: { fill: "#58a868", light: "#70c080", dark: "#408850" },
    stone: { fill: "#7a8288", light: "#98a0a8", dark: "#5a6268" },
    wood: { fill: "#8a6840", light: "#a88058", dark: "#684828" },
    dock: { fill: "#4a7088", light: "#6888a0", dark: "#385868" },
    sand: { fill: "#d8c090", light: "#f0d8a8", dark: "#b0a070" },
    snow: { fill: "#e8f0f8", light: "#ffffff", dark: "#c0d0e0" },
    lava: { fill: "#d06028", light: "#f08840", dark: "#a04018" },
    void: { fill: "#4a3868", light: "#6a5890", dark: "#2a1848" },
  };

  function getElevation(x, y) {
    const row = WORLD_META?.elevation?.[y];
    return row ? row[x] : 0.5;
  }

  function getMapStyle(bio) {
    return MAP_STYLE[bio] || MAP_STYLE.grass;
  }

  function getTileProp(tile, x, y) {
    if ((tile === TILE.FOREST || tile === "f") && rand01(x, y) > 0.55) return "tree";
    if (tile === TILE.FLOWER) return "flower";
    if (tile === TILE.PLAZA || tile === "P") return "plaza";
    if (tile === TILE.HOUSE || tile === "H") return "house";
    if (tile === TILE.GARDEN || tile === "G") return "garden";
    if (tile === TILE.WALL || tile === "O") return "wall";
    if (tile === TILE.CASTLE || tile === "C") return "castle";
    if (tile === TILE.DOCK || tile === "K") return "dock";
    if (tile === TILE.LAMP || tile === "L") return "lamp";
    if (tile === TILE.DUNGEON || tile === "D") return "dungeon";
    if (tile === "B") return "boss";
    if (tile === "E") return "exit";
    return null;
  }

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }

  function rgbToHex(r, g, b) {
    const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${c(r)}${c(g)}${c(b)}`;
  }

  function baseBioColor(bio, gx, gy) {
    const st = getMapStyle(bio);
    const e = getElevation(gx, gy);
    const grain = (hash2(gx, gy) % 5) - 2;
    if (bio === "water") {
      const deep = e < 0.34;
      return shade(deep ? st.deep : st.fill, grain);
    }
    if (bio === "rock" || bio === "stone") {
      return shade(e > 0.72 ? st.light : st.fill, grain + Math.floor((e - 0.5) * 6));
    }
    if (bio === "snow") return shade(st.fill, grain);
    if (bio === "lava") return shade(st.fill, (hash2(gx + 3, gy) % 4) - 1);
    return shade(st.fill, grain + Math.floor((e - 0.48) * 5));
  }

  function blendedTileColor(mapRows, gx, gy, bio) {
    const self = hexToRgb(baseBioColor(bio, gx, gy));
    let r = self.r * 0.58;
    let g = self.g * 0.58;
    let b = self.b * 0.58;
    let w = 0.58;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nb = getTerrainBio(getTile(mapRows, gx + dx, gy + dy));
      const c = hexToRgb(baseBioColor(nb, gx + dx, gy + dy));
      const mix = nb === bio ? 0.09 : 0.105;
      r += c.r * mix;
      g += c.g * mix;
      b += c.b * mix;
      w += mix;
    }
    return rgbToHex(r / w, g / w, b / w);
  }

  function tileKey(x, y) {
    return `${x},${y}`;
  }

  function tileHeight(bio, tile, x, y) {
    const e = getElevation(x, y);
    if (bio === "water") return 0.14;
    if (bio === "rock" || tile === TILE.MOUNTAIN) return 1.4 + e * 0.6;
    if (bio === "lava") return 0.45;
    if (bio === "sand") return 0.26;
    if (bio === "stone") return 0.9;
    return 0.34 + Math.max(0, (e - 0.4) * 0.35);
  }

  function disposeObject3D(obj) {
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    });
  }

  function clearTerrainAndProps() {
    terrainTiles.forEach((mesh) => {
      terrainGroup.remove(mesh);
      disposeObject3D(mesh);
    });
    terrainTiles.clear();
    propMeshes.forEach((g) => {
      propGroup.remove(g);
      disposeObject3D(g);
    });
    propMeshes.clear();
    if (markerGroup) {
      while (markerGroup.children.length) {
        const c = markerGroup.children[0];
        markerGroup.remove(c);
        disposeObject3D(c);
      }
    }
    chunkCenter = { x: -9999, y: -9999 };
  }

  function createEmojiSprite(emoji, scale) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const cx = c.getContext("2d");
    cx.font = "48px serif";
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    cx.fillText(emoji, 32, 36);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(scale, scale, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  function createTileMesh(x, y, mapRows) {
    const tile = mapRows[y][x];
    const bio = getTerrainBio(tile);
    const color = blendedTileColor(mapRows, x, y, bio);
    const h = tileHeight(bio, tile, x, y);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, h, 0.94),
      new THREE.MeshLambertMaterial({
        color: new THREE.Color(color),
        transparent: bio === "water",
        opacity: bio === "water" ? 0.9 : 1,
      })
    );
    mesh.position.set(x + 0.5, h / 2, y + 0.5);
    mesh.receiveShadow = true;
    return mesh;
  }

  function createPropMesh(prop, x, y, mapRows) {
    const tile = mapRows[y][x];
    const bio = getTerrainBio(tile);
    const baseY = tileHeight(bio, tile, x, y);
    const g = new THREE.Group();
    g.position.set(x + 0.5, baseY, y + 0.5);

    const wood = new THREE.MeshLambertMaterial({ color: 0x5a4028 });
    const leaf = new THREE.MeshLambertMaterial({ color: 0x2d6a4f });
    const stone = new THREE.MeshLambertMaterial({ color: 0x707888 });
    const roof = new THREE.MeshLambertMaterial({ color: 0x8b4513 });

    if (prop === "tree" || prop === "garden") {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.45, 6), wood);
      trunk.position.y = 0.22;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.75, 7), leaf);
      crown.position.y = 0.72;
      g.add(trunk, crown);
    } else if (prop === "wall") {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.35), stone);
      wall.position.y = 0.42;
      g.add(wall);
    } else if (prop === "house" || prop === "castle") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.7), wood);
      body.position.y = 0.35;
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.4, 4), roof);
      top.position.y = 0.75;
      top.rotation.y = Math.PI / 4;
      g.add(body, top);
      if (prop === "castle") {
        const flag = createEmojiSprite("🏛", 0.55);
        flag.position.y = 1.15;
        g.add(flag);
      }
    } else if (prop === "lamp") {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 6), stone);
      pole.position.y = 0.25;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe8a0 })
      );
      bulb.position.y = 0.55;
      g.add(pole, bulb);
    } else if (prop === "dungeon" || prop === "boss") {
      const portal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.4, 0.15, 10),
        new THREE.MeshLambertMaterial({ color: 0x4a2868 })
      );
      portal.position.y = 0.1;
      const sym = createEmojiSprite(prop === "boss" ? "👁" : "🕳", 0.5);
      sym.position.y = 0.65;
      g.add(portal, sym);
    } else if (prop === "flower") {
      const petal = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 6, 6),
        new THREE.MeshLambertMaterial({ color: [0xff6b9d, 0xffd93d, 0xc77dff][hash2(x, y) % 3] })
      );
      petal.position.y = 0.2;
      g.add(petal);
    } else if (prop === "exit") {
      const sign = createEmojiSprite("🚪", 0.45);
      sign.position.y = 0.5;
      g.add(sign);
    }

    return g;
  }

  function buildMarkers() {
    if (state.mapMode !== "world") return;
    WORLD_LOCATIONS.forEach((loc) => {
      const cx = loc.x + loc.w / 2;
      const cy = loc.y + loc.h / 2;
      const sprite = createEmojiSprite(loc.icon, loc.type === "town" ? 1.1 : 0.9);
      const th = tileHeight("grass", TILE.GRASS, Math.floor(cx), Math.floor(cy));
      sprite.position.set(cx, th + 1.8, cy);
      markerGroup.add(sprite);
    });
  }

  function addTileAt(x, y, mapRows) {
    const key = tileKey(x, y);
    if (terrainTiles.has(key)) return;
    const mesh = createTileMesh(x, y, mapRows);
    terrainGroup.add(mesh);
    terrainTiles.set(key, mesh);
    const prop = getTileProp(mapRows[y][x], x, y);
    if (prop) {
      const pg = createPropMesh(prop, x, y, mapRows);
      propGroup.add(pg);
      propMeshes.set(key, pg);
    }
  }

  function syncTerrainChunks(force) {
    const map = getCurrentMap();
    const rows = map.rows;
    const mapW = rows[0].length;
    const mapH = rows.length;
    const mapKey = state.mapMode + (state.dungeonId || "world");
    if (mapKey !== builtMapKey) force = true;

    const r = getRenderTilePos();
    const cx = Math.floor(r.x);
    const cy = Math.floor(r.y);
    const radius = state.mapMode === "dungeon" ? DUNGEON_BUILD_RADIUS : CHUNK_RADIUS;

    if (!force && Math.abs(cx - chunkCenter.x) < 3 && Math.abs(cy - chunkCenter.y) < 3) return;

    chunkCenter = { x: cx, y: cy };
    const needed = new Set();
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        if (x < 0 || y < 0 || x >= mapW || y >= mapH) continue;
        needed.add(tileKey(x, y));
      }
    }

    terrainTiles.forEach((mesh, key) => {
      if (!needed.has(key)) {
        terrainGroup.remove(mesh);
        disposeObject3D(mesh);
        terrainTiles.delete(key);
        const pg = propMeshes.get(key);
        if (pg) {
          propGroup.remove(pg);
          disposeObject3D(pg);
          propMeshes.delete(key);
        }
      }
    });

    needed.forEach((key) => {
      const [x, y] = key.split(",").map(Number);
      addTileAt(x, y, rows);
    });

    if (force && mapKey !== builtMapKey) {
      builtMapKey = mapKey;
      buildMarkers();
    }
  }

  function rebuildWorldMeshes(force) {
    if (!terrainGroup) return;
    clearTerrainAndProps();
    builtMapKey = "";
    syncTerrainChunks(true);
  }

  function updatePlayerMesh() {
    if (!playerGroup) return;
    const r = getRenderTilePos();
    const bob = Math.sin(time * 0.008) * 0.06;
    playerGroup.position.set(r.x + 0.5, bob, r.y + 0.5);
    playerGroup.rotation.y = playerRotY;
    if (playerSprite && state.player) {
      const icon = CLASSES[state.player.classId].icon;
      if (playerSprite.userData.icon !== icon) {
        playerGroup.remove(playerSprite);
        playerSprite.material.map?.dispose();
        playerSprite.material.dispose();
        playerSprite = createEmojiSprite(icon, 0.95);
        playerSprite.userData.icon = icon;
        playerSprite.position.y = 1.35;
        playerGroup.add(playerSprite);
      }
    }
  }

  function update3DCamera(dt) {
    const r = getRenderTilePos();
    camTarget.set(r.x + 0.5, 1.15, r.y + 0.5);

    const baseDist = state.mapMode === "dungeon" ? 9 : 14;
    camDistTarget = clamp(camDistTarget, CAM_DIST_MIN, CAM_DIST_MAX);
    if (Math.abs(camDistance - camDistTarget) > 0.01) {
      camDistance += (camDistTarget - camDistance) * Math.min(1, (dt || 16) * 0.006);
    } else {
      camDistance = camDistTarget;
    }
    if (state.mapMode === "dungeon" && camDistTarget > 12) camDistTarget = 12;

    const dist = camDistance || baseDist;
    const cp = Math.cos(camPitch);
    const sp = Math.sin(camPitch);
    const sy = Math.sin(camYaw);
    const cy = Math.cos(camYaw);
    const desired = new THREE.Vector3(
      camTarget.x + dist * cp * sy,
      camTarget.y + dist * sp,
      camTarget.z + dist * cp * cy
    );
    const smooth = 1 - Math.pow(0.001, (dt || 16) / 1000);
    camera.position.lerp(desired, smooth * 0.35);
    camera.lookAt(camTarget);
  }

  function rotateCamera(dx, dy) {
    camYaw -= dx * 0.005;
    camPitch = clamp(camPitch - dy * 0.004, CAM_PITCH_MIN, CAM_PITCH_MAX);
  }

  function initCameraControls(canvas) {
    removeCameraControls();
    camCanvas = canvas;
    onCamPointerDown = (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      if (isInputBlocked()) return;
      camDrag = true;
      camLastX = e.clientX;
      camLastY = e.clientY;
      e.preventDefault();
    };
    onCamPointerMove = (e) => {
      if (!camDrag) return;
      rotateCamera(e.clientX - camLastX, e.clientY - camLastY);
      camLastX = e.clientX;
      camLastY = e.clientY;
    };
    onCamPointerUp = () => {
      camDrag = false;
    };
    onCamWheel = (e) => {
      if (state.screen !== "game" || state.battle) return;
      e.preventDefault();
      camDistTarget = clamp(camDistTarget + e.deltaY * 0.018, CAM_DIST_MIN, CAM_DIST_MAX);
    };

    canvas.addEventListener("mousedown", onCamPointerDown);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("mousemove", onCamPointerMove);
    window.addEventListener("mouseup", onCamPointerUp);
    canvas.addEventListener("wheel", onCamWheel, { passive: false });
  }

  function removeCameraControls() {
    if (!camCanvas) return;
    camCanvas.removeEventListener("mousedown", onCamPointerDown);
    camCanvas.removeEventListener("wheel", onCamWheel);
    window.removeEventListener("mousemove", onCamPointerMove);
    window.removeEventListener("mouseup", onCamPointerUp);
    camCanvas = null;
    camDrag = false;
  }

  function initThree() {
    viewportEl = document.getElementById("world-viewport");
    if (!viewportEl || typeof THREE === "undefined") return false;

    camTarget = new THREE.Vector3();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87b8e8);
    scene.fog = new THREE.Fog(0x9ec8e8, 35, 95);

    const rect = viewportEl.getBoundingClientRect();
    camera = new THREE.PerspectiveCamera(50, Math.max(1, rect.width) / Math.max(1, rect.height), 0.1, 220);
    camera.position.set(12, 14, 18);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height));
    renderer.shadowMap.enabled = true;
    renderer.domElement.className = "world-3d-canvas";
    viewportEl.innerHTML = "";
    viewportEl.appendChild(renderer.domElement);

    const amb = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(amb);
    const sun = new THREE.DirectionalLight(0xfff4e0, 0.9);
    sun.position.set(40, 60, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    terrainGroup = new THREE.Group();
    propGroup = new THREE.Group();
    markerGroup = new THREE.Group();
    scene.add(terrainGroup, propGroup, markerGroup);

    playerGroup = new THREE.Group();
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.55, 4, 8),
      new THREE.MeshLambertMaterial({ color: 0x3d5a80 })
    );
    body.position.y = 0.55;
    body.castShadow = true;
    playerGroup.add(shadow, body);
    playerSprite = createEmojiSprite("⚔️", 0.95);
    playerSprite.userData.icon = "⚔️";
    playerSprite.position.y = 1.35;
    playerGroup.add(playerSprite);
    scene.add(playerGroup);

    initCameraControls(renderer.domElement);
    camDistTarget = 14;
    camDistance = 14;

    return true;
  }

  function resizeRenderer() {
    if (!renderer || !viewportEl || !camera) return;
    const rect = viewportEl.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function drawFrame() {
    if (!renderer || !scene) return;
    time = performance.now();
    const dt = lastFrameTime ? Math.min(50, time - lastFrameTime) : 16;
    lastFrameTime = time;
    updatePlayerMovement(dt);
    syncTerrainChunks(false);
    updatePlayerMesh();
    update3DCamera(dt);
    renderer.render(scene, camera);
  }

  function isInputBlocked() {
    return (
      state.uiMenuOpen ||
      state.uiSettingsOpen ||
      !!document.querySelector(".modal-overlay.active") ||
      document.getElementById("dialogue-overlay")?.classList.contains("active")
    );
  }

  function onKeyDown(e) {
    if (state.screen !== "game" || state.battle) return;
    if (isInputBlocked()) return;
    if (e.code === "KeyQ" || e.code === "KeyR") return;
    keys[e.code] = true;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "KeyE") {
      e.preventDefault();
      interact();
    }
    if (e.code === "BracketLeft") {
      e.preventDefault();
      rotateCamera(-14, 0);
    }
    if (e.code === "BracketRight") {
      e.preventDefault();
      rotateCamera(14, 0);
    }
    if (e.code === "Minus") {
      e.preventDefault();
      camDistTarget = clamp(camDistTarget + 1.2, CAM_DIST_MIN, CAM_DIST_MAX);
    }
    if (e.code === "Equal") {
      e.preventDefault();
      camDistTarget = clamp(camDistTarget - 1.2, CAM_DIST_MIN, CAM_DIST_MAX);
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function loop() {
    drawFrame();
    animId = requestAnimationFrame(loop);
  }

  function renderLocationList() {
    const list = document.getElementById("discovered-list");
    if (!list) return;
    list.innerHTML = "";
    WORLD_LOCATIONS.forEach((loc) => {
      const li = document.createElement("li");
      li.className = `disc-item disc-${loc.type}`;
      const lv = loc.minLevel ? ` · Lv.${loc.minLevel}+` : "";
      li.innerHTML = `${loc.icon} <strong>${loc.name}</strong><span class="disc-lv">${lv}</span>`;
      li.title = loc.desc;
      list.appendChild(li);
    });
  }

  function initAllDiscovered() {
    WORLD_LOCATIONS.forEach((loc) => {
      state.discovered[loc.id] = true;
    });
  }

  function initDefaultPosition() {
    const village = WORLD_LOCATIONS.find((l) => l.id === "star_village");
    state.mapMode = state.mapMode || "world";
    state.dungeonId = null;
    const vcx = village.x + Math.floor(village.w / 2);
    const vcy = village.y + Math.floor(village.h / 2);
    if (!state.playerPos) {
      setPlayerPos(vcx, vcy);
    } else {
      const t = getTile(WORLD_MAP_ROWS, state.playerPos.x, state.playerPos.y);
      if (!isWalkable(t)) setPlayerPos(vcx, vcy);
    }
    syncRenderToGrid();
    playerRotY = 0;
    playerRotTarget = 0;
    lastFrameTime = 0;
    initAllDiscovered();
  }

  function start() {
    if (!initThree()) {
      console.error("Three.js를 불러오지 못했습니다.");
      return;
    }
    resizeRenderer();
    window.addEventListener("resize", resizeRenderer);
    initDefaultPosition();
    rebuildWorldMeshes(true);
    updateLocationHint();
    renderLocationList();
    if (animId) cancelAnimationFrame(animId);
    loop();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
  }

  function stop() {
    if (animId) cancelAnimationFrame(animId);
    animId = null;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    removeCameraControls();
  }

  function teleportToVillage() {
    const v = WORLD_LOCATIONS.find((l) => l.id === "star_village");
    state.mapMode = "world";
    state.dungeonId = null;
    setPlayerPos(v.x + Math.floor(v.w / 2), v.y + Math.floor(v.h / 2));
    syncRenderToGrid();
    state.zone = "village";
    updateLocationHint();
    rebuildWorldMeshes(true);
  }

  function isInTown() {
    return state.mapMode === "world" && getLocationAt(getPlayerPos())?.type === "town";
  }

  return {
    start,
    stop,
    interact,
    exitDungeon,
    teleportToVillage,
    renderDiscoveredList: renderLocationList,
    renderLocationList,
    isInTown,
    setHandlers(h) {
      onInteract = h.onInteract;
      onEncounter = h.onEncounter;
      onDiscover = h.onDiscover;
      onLocationHint = h.onLocationHint;
    },
  };
})();

function checkLocationQuest(locationId) {
  const q = QUESTS.find((x) => x.target?.location === locationId);
  if (!q || !state.quests[q.id] || state.quests[q.id].done) return;
  if (state.mapMode === "dungeon" && state.dungeonId === locationId) {
    completeQuest(q.id);
  }
}
