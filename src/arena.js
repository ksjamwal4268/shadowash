import * as THREE from 'three';
import { ProcTree } from './proctree.js';
import {
  createBarkTextures,
  createGroundTextures,
  createStoneTexture,
  createWoodPlankTextures,
} from './textures.js';

export function getArenaHeight(x, z) {
  const wave = Math.sin(x * 0.06) * 0.42 + Math.cos(z * 0.06) * 0.42 + Math.sin((x + z) * 0.11) * 0.16;
  // Carve a natural winding River & Lake channel on the West side (x ≈ -28)
  const riverCenter = -28 + Math.sin(z * 0.07) * 5.0;
  const riverDist = Math.abs(x - riverCenter);
  const lakeFactor = Math.exp(-((z * z) / 260)); // widens into a lake near z = 0
  const channelWidth = 5.5 + lakeFactor * 7.5;
  let riverDip = 0;
  if (riverDist < channelWidth) {
    const t = 1 - riverDist / channelWidth;
    riverDip = -1.15 * t * t;
  }
  // Natural perimeter ridge beyond ±58m
  const edge = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 58);
  return wave + riverDip + Math.min(6.0, edge * edge * 0.06);
}

function createOrganicRockGeo(radius = 0.65) {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1.0 + Math.sin(x * 1.6 + z * 1.3) * 0.1 + Math.cos(y * 1.8) * 0.08;
    pos.setXYZ(i, x * n * 1.15, y * n * 0.58, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

function createMistShaderMat() {
  const mistUniforms = { uTime: { value: 0 } };
  const mistMat = new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 centered = vUv - 0.5;
        float dist = length(centered) * 2.0;
        float radial = smoothstep(1.0, 0.05, dist);
        float wisp = 0.55 + 0.45 * sin(vUv.x * 7.0 + uTime * 0.45) * cos(vUv.y * 5.0 - uTime * 0.3);
        float alpha = radial * wisp * 0.08;
        gl_FragColor = vec4(0.16, 0.19, 0.23, alpha);
      }
    `,
  });
  return { mistUniforms, mistMat };
}

export function buildCombinedArena(scene, quality = 'high') {
  const lowTier = quality === 'low';
  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);

  const barkMaps = createBarkTextures();
  const groundMaps = createGroundTextures();
  groundMaps.map.repeat.set(24, 24);
  groundMaps.normalMap.repeat.set(24, 24);
  const stoneMaps = createStoneTexture();
  stoneMaps.map.repeat.set(8, 8);
  stoneMaps.normalMap.repeat.set(8, 8);
  const woodMaps = createWoodPlankTextures();

  const groundMat = new THREE.MeshStandardMaterial({
    map: groundMaps.map,
    normalMap: groundMaps.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    color: 0x6e747c,
    roughness: 0.72,
    metalness: 0.06,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    color: 0x868482,
    roughness: 0.84,
  });
  const shinyBarkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    color: 0xe6e8ec,
    roughness: 0.28,
    metalness: 0.16,
  });
  const twigMat = new THREE.MeshStandardMaterial({
    color: 0x383c42,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: stoneMaps.map,
    normalMap: stoneMaps.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    color: 0x767c84,
    roughness: 0.76,
    metalness: 0.08,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    normalMap: woodMaps.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    color: 0x847a70,
    roughness: 0.8,
  });

  // 1. Large 140x140 Combined World Floor
  const floorGeo = new THREE.PlaneGeometry(144, 144, 52, 52);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    fp.setY(i, getArenaHeight(fp.getX(i), fp.getZ(i)));
  }
  floorGeo.computeVertexNormals();
  arenaGroup.add(new THREE.Mesh(floorGeo, groundMat));

  const trunkColliders = [];
  const logColliders = [];

  // 2. Dense Forest Trees (90 proctree.js branched trees across the 140x140 map)
  const darkTrees = [];
  const shinyTrees = [];
  for (let i = 0; i < 92; i++) {
    const angle = i * 2.39996; // golden-angle natural distribution
    const radius = 10 + Math.sqrt(i / 92) * 52;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    // Keep beacon clearings & spawn lanes open
    if (Math.hypot(tx, tz + 42) < 6.5 || Math.hypot(tx + 42, tz) < 8.5 || Math.hypot(tx - 42, tz) < 8.5 || Math.hypot(tx, tz - 44) < 6) {
      continue;
    }
    const ty = getArenaHeight(tx, tz);
    const s = 0.85 + (i % 5) * 0.16;
    const entry = { x: tx, y: ty, z: tz, s, leanX: ((i % 5) - 2) * 0.025, leanZ: ((i % 3) - 1) * 0.035 };
    if (i % 4 === 1) shinyTrees.push(entry);
    else darkTrees.push(entry);
    trunkColliders.push({ x: tx, z: tz, radius: 0.4 * s, topY: ty + 8 });
  }

  const buildTreeInst = (list, mat, seed) => {
    if (list.length === 0) return;
    const t = new ProcTree({ seed, segments: 6, levels: 3, trunkLength: 2.3, maxRadius: 0.14 });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(ProcTree.flattenArray(t.verts), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(ProcTree.flattenArray(t.UV), 2));
    g.setIndex(ProcTree.flattenArray(t.faces));
    g.computeVertexNormals();
    const inst = new THREE.InstancedMesh(g, mat, list.length);
    const d = new THREE.Object3D();
    list.forEach((tp, idx) => {
      d.position.set(tp.x, tp.y - 0.18, tp.z);
      d.rotation.set(tp.leanX, idx * 1.4, tp.leanZ);
      d.scale.setScalar(tp.s * 1.2);
      d.updateMatrix();
      inst.setMatrixAt(idx, d.matrix);
    });
    arenaGroup.add(inst);
  };
  buildTreeInst(darkTrees, barkMat, 262);
  buildTreeInst(shinyTrees, shinyBarkMat, 711);

  // Grounded fallen logs (all resting solidly on the ground — zero floating logs!)
  [
    { x: -6, z: -18, rotY: 0.25 },
    { x: 8, z: 14, rotY: -0.3 },
    { x: -18, z: 20, rotY: 0.6 },
    { x: 16, z: -22, rotY: -0.5 },
  ].forEach((l) => {
    const gy = getArenaHeight(l.x, l.z);
    const y = gy + 0.36;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 7.5, 8), barkMat);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = l.rotY;
    log.position.set(l.x, y, l.z);
    arenaGroup.add(log);
    logColliders.push({ minX: l.x - 3.2, maxX: l.x + 3.2, minY: y - 0.4, maxY: y + 0.4, minZ: l.z - 1.2, maxZ: l.z + 1.2 });
  });

  // 3. WEST WING: Winding River, Moonlit Lake, Wooden Bridge & Walkable Rock Cave!
  const waterLevel = -0.22;
  const waterNormalMap = groundMaps.normalMap.clone();
  waterNormalMap.needsUpdate = true;
  waterNormalMap.repeat.set(10, 28);
  const riverWaterMat = new THREE.MeshStandardMaterial({
    color: 0x09111a,
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.04,
    metalness: 0.9,
    transparent: true,
    opacity: 0.92,
  });
  const waterSheet = new THREE.Mesh(new THREE.PlaneGeometry(34, 134), riverWaterMat);
  waterSheet.rotation.x = -Math.PI / 2;
  waterSheet.position.set(-28, waterLevel, 0);
  arenaGroup.add(waterSheet);

  // Wooden Bridge crossing the River/Lake at z = 0
  const bridgeY = 0.42;
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.25, 3.4), woodMat);
  bridgeDeck.position.set(-28, bridgeY, 0);
  arenaGroup.add(bridgeDeck);
  logColliders.push({
    minX: -36, maxX: -20, minY: bridgeY - 0.15, maxY: bridgeY + 0.15, minZ: -1.7, maxZ: 1.7,
  });
  // Bridge side posts
  [-35, -28, -21].forEach((bx) => {
    [-1.55, 1.55].forEach((bz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.4, 6), woodMat);
      post.position.set(bx, bridgeY + 0.65, bz);
      arenaGroup.add(post);
    });
  });

  // Walkable Rock Cave Tunnel (West-North: x = -46, z = -18 to -38)
  const caveX = -46;
  const caveZ = -28;
  const caveBaseY = getArenaHeight(caveX, caveZ);
  const canyonRockGeo = createOrganicRockGeo(1.7);
  // Left & Right cave rock walls + organic rock roof (open front z=-18 & back z=-38!)
  for (let zOff = -9; zOff <= 9; zOff += 3.5) {
    [-3.4, 3.4].forEach((xOff) => {
      const m = new THREE.Mesh(canyonRockGeo, rockMat);
      m.position.set(caveX + xOff, caveBaseY + 1.5, caveZ + zOff);
      m.scale.set(1.15, 1.85, 1.45);
      arenaGroup.add(m);
      trunkColliders.push({ x: caveX + xOff, z: caveZ + zOff, radius: 1.45, topY: caveBaseY + 5 });
    });
    // Overhead jagged rock roof
    const roofRock = new THREE.Mesh(canyonRockGeo, rockMat);
    roofRock.position.set(caveX, caveBaseY + 4.1, caveZ + zOff);
    roofRock.scale.set(2.4, 0.95, 1.5);
    arenaGroup.add(roofRock);
  }
  // Cave stalagmites near edges
  const stalGeo = new THREE.ConeGeometry(0.45, 2.2, 6);
  [[-2.0, -4], [2.1, 3], [-1.9, 6]].forEach(([sx, sz]) => {
    const st = new THREE.Mesh(stalGeo, rockMat);
    st.position.set(caveX + sx, caveBaseY + 1.0, caveZ + sz);
    arenaGroup.add(st);
  });

  // 4. EAST WING (+42, 0): Ruined Castle Keep & Watchtowers
  const castleX = 42;
  const castleZ = 0;
  const castleY = getArenaHeight(castleX, castleZ);

  // Corner watchtowers
  const towerGeo = new THREE.CylinderGeometry(1.45, 1.65, 10.5, 8);
  const battlementGeo = new THREE.CylinderGeometry(1.75, 1.55, 1.2, 8);
  [
    [-7, -7], [7, -7], [-7, 7], [7, 7],
  ].forEach(([ox, oz]) => {
    const tx = castleX + ox;
    const tz = castleZ + oz;
    const ty = getArenaHeight(tx, tz);
    const tower = new THREE.Mesh(towerGeo, rockMat);
    tower.position.set(tx, ty + 5.0, tz);
    const crown = new THREE.Mesh(battlementGeo, rockMat);
    crown.position.set(tx, ty + 10.5, tz);
    arenaGroup.add(tower, crown);
    trunkColliders.push({ x: tx, z: tz, radius: 1.6, topY: ty + 11 });
  });

  // Castle courtyard walls (with open gates to run through!)
  const addWallBox = (wx, wy, wz, w, h, d, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(wx, wy, wz);
    arenaGroup.add(m);
    logColliders.push({ minX: wx - w / 2, maxX: wx + w / 2, minY: wy - h / 2, maxY: wy + h / 2, minZ: wz - d / 2, maxZ: wz + d / 2 });
  };
  // North & South castle walls
  addWallBox(castleX, castleY + 2.4, castleZ - 7, 11, 5.2, 1.0, rockMat);
  addWallBox(castleX, castleY + 2.4, castleZ + 7, 11, 5.2, 1.0, rockMat);
  // East back wall
  addWallBox(castleX + 7, castleY + 2.4, castleZ, 1.0, 5.2, 11, rockMat);
  // West gate pillars (open archway facing center)
  addWallBox(castleX - 7, castleY + 2.4, castleZ - 4.2, 1.0, 5.2, 3.6, rockMat);
  addWallBox(castleX - 7, castleY + 2.4, castleZ + 4.2, 1.0, 5.2, 3.6, rockMat);
  addWallBox(castleX - 7, castleY + 4.8, castleZ, 1.1, 1.4, 5.2, rockMat);

  // 4b. Small Abandoned Village Houses (Interior table/chair/candle + floorboards + broken roof!)
  function addSmallHouse(hx, hz) {
    const hy = getArenaHeight(hx, hz);
    const w = 5.6;
    const d = 5.6;
    const h = 3.2;

    // Wooden floorboards inside
    const floorBoard = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.14, d - 0.2), woodMat);
    floorBoard.position.set(hx, hy + 0.08, hz);
    arenaGroup.add(floorBoard);

    // Back wall
    addWallBox(hx, hy + h / 2, hz - d / 2, w, h, 0.4, woodMat);
    // Left & Right walls with window cutouts (lower sill + upper beam)
    [-w / 2, w / 2].forEach((sideX) => {
      addWallBox(hx + sideX, hy + 0.65, hz, 0.4, 1.3, d, woodMat);
      addWallBox(hx + sideX, hy + 2.65, hz, 0.4, 1.1, d, woodMat);
      addWallBox(hx + sideX, hy + 1.7, hz - 1.9, 0.4, 0.9, 1.8, woodMat);
      addWallBox(hx + sideX, hy + 1.7, hz + 1.9, 0.4, 0.9, 1.8, woodMat);
    });
    // Front doorway sides
    addWallBox(hx - 1.85, hy + h / 2, hz + d / 2, 1.9, h, 0.4, woodMat);
    addWallBox(hx + 1.85, hy + h / 2, hz + d / 2, 1.9, h, 0.4, woodMat);

    // Granny-style Interior: Table, Chair, Bloodstain Rug, Boarded Window Planks & Dim Candle
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.0), woodMat);
    tableTop.position.set(hx - 1.1, hy + 0.9, hz - 1.2);
    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.85, 6), woodMat);
    tableLeg.position.set(hx - 1.1, hy + 0.45, hz - 1.2);
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), woodMat);
    chairSeat.position.set(hx - 1.1, hy + 0.28, hz - 0.35);
    const bloodPool = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 10),
      new THREE.MeshBasicMaterial({ color: 0x3a0505, transparent: true, opacity: 0.72 })
    );
    bloodPool.rotation.x = -Math.PI / 2;
    bloodPool.position.set(hx + 0.6, hy + 0.16, hz + 0.4);
    const boardPlank = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 2.1), woodMat);
    boardPlank.position.set(hx - w / 2 + 0.25, hy + 1.65, hz);
    boardPlank.rotation.x = 0.22;
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }));
    candle.position.set(hx - 1.1, hy + 1.06, hz - 1.2);
    const candleLight = new THREE.PointLight(0xffb870, 2.4, 6.5, 1.6);
    candleLight.position.set(hx - 1.1, hy + 1.25, hz - 1.2);
    arenaGroup.add(tableTop, tableLeg, chairSeat, bloodPool, boardPlank, candle, candleLight);

    // Broken / weathered slanted roof planks (gap lets moonlight in)
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, d + 0.5), rockMat);
    roofL.position.set(hx - 1.3, hy + h + 0.55, hz);
    roofL.rotation.z = 0.42;
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.18, d - 1.2), rockMat);
    roofR.position.set(hx + 1.35, hy + h + 0.45, hz - 0.5);
    roofR.rotation.z = -0.42;
    arenaGroup.add(roofL, roofR);
  }

  addSmallHouse(-22, -24);
  addSmallHouse(20, -28);
  addSmallHouse(-24, 24);
  addSmallHouse(22, 24);

  // 4c. Graveyard & Stone Obelisk (South-Center: x = 0, z = 18)
  const graveGroupX = 0;
  const graveGroupZ = 18;
  const obeliskY = getArenaHeight(graveGroupX, graveGroupZ);
  const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.75, 5.2, 4), rockMat);
  obelisk.position.set(graveGroupX, obeliskY + 2.5, graveGroupZ);
  obelisk.rotation.y = Math.PI / 4;
  arenaGroup.add(obelisk);
  trunkColliders.push({ x: graveGroupX, z: graveGroupZ, radius: 0.7, topY: obeliskY + 5 });

  const headstoneGeo = new THREE.BoxGeometry(0.75, 1.25, 0.22);
  const headstoneCoords = [
    [-4, 15], [-2, 14], [2, 15], [4, 14], [-5, 20], [-2.5, 22], [2.5, 21], [5, 20],
  ];
  headstoneCoords.forEach(([gx, gz], idx) => {
    const gy = getArenaHeight(gx, gz);
    const hs = new THREE.Mesh(headstoneGeo, rockMat);
    hs.position.set(gx, gy + 0.55, gz);
    hs.rotation.z = ((idx % 3) - 1) * 0.14;
    hs.rotation.y = ((idx % 4) - 1.5) * 0.12;
    arenaGroup.add(hs);
    logColliders.push({ minX: gx - 0.4, maxX: gx + 0.4, minY: gy, maxY: gy + 1.2, minZ: gz - 0.2, maxZ: gz + 0.2 });
  });

  // 4d. Walkable Wooden Lookout Watchtower + Ramp (South-West: x = -14, z = 26)
  const wtX = -14;
  const wtZ = 26;
  const wtY = getArenaHeight(wtX, wtZ);
  [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]].forEach(([ox, oz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.5, 6), woodMat);
    leg.position.set(wtX + ox, wtY + 2.6, wtZ + oz);
    arenaGroup.add(leg);
    trunkColliders.push({ x: wtX + ox, z: wtZ + oz, radius: 0.25, topY: wtY + 5.5 });
  });
  const wtDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 4.4), woodMat);
  wtDeck.position.set(wtX, wtY + 3.4, wtZ);
  logColliders.push({
    minX: wtX - 2.2, maxX: wtX + 2.2, minY: wtY + 3.25, maxY: wtY + 3.55, minZ: wtZ - 2.2, maxZ: wtZ + 2.2,
  });
  // Stepped wooden stairs leading up to the Watchtower deck (+Z side)
  for (let s = 0; s < 5; s++) {
    const sy = wtY + 0.5 + s * 0.62;
    const sz = wtZ + 5.0 - s * 0.7;
    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.9), woodMat);
    stepMesh.position.set(wtX, sy, sz);
    arenaGroup.add(stepMesh);
    logColliders.push({
      minX: wtX - 0.9, maxX: wtX + 0.9, minY: sy - 0.15, maxY: sy + 0.15, minZ: sz - 0.45, maxZ: sz + 0.45,
    });
  }
  const wtRoof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.8, 4), rockMat);
  wtRoof.position.set(wtX, wtY + 6.4, wtZ);
  wtRoof.rotation.y = Math.PI / 4;
  arenaGroup.add(wtDeck, wtRoof);

  // 4e. Abandoned Campfire Rings (crates removed for clean horror atmosphere)
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff8844 });
  const campLogGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.2, 6);
  [[14, -18], [-12, -10]].forEach(([fx, fz]) => {
    const fy = getArenaHeight(fx, fz);
    for (let r = 0; r < 6; r++) {
      const a = (r / 6) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), rockMat);
      st.position.set(fx + Math.cos(a) * 0.65, fy + 0.1, fz + Math.sin(a) * 0.65);
      arenaGroup.add(st);
    }
    const l1 = new THREE.Mesh(campLogGeo, barkMat);
    l1.position.set(fx, fy + 0.14, fz);
    l1.rotation.set(0.2, 0.5, Math.PI / 2);
    const l2 = new THREE.Mesh(campLogGeo, barkMat);
    l2.position.set(fx, fy + 0.14, fz);
    l2.rotation.set(-0.2, -0.6, Math.PI / 2);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), emberMat);
    ember.position.set(fx, fy + 0.16, fz);
    const fireLight = new THREE.PointLight(0xff9955, 4.8, 10.5, 1.6);
    fireLight.position.set(fx, fy + 0.7, fz);
    arenaGroup.add(l1, l2, ember, fireLight);
  });

  // 4f. Glowing Old Trail Lantern Posts (dim horror trail markers)
  const postGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.2, 6);
  const lampGeo = new THREE.BoxGeometry(0.3, 0.38, 0.3);
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.5, metalness: 0.7 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd6a0 });
  [[-4, -28], [4, -10], [-14, 0], [16, 0], [4, 28]].forEach(([px, pz]) => {
    const py = getArenaHeight(px, pz);
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.set(px, py + 1.6, pz);
    const lamp = new THREE.Mesh(lampGeo, lampGlowMat);
    lamp.position.set(px, py + 3.2, pz);
    const lLight = new THREE.PointLight(0xffd090, 3.8, 9.5, 1.6);
    lLight.position.set(px, py + 3.2, pz);
    arenaGroup.add(post, lamp, lLight);
    trunkColliders.push({ x: px, z: pz, radius: 0.18, topY: py + 3.2 });
  });

  // 4g. Old Stone Well, Abandoned Wooden Carts & Forest Ruin Arch
  // Stone Well (Center-West: x = -10, z = 10)
  const wellX = -10;
  const wellZ = 10;
  const wellY = getArenaHeight(wellX, wellZ);
  const wellRim = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 1.1, 10, 1, true), rockMat);
  wellRim.position.set(wellX, wellY + 0.55, wellZ);
  const wellPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), woodMat);
  wellPostL.position.set(wellX - 0.95, wellY + 1.5, wellZ);
  const wellPostR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), woodMat);
  wellPostR.position.set(wellX + 0.95, wellY + 1.5, wellZ);
  const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.0, 4), woodMat);
  wellRoof.position.set(wellX, wellY + 2.8, wellZ);
  wellRoof.rotation.y = Math.PI / 4;
  arenaGroup.add(wellRim, wellPostL, wellPostR, wellRoof);
  trunkColliders.push({ x: wellX, z: wellZ, radius: 1.25, topY: wellY + 3 });

  // Abandoned Wooden Carts (near houses)
  [[17, 20, 0.4], [-18, -18, -0.5]].forEach(([cx, cz, rot]) => {
    const cy = getArenaHeight(cx, cz);
    const cartGroup = new THREE.Group();
    cartGroup.position.set(cx, cy, cz);
    cartGroup.rotation.y = rot;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 2.6), woodMat);
    bed.position.y = 0.72;
    cartGroup.add(bed);
    const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.14, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    [[-1.0, 0.55, 0.6], [1.0, 0.55, 0.6], [-1.0, 0.55, -0.6], [1.0, 0.55, -0.6]].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, barkMat);
      w.position.set(wx, wy, wz);
      cartGroup.add(w);
    });
    arenaGroup.add(cartGroup);
    logColliders.push({ minX: cx - 1.2, maxX: cx + 1.2, minY: cy, maxY: cy + 1.1, minZ: cz - 1.3, maxZ: cz + 1.3 });
  });

  // Forest Ruin Stone Archway (North trail: x = 0, z = -30)
  const archY = getArenaHeight(0, -30);
  const archPillarGeo = new THREE.BoxGeometry(1.1, 4.8, 1.1);
  const archL = new THREE.Mesh(archPillarGeo, rockMat);
  archL.position.set(-3.2, archY + 2.3, -30);
  const archR = new THREE.Mesh(archPillarGeo, rockMat);
  archR.position.set(3.2, archY + 2.3, -30);
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.0, 1.2), rockMat);
  archTop.position.set(0, archY + 4.9, -30);
  arenaGroup.add(archL, archR, archTop);
  trunkColliders.push({ x: -3.2, z: -30, radius: 0.75, topY: archY + 5 });
  trunkColliders.push({ x: 3.2, z: -30, radius: 0.75, topY: archY + 5 });

  // 4h. Crossroads Signpost (Center: x = 0, z = 0), River Stepping Stones & Hollow Stumps
  const signY = getArenaHeight(0, 0);
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.0, 6), woodMat);
  signPost.position.set(0, signY + 1.5, 0);
  const signBoard1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 0.1), woodMat);
  signBoard1.position.set(0.4, signY + 2.6, 0);
  signBoard1.rotation.y = 0.2;
  const signBoard2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.1), woodMat);
  signBoard2.position.set(-0.4, signY + 2.2, 0);
  signBoard2.rotation.y = -0.3;
  arenaGroup.add(signPost, signBoard1, signBoard2);
  trunkColliders.push({ x: 0, z: 0, radius: 0.2, topY: signY + 3 });

  // River Stepping Stones at z = -16 and z = +16 (extra parkour crossings!)
  [-16, 16].forEach((rz) => {
    for (let sx = -34; sx <= -22; sx += 3.0) {
      const sy = waterLevel + 0.05;
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.45, 7), rockMat);
      stone.position.set(sx, sy, rz + Math.sin(sx) * 0.6);
      arenaGroup.add(stone);
      logColliders.push({
        minX: sx - 0.75, maxX: sx + 0.75, minY: sy - 0.25, maxY: sy + 0.25, minZ: rz - 0.85, maxZ: rz + 0.85,
      });
    }
  });

  // Hollow Tree Stumps around clearings
  const stumpGeo = new THREE.CylinderGeometry(0.55, 0.75, 1.1, 8);
  [[-12, -32], [14, -34], [-14, 34], [12, 32], [30, -14], [30, 14]].forEach(([sx, sz]) => {
    const sy = getArenaHeight(sx, sz);
    const st = new THREE.Mesh(stumpGeo, barkMat);
    st.position.set(sx, sy + 0.5, sz);
    arenaGroup.add(st);
    trunkColliders.push({ x: sx, z: sz, radius: 0.65, topY: sy + 1.1 });
  });

  // 5. Smooth Stones, Crossed Fern Shrubs & GPU Wind Grass
  const rockGeo = createOrganicRockGeo(0.55);

  // 4i. Ruined Windmill with animated blades (North-East: x = 38, z = -34)
  const wmX = 38;
  const wmZ = -34;
  const wmY = getArenaHeight(wmX, wmZ);
  const millTower = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 9.0, 8), rockMat);
  millTower.position.set(wmX, wmY + 4.5, wmZ);
  arenaGroup.add(millTower);
  trunkColliders.push({ x: wmX, z: wmZ, radius: 2.2, topY: wmY + 9 });
  const millRoof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.0, 8), woodMat);
  millRoof.position.set(wmX, wmY + 10.0, wmZ);
  arenaGroup.add(millRoof);
  // Blade hub spins slowly for life; blades are thin boxes with plank texture
  const bladeHub = new THREE.Group();
  bladeHub.position.set(wmX, wmY + 7.6, wmZ + 2.05);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.2, 0.08), woodMat);
    blade.position.y = 2.6;
    blade.rotation.z = (b / 4) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.add(blade);
    holder.rotation.z = (b / 4) * Math.PI * 2;
    bladeHub.add(holder);
  }
  arenaGroup.add(bladeHub);

  // 4j. Dead by Daylight Killer Shack + Leaning Pallet (South-East: x = 34, z = 30)
  const ksX = 34;
  const ksZ = 30;
  const ksY = getArenaHeight(ksX, ksZ);
  const ksFloor = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.16, 7.0), woodMat);
  ksFloor.position.set(ksX, ksY + 0.08, ksZ);
  arenaGroup.add(ksFloor);
  // Shack walls (2 doorways + 1 window vault)
  addWallBox(ksX, ksY + 1.8, ksZ - 3.5, 7.2, 3.6, 0.35, woodMat); // North wall
  addWallBox(ksX - 2.3, ksY + 1.8, ksZ + 3.5, 2.6, 3.6, 0.35, woodMat); // South doorway L
  addWallBox(ksX + 2.3, ksY + 1.8, ksZ + 3.5, 2.6, 3.6, 0.35, woodMat); // South doorway R
  addWallBox(ksX - 3.5, ksY + 1.8, ksZ - 2.2, 0.35, 3.6, 2.8, woodMat); // West doorway N
  addWallBox(ksX - 3.5, ksY + 1.8, ksZ + 2.2, 0.35, 3.6, 2.8, woodMat); // West doorway S
  // East window vault wall
  addWallBox(ksX + 3.5, ksY + 0.55, ksZ, 0.35, 1.1, 7.0, woodMat);
  addWallBox(ksX + 3.5, ksY + 3.0, ksZ, 0.35, 1.2, 7.0, woodMat);
  addWallBox(ksX + 3.5, ksY + 1.8, ksZ - 2.3, 0.35, 1.4, 2.4, woodMat);
  addWallBox(ksX + 3.5, ksY + 1.8, ksZ + 2.3, 0.35, 1.4, 2.4, woodMat);
  // Shack slanted roof + creepy bloodstain + pallet outside
  const ksRoof = new THREE.Mesh(new THREE.ConeGeometry(5.5, 2.0, 4), woodMat);
  ksRoof.position.set(ksX, ksY + 4.5, ksZ);
  ksRoof.rotation.y = Math.PI / 4;
  const ksBlood = new THREE.Mesh(
    new THREE.CircleGeometry(1.1, 10),
    new THREE.MeshBasicMaterial({ color: 0x3a0505, transparent: true, opacity: 0.78 })
  );
  ksBlood.rotation.x = -Math.PI / 2;
  ksBlood.position.set(ksX, ksY + 0.17, ksZ);
  arenaGroup.add(ksRoof, ksBlood);

  // Dead by Daylight Exit Gates (North & South edges)
  const gateRedMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  [[0, -52], [0, 52]].forEach(([gx, gz]) => {
    const gy = getArenaHeight(gx, gz);
    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.4, 1.4), rockMat);
    pL.position.set(gx - 3.6, gy + 2.7, gz);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.4, 1.4), rockMat);
    pR.position.set(gx + 3.6, gy + 2.7, gz);
    const header = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.1, 1.5), ironMat);
    header.position.set(gx, gy + 5.4, gz);
    const gateBars = new THREE.Mesh(new THREE.BoxGeometry(5.8, 4.4, 0.18), ironMat);
    gateBars.position.set(gx, gy + 2.2, gz);
    const siren = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), gateRedMat);
    siren.position.set(gx + 3.6, gy + 5.6, gz);
    const sirenLight = new THREE.PointLight(0xff2222, 3.2, 9, 1.6);
    sirenLight.position.set(gx + 3.6, gy + 5.6, gz);
    arenaGroup.add(pL, pR, header, gateBars, siren, sirenLight);
    logColliders.push({ minX: gx - 4.3, maxX: gx + 4.3, minY: gy, maxY: gy + 5.5, minZ: gz - 0.8, maxZ: gz + 0.8 });
  });

  // 4x Dead by Daylight Sacrificial Meat Hooks
  const hookCoords = [[-14, -12], [14, 10], [-12, 34], [26, -14]];
  hookCoords.forEach(([hx, hz]) => {
    const hy = getArenaHeight(hx, hz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 6), ironMat);
    mast.position.set(hx, hy + 1.7, hz);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.12), ironMat);
    arm.position.set(hx + 0.45, hy + 3.3, hz);
    const hookCurved = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 6, 10, Math.PI * 1.4), ironMat);
    hookCurved.position.set(hx + 0.9, hy + 2.95, hz);
    const hookGlow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), gateRedMat);
    hookGlow.position.set(hx + 0.9, hy + 3.3, hz);
    const hookLight = new THREE.PointLight(0xff2222, 2.2, 7.5, 1.6);
    hookLight.position.set(hx + 0.9, hy + 3.3, hz);
    arenaGroup.add(mast, arm, hookCurved, hookGlow, hookLight);
    trunkColliders.push({ x: hx, z: hz, radius: 0.25, topY: hy + 3.4 });
  });

  // 6x Dead by Daylight Loop Pallets (leaning upright pallets between stone pillars)
  [[-8, -22, 0.2], [12, -8, -0.4], [-16, 16, 0.8], [16, 18, -0.3], [28, -4, 0.5], [-6, 36, 0.0]].forEach(([px, pz, rot]) => {
    const py = getArenaHeight(px, pz);
    const g = new THREE.Group();
    g.position.set(px, py, pz);
    g.rotation.y = rot;
    const pilL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.1, 0.65), rockMat);
    pilL.position.set(-1.35, 1.05, 0);
    const pilR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.1, 0.65), rockMat);
    pilR.position.set(1.35, 1.05, 0);
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.85, 0.14), woodMat);
    pallet.position.set(-0.25, 0.95, 0);
    pallet.rotation.z = -0.22;
    g.add(pilL, pilR, pallet);
    arenaGroup.add(g);
    trunkColliders.push({ x: px - 1.35 * Math.cos(rot), z: pz + 1.35 * Math.sin(rot), radius: 0.45, topY: py + 2.1 });
    trunkColliders.push({ x: px + 1.35 * Math.cos(rot), z: pz - 1.35 * Math.sin(rot), radius: 0.45, topY: py + 2.1 });
  });

  // 5x Granny Rusty Bear Traps along dark trails
  [[-6, -16], [8, 6], [-18, 6], [18, -18], [4, 24]].forEach(([tx, tz]) => {
    const ty = getArenaHeight(tx, tz);
    const trapRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 6, 12), ironMat);
    trapRing.rotation.x = Math.PI / 2;
    trapRing.position.set(tx, ty + 0.05, tz);
    const trapPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 8), ironMat);
    trapPlate.position.set(tx, ty + 0.04, tz);
    arenaGroup.add(trapRing, trapPlate);
  });

  // 4k. Old Lake Dock: wooden pier + mooring posts (West lake edge: x = -36, z = 4)
  const dockX = -36;
  const dockZ = 4;
  const dockY = waterLevel + 0.35;
  const dockDeck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 10.0), woodMat);
  dockDeck.position.set(dockX, dockY, dockZ);
  arenaGroup.add(dockDeck);
  logColliders.push({ minX: dockX - 1.1, maxX: dockX + 1.1, minY: dockY - 0.1, maxY: dockY + 0.08, minZ: dockZ - 5, maxZ: dockZ + 5 });
  for (let dp = -4; dp <= 4; dp += 2) {
    [-0.95, 0.95].forEach((side) => {
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.8, 6), woodMat);
      pile.position.set(dockX + side, dockY - 0.5, dockZ + dp);
      arenaGroup.add(pile);
    });
  }
  // Small moored raft at the dock end
  const raft = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 2.4), woodMat);
  raft.position.set(dockX + 2.2, waterLevel + 0.12, dockZ + 4.2);
  arenaGroup.add(raft);
  logColliders.push({ minX: dockX + 1.3, maxX: dockX + 3.1, minY: waterLevel, maxY: waterLevel + 0.2, minZ: dockZ + 3.0, maxZ: dockZ + 5.4 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 90);
  const d = new THREE.Object3D();
  for (let i = 0; i < 90; i++) {
    const rx = Math.sin(i * 7.3) * 56;
    const rz = Math.cos(i * 5.1) * 56;
    d.position.set(rx, getArenaHeight(rx, rz) + 0.08, rz);
    d.rotation.set(i, i * 2, 0);
    d.scale.setScalar(0.4 + (i % 4) * 0.25);
    d.updateMatrix();
    rockInst.setMatrixAt(i, d.matrix);
  }
  arenaGroup.add(rockInst);

  // Crossed fern shrubs
  const frondGeo = new THREE.PlaneGeometry(1.0, 0.72, 2, 2);
  frondGeo.translate(0, 0.36, 0);
  const shrubCount = 220;
  const s1 = new THREE.InstancedMesh(frondGeo, twigMat, shrubCount);
  const s2 = new THREE.InstancedMesh(frondGeo, twigMat, shrubCount);
  for (let i = 0; i < shrubCount; i++) {
    const sx = (Math.random() - 0.5) * 110;
    const sz = (Math.random() - 0.5) * 110;
    const ry = Math.random() * Math.PI;
    d.position.set(sx, getArenaHeight(sx, sz) - 0.02, sz);
    d.rotation.set(0.25, ry, 0);
    d.scale.setScalar(0.6 + Math.random() * 0.8);
    d.updateMatrix();
    s1.setMatrixAt(i, d.matrix);
    d.rotation.set(0.25, ry + Math.PI / 2, 0);
    d.updateMatrix();
    s2.setMatrixAt(i, d.matrix);
  }
  arenaGroup.add(s1, s2);

  // GPU Wind + Player-Parting Grass
  const grassUniforms = { uTime: { value: 0 }, uPlayerPos: { value: new THREE.Vector3() } };
  const grassMat = new THREE.MeshLambertMaterial({ color: 0x4b4f52, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = grassUniforms.uTime;
    shader.uniforms.uPlayerPos = grassUniforms.uPlayerPos;
    shader.vertexShader = `uniform float uTime;\nuniform vec3 uPlayerPos;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float hFactor = uv.y * uv.y;
      #ifdef USE_INSTANCING
        vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        transformed.x += sin(uTime * 2.1 + instWorld.x * 0.55 + instWorld.z * 0.42) * 0.15 * hFactor;
        vec2 away = instWorld.xz - uPlayerPos.xz;
        float pDist = length(away);
        if (pDist < 1.6 && pDist > 0.001) {
          float push = (1.0 - pDist / 1.6) * 0.55 * hFactor;
          vec2 dir = normalize(away);
          transformed.x += dir.x * push;
          transformed.z += dir.y * push;
        }
      #endif`
    );
  };
  const grassCount = lowTier ? 700 : 1600;
  const bladeGeo = new THREE.PlaneGeometry(0.14, 0.68, 1, 2);
  bladeGeo.translate(0, 0.34, 0);
  const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  for (let i = 0; i < grassCount; i++) {
    const gx = (Math.random() - 0.5) * 112;
    const gz = (Math.random() - 0.5) * 112;
    d.position.set(gx, getArenaHeight(gx, gz) - 0.02, gz);
    d.rotation.set(0, Math.random() * Math.PI * 2, 0);
    d.scale.setScalar(0.65 + Math.random() * 0.8);
    d.updateMatrix();
    grassInst.setMatrixAt(i, d.matrix);
  }
  arenaGroup.add(grassInst);

  // Drifting Ground Mist
  const { mistUniforms, mistMat } = createMistShaderMat();
  const mistGeo = new THREE.PlaneGeometry(14, 5.5);
  const mistSprites = [];
  const mistCount = lowTier ? 12 : 30;
  for (let i = 0; i < mistCount; i++) {
    const sp = new THREE.Mesh(mistGeo, mistMat);
    const mx = (Math.random() - 0.5) * 95;
    const mz = (Math.random() - 0.5) * 95;
    sp.position.set(mx, getArenaHeight(mx, mz) + 1.2, mz);
    sp.rotation.y = (Math.random() - 0.5) * 0.6;
    arenaGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.25, phase: i });
  }

  // Enable shadows across terrain, trees, rocks, and structures
  arenaGroup.traverse((obj) => {
    if (obj.isMesh && obj.material !== mistMat) {
      obj.receiveShadow = true;
      if (obj.geometry && obj.geometry.type !== 'PlaneGeometry') {
        obj.castShadow = true;
      }
    }
  });

  return {
    arenaGroup,
    waterLevel,
    waterNormalMap,
    trunkColliders,
    logColliders,
    grassUniforms,
    mistUniforms,
    mistSprites,
    windmillBlades: bladeHub,
  };
}
