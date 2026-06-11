/**
 * 에테르 대륙 — 280×200 초대형 월드맵
 */
const WORLD_W = 280;
const WORLD_H = 200;

const TILE = {
  GRASS: ".",
  FOREST: "f",
  WATER: "~",
  MOUNTAIN: "#",
  PATH: "=",
  TOWN: "T",
  DUNGEON: "D",
  SAND: "s",
  FLOWER: "*",
  LAVA: "l",
  SNOW: "w",
  BRIDGE: "-",
  ROAD: "R",
  PLAZA: "P",
  HOUSE: "H",
  GARDEN: "G",
  WALL: "O",
  CASTLE: "C",
  DOCK: "K",
  LAMP: "L",
};

const TILE_INFO = {
  [TILE.GRASS]: { name: "초원", walk: true, encounter: 0.01 },
  [TILE.FOREST]: { name: "숲", walk: true, encounter: 0.032 },
  [TILE.PATH]: { name: "대로", walk: true, encounter: 0.006 },
  [TILE.TOWN]: { name: "마을 거리", walk: true, encounter: 0 },
  [TILE.ROAD]: { name: "마을 대로", walk: true, encounter: 0 },
  [TILE.PLAZA]: { name: "광장", walk: true, encounter: 0 },
  [TILE.HOUSE]: { name: "주택가", walk: true, encounter: 0 },
  [TILE.GARDEN]: { name: "정원", walk: true, encounter: 0 },
  [TILE.WALL]: { name: "성벽", walk: false },
  [TILE.CASTLE]: { name: "회관", walk: true, encounter: 0 },
  [TILE.DOCK]: { name: "부두", walk: true, encounter: 0 },
  [TILE.LAMP]: { name: "가로등", walk: true, encounter: 0 },
  [TILE.WATER]: { name: "물", walk: false },
  [TILE.MOUNTAIN]: { name: "산", walk: false },
  [TILE.DUNGEON]: { name: "던전", walk: true, encounter: 0.025 },
  [TILE.SAND]: { name: "사막", walk: true, encounter: 0.015 },
  [TILE.FLOWER]: { name: "꽃들판", walk: true, encounter: 0.008 },
  [TILE.LAVA]: { name: "용암", walk: false },
  [TILE.SNOW]: { name: "설원", walk: true, encounter: 0.02 },
  [TILE.BRIDGE]: { name: "다리", walk: true, encounter: 0 },
};

function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return (h ^ (h >> 16)) >>> 0;
}

function rand01(x, y) {
  return (hash2(x, y) % 10000) / 10000;
}

function createEmptyMap() {
  return Array.from({ length: WORLD_H }, () => Array(WORLD_W).fill(TILE.GRASS));
}

function inBounds(x, y) {
  return x >= 1 && x < WORLD_W - 1 && y >= 1 && y < WORLD_H - 1;
}

function setTile(map, x, y, t) {
  if (inBounds(x, y)) map[y][x] = t;
}

function fillEllipse(map, cx, cy, rx, ry, tile) {
  for (let y = cy - ry; y <= cy + ry; y++) {
    for (let x = cx - rx; x <= cx + rx; x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) setTile(map, x, y, tile);
    }
  }
}

function fillRect(map, x, y, w, h, tile) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      setTile(map, x + dx, y + dy, tile);
    }
  }
}

function carvePath(map, x0, y0, x1, y1) {
  let x = x0;
  let y = y0;
  let guard = 0;
  while ((x !== x1 || y !== y1) && guard++ < 900) {
    if (map[y][x] === TILE.WATER) setTile(map, x, y, TILE.BRIDGE);
    else if (map[y][x] !== TILE.MOUNTAIN && map[y][x] !== TILE.WALL) map[y][x] = TILE.PATH;

    const dx = x < x1 ? 1 : x > x1 ? -1 : 0;
    const dy = y < y1 ? 1 : y > y1 ? -1 : 0;
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && map[ny][nx] === TILE.MOUNTAIN) {
      if (inBounds(x + dx, y) && map[y][x + dx] !== TILE.MOUNTAIN) x += dx;
      else if (inBounds(x, y + dy) && map[y + dy][x] !== TILE.MOUNTAIN) y += dy;
      else {
        x += dx;
        y += dy;
      }
    } else {
      x += dx;
      y += dy;
    }
  }
  const end = map[y1][x1];
  setTile(map, x1, y1, end === TILE.WATER ? TILE.BRIDGE : TILE.PATH);
}

/** 고도·습도 (렌더·미니맵용) */
const WORLD_META = {
  elevation: [],
  moisture: [],
};

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = smoothstep(fx);
  const v = smoothstep(fy);
  return lerp(
    lerp(rand01(ix, iy), rand01(ix + 1, iy), u),
    lerp(rand01(ix, iy + 1), rand01(ix + 1, iy + 1), u),
    v
  );
}

function fbm(x, y, octaves) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.52;
    freq *= 2.05;
  }
  return sum / norm;
}

function buildClimateMaps() {
  const elev = Array.from({ length: WORLD_H }, () => new Float32Array(WORLD_W));
  const moist = Array.from({ length: WORLD_H }, () => new Float32Array(WORLD_W));

  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const nx = (x / WORLD_W - 0.5) * 2;
      const ny = (y / WORLD_H - 0.5) * 2;
      const dist = Math.hypot(nx * 0.95, ny);
      const island = Math.max(0, 1 - Math.pow(dist, 1.25));
      const ridges =
        fbm(x * 0.028 + 40, y * 0.026 + 10, 5) * 0.5 +
        fbm(x * 0.07, y * 0.07, 3) * 0.3 +
        fbm(x * 0.16, y * 0.16, 2) * 0.12;
      const coastNoise = fbm(x * 0.038, y * 0.038, 3) * 0.12;
      const elevation = Math.max(0, Math.min(1, island * 0.56 + ridges * 0.36 + coastNoise - 0.06));
      const lat = y / WORLD_H;
      const m = fbm(x * 0.034 + 200, y * 0.031 + 50, 4);
      const moisture = Math.max(0, Math.min(1, m * 0.65 + (1 - lat) * 0.12 + (elevation < 0.45 ? 0.08 : 0)));
      elev[y][x] = elevation;
      moist[y][x] = moisture;
    }
  }
  WORLD_META.elevation = elev;
  WORLD_META.moisture = moist;
  return { elev, moist };
}

function pickNaturalTile(e, m, x, y) {
  if (e < 0.26) return TILE.WATER;
  if (e > 0.82) return TILE.MOUNTAIN;
  const north = y < WORLD_H * 0.3;
  const southEast = y > WORLD_H * 0.68 && x > WORLD_W * 0.5;
  if (e > 0.7 && north) return TILE.SNOW;
  if (e > 0.72) return TILE.MOUNTAIN;
  if (southEast && m < 0.32 && e < 0.6) return TILE.SAND;
  if (x < 52 && y > 138 && y < 175 && x > 12 && e > 0.4 && e < 0.58) return TILE.LAVA;
  if (m > 0.54 && e < 0.68) return TILE.FOREST;
  if (m > 0.48 && e < 0.55 && rand01(x, y) > 0.82) return TILE.FLOWER;
  return TILE.GRASS;
}

function applyClimateToMap(map, elev, moist) {
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      map[y][x] = pickNaturalTile(elev[y][x], moist[y][x], x, y);
    }
  }
}

function polishBeachesAndCoast(map, elev) {
  for (let y = 1; y < WORLD_H - 1; y++) {
    for (let x = 1; x < WORLD_W - 1; x++) {
      const t = map[y][x];
      if (t === TILE.WATER || t === TILE.MOUNTAIN) continue;
      const nearWater = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => map[y + dy][x + dx] === TILE.WATER);
      if (nearWater && elev[y][x] < 0.5) map[y][x] = TILE.SAND;
    }
  }
  const lakes = [
    [72, 52, 14, 10],
    [168, 115, 20, 13],
    [205, 38, 12, 9],
    [108, 142, 16, 9],
  ];
  lakes.forEach(([cx, cy, rx, ry]) => {
    fillEllipse(map, cx, cy, rx, ry, TILE.WATER);
    for (let dy = -ry - 1; dy <= ry + 1; dy++) {
      for (let dx = -rx - 1; dx <= rx + 1; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (!inBounds(tx, ty)) continue;
        if (map[ty][tx] !== TILE.WATER && map[ty][tx] !== TILE.MOUNTAIN) {
          const d = Math.hypot(dx / rx, dy / ry);
          if (d > 0.85 && d < 1.25) map[ty][tx] = TILE.SAND;
        }
      }
    }
  });
}

function flowRiver(map, elev, sx, sy, maxLen) {
  let x = sx;
  let y = sy;
  const seen = new Set();
  for (let step = 0; step < maxLen; step++) {
    const key = `${x},${y}`;
    if (seen.has(key) || !inBounds(x, y)) break;
    seen.add(key);
    const e = elev[y][x];
    if (e < 0.3) break;
    if (map[y][x] !== TILE.MOUNTAIN && map[y][x] !== TILE.WALL && map[y][x] !== TILE.LAVA) {
      if (e < 0.36) map[y][x] = TILE.WATER;
      else if (e < 0.44) map[y][x] = TILE.PATH;
    }
    let next = null;
    let bestE = e;
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const ne = elev[ny][nx];
      if (ne < bestE - 0.002) {
        bestE = ne;
        next = [nx, ny];
      }
    }
    if (!next) break;
    [x, y] = next;
  }
}

function generateRiverNetwork(map, elev) {
  for (let y = 18; y < WORLD_H - 18; y += 18) {
    for (let x = 18; x < WORLD_W - 18; x += 18) {
      if (elev[y][x] > 0.58 && elev[y][x] < 0.76 && map[y][x] !== TILE.WATER && rand01(x, y) < 0.035) {
        flowRiver(map, elev, x, y, 38);
      }
    }
  }
  [[138, 28], [95, 45], [175, 55]].forEach(([sx, sy]) => flowRiver(map, elev, sx, sy, 52));
}

function addForestGroves(map, elev) {
  const groves = [
    [120, 70, 26, 18],
    [182, 58, 20, 16],
    [85, 118, 22, 16],
    [148, 148, 28, 12],
    [210, 95, 16, 14],
  ];
  groves.forEach(([cx, cy, rx, ry]) => {
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        if (!inBounds(x, y)) continue;
        if (map[y][x] === TILE.WATER || map[y][x] === TILE.MOUNTAIN || map[y][x] === TILE.LAVA) continue;
        if (elev[y][x] < 0.75 && rand01(x, y) < 0.78) map[y][x] = TILE.FOREST;
      }
    }
  });
}

function ringVolcano(map, elev) {
  fillEllipse(map, 32, 158, 14, 10, TILE.LAVA);
  for (let y = 148; y < 168; y++) {
    for (let x = 18; x < 48; x++) {
      if (map[y][x] === TILE.LAVA && rand01(x, y) > 0.55) setTile(map, x, y - 1, TILE.MOUNTAIN);
    }
  }
}

function clearTownArea(map, loc, margin) {
  const m = margin ?? 3;
  for (let y = loc.y - m; y < loc.y + loc.h + m; y++) {
    for (let x = loc.x - m; x < loc.x + loc.w + m; x++) {
      if (!inBounds(x, y)) continue;
      const t = map[y][x];
      if (t === TILE.LAVA) continue;
      if (t !== TILE.MOUNTAIN) map[y][x] = TILE.GRASS;
    }
  }
}

/** 마을·던전 주변은 반드시 육지 */
function ensureLandForLocations(map, elev) {
  WORLD_LOCATIONS.forEach((loc) => {
    const cx = loc.x + Math.floor(loc.w / 2);
    const cy = loc.y + Math.floor(loc.h / 2);
    const radius = Math.max(loc.w, loc.h) + 10;
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        if (!inBounds(x, y)) continue;
        if (Math.hypot(x - cx, y - cy) > radius) continue;
        const t = map[y][x];
        if (t === TILE.WATER || t === TILE.MOUNTAIN || t === TILE.LAVA) {
          map[y][x] = TILE.GRASS;
        }
        elev[y][x] = Math.max(0.44, elev[y][x]);
      }
    }
  });
}

function stampMegaTown(map, loc) {
  const { x, y, w, h } = loc;
  const style = loc.townStyle || "capital";
  const cx = x + Math.floor(w / 2);
  const cy = y + Math.floor(h / 2);

  clearTownArea(map, loc, 4);

  for (let dy = -1; dy <= h; dy++) {
    for (let dx = -1; dx <= w; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      const onBorder = dx === -1 || dy === -1 || dx === w || dy === h;
      if (!onBorder) continue;
      if (!inBounds(tx, ty)) continue;
      const isSouthGate =
        style !== "camp" &&
        dy === h &&
        tx >= cx - 2 &&
        tx <= cx + 2;
      const isNorthGate = style === "capital" && dy === -1 && tx >= cx - 1 && tx <= cx + 1;
      if (isSouthGate || isNorthGate) {
        setTile(map, tx, ty, TILE.PATH);
      } else {
        setTile(map, tx, ty, TILE.WALL);
      }
    }
  }

  fillRect(map, x, y, w, h, TILE.TOWN);

  for (let ty = y + 1; ty < y + h - 1; ty++) setTile(map, cx, ty, TILE.ROAD);
  for (let tx = x + 1; tx < x + w - 1; tx++) setTile(map, tx, cy, TILE.ROAD);

  const plazaW = style === "capital" ? 11 : style === "harbor" ? 9 : 7;
  const plazaH = style === "capital" ? 9 : 7;
  fillRect(map, cx - Math.floor(plazaW / 2), cy - Math.floor(plazaH / 2), plazaW, plazaH, TILE.PLAZA);
  setTile(map, cx, cy, TILE.CASTLE);

  const blocks =
    style === "capital"
      ? [
          [x + 2, y + 2, 8, 6],
          [x + w - 10, y + 2, 8, 6],
          [x + 2, y + h - 8, 8, 6],
          [x + w - 10, y + h - 8, 8, 6],
        ]
      : style === "harbor"
        ? [
            [x + 2, y + 2, 7, 5],
            [x + w - 9, y + 2, 7, 5],
            [x + 2, y + h - 7, 7, 5],
          ]
        : [
            [x + 2, y + 2, 6, 4],
            [x + w - 8, y + 2, 6, 4],
            [x + 2, y + h - 6, 6, 4],
          ];

  blocks.forEach(([bx, by, bw, bh]) => {
    for (let dy = 0; dy < bh; dy++) {
      for (let dx = 0; dx < bw; dx++) {
        const tx = bx + dx;
        const ty = by + dy;
        if (tx === cx || ty === cy) continue;
        if (map[ty][tx] === TILE.ROAD || map[ty][tx] === TILE.PLAZA) continue;
        setTile(map, tx, ty, (dx + dy) % 3 === 0 ? TILE.GARDEN : TILE.HOUSE);
      }
    }
  });

  fillRect(map, x + 1, y + 1, 4, 4, TILE.GARDEN);
  fillRect(map, x + w - 5, y + 1, 4, 4, TILE.GARDEN);
  if (style === "capital") {
    fillRect(map, x + 1, y + h - 5, 5, 4, TILE.GARDEN);
    fillRect(map, x + w - 6, y + h - 5, 5, 4, TILE.GARDEN);
  }

  for (let tx = x + 3; tx < x + w - 3; tx += 4) {
    setTile(map, tx, cy, TILE.LAMP);
    setTile(map, tx, y + 1, TILE.LAMP);
  }

  if (style === "harbor") {
    for (let tx = x + 2; tx < x + w - 2; tx++) {
      setTile(map, tx, y + h - 1, TILE.DOCK);
    }
    for (let tx = cx - 4; tx <= cx + 4; tx++) {
      if (inBounds(tx, y + h)) setTile(map, tx, y + h, TILE.BRIDGE);
    }
  }

  if (style === "camp") {
    for (let i = 0; i < 6; i++) {
      setTile(map, x + 4 + i * 3, y + 3, TILE.GARDEN);
    }
  }
}

function stampDungeon(map, loc) {
  const cx = loc.x + Math.floor(loc.w / 2);
  const cy = loc.y + Math.floor(loc.h / 2);
  fillRect(map, loc.x, loc.y, loc.w, loc.h, TILE.DUNGEON);
  setTile(map, cx, cy, TILE.DUNGEON);
  for (let dx = -1; dx <= loc.w; dx++) {
    setTile(map, loc.x + dx, loc.y - 1, TILE.PATH);
  }
}

function connectLocations(map, points) {
  const hub = points[0];
  for (let i = 1; i < points.length; i++) {
    carvePath(map, hub[0], hub[1], points[i][0], points[i][1]);
    if (i < points.length - 1) {
      carvePath(map, points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
    }
  }
}

function generateWorldMap() {
  const map = createEmptyMap();
  const { elev, moist } = buildClimateMaps();
  applyClimateToMap(map, elev, moist);
  polishBeachesAndCoast(map, elev);
  generateRiverNetwork(map, elev);
  addForestGroves(map, elev);
  ringVolcano(map, elev);
  ensureLandForLocations(map, elev);

  WORLD_LOCATIONS.forEach((loc) => {
    if (loc.type === "town") stampMegaTown(map, loc);
    else stampDungeon(map, loc);
  });

  const hubs = WORLD_LOCATIONS.map((loc) => [
    loc.x + Math.floor(loc.w / 2),
    loc.y + Math.floor(loc.h / 2),
  ]);
  connectLocations(map, hubs);

  return map.map((row) => row.join(""));
}

/** 2차원 타일 배열 (행·열 인덱스) */
const WORLD_MAP_ROWS = generateWorldMap().map((row) => row.split(""));
