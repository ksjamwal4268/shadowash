import * as THREE from 'three';
import { ProcTree } from './proctree.js';
import {
  createBarkTextures,
  createGroundTextures,
  createStoneTexture,
  createWoodPlankTextures,
} from './textures.js';

export function getArenaHeight(x, z) {
  const wave = Math.sin(x * 0.045) * 0.48 + Math.cos(z * 0.045) * 0.48 + Math.sin((x + z) * 0.08) * 0.2;
  // Winding River & Moonlit Lake on the West side (x ≈ -44)
  const riverCenter = -44 + Math.sin(z * 0.045) * 6.5;
  const riverDist = Math.abs(x - riverCenter);
  const lakeFactor = Math.exp(-((z * z) / 420)); // widens into a lake near z = 0
  const channelWidth = 6.2 + lakeFactor * 8.5;
  let riverDip = 0;
  if (riverDist < channelWidth) {
    const t = 1 - riverDist / channelWidth;
    riverDip = -1.2 * t * t;
  }
  // Natural perimeter ridge beyond ±92m
  const edge = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 92);
  return wave + riverDip + Math.min(7.5, edge * edge * 0.06);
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
        float alpha = radial * wisp * 0.09;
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
  groundMaps.map.repeat.set(36, 36);
  groundMaps.normalMap.repeat.set(36, 36);
  const stoneMaps = createStoneTexture();
  stoneMaps.map.repeat.set(10, 10);
  stoneMaps.normalMap.repeat.set(10, 10);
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
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.5, metalness: 0.7 });

  // 1. Large 224x224 Multiplayer World Floor (±95m playable)
  const floorGeo = new THREE.PlaneGeometry(224, 224, 64, 64);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    fp.setY(i, getArenaHeight(fp.getX(i), fp.getZ(i)));
  }
  floorGeo.computeVertexNormals();
  arenaGroup.add(new THREE.Mesh(floorGeo, groundMat));

  const trunkColliders = [];
  const logColliders = [];

  const addWallBox = (wx, wy, wz, w, h, d, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(wx, wy, wz);
    arenaGroup.add(m);
    logColliders.push({
      minX: wx - w / 2,
      maxX: wx + w / 2,
      minY: wy - h / 2,
      maxY: wy + h / 2,
      minZ: wz - d / 2,
      maxZ: wz + d / 2,
    });
  };

  // Helper: Walkable Granny Hiding Wardrobe (open-front wooden closet to duck inside)
  const addHidingWardrobe = (wx, wz, rotY = 0) => {
    const wy = getArenaHeight(wx, wz);
    const w = 1.65;
    const d = 1.25;
    const h = 2.35;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const placePart = (lx, ly, lz, pw, ph, pd) => {
      const gx = wx + lx * cos + lz * sin;
      const gz = wz - lx * sin + lz * cos;
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), woodMat);
      m.position.set(gx, wy + ly, gz);
      m.rotation.y = rotY;
      arenaGroup.add(m);
      if (rotY === 0 || Math.abs(rotY - Math.PI) < 0.01) {
        logColliders.push({
          minX: gx - pw / 2,
          maxX: gx + pw / 2,
          minY: wy + ly - ph / 2,
          maxY: wy + ly + ph / 2,
          minZ: gz - pd / 2,
          maxZ: gz + pd / 2,
        });
      }
    };
    placePart(0, h / 2, -d / 2, w, h, 0.14); // Back
    placePart(-w / 2, h / 2, 0, 0.14, h, d); // Left
    placePart(w / 2, h / 2, 0, 0.14, h, d);  // Right
    placePart(0, h, 0, w + 0.1, 0.14, d + 0.1); // Roof
    // Half-ajar front door leaf for cover
    placePart(-w / 4 - 0.1, h / 2, d / 2, w * 0.42, h - 0.1, 0.1);
  };

  // 2. Dense Forest Trees (140 proctree.js branched trees across the 224x224 realm)
  const clearPoints = [
    [0, -76], [0, 76], [0, 0], [0, -86], [0, 86],
    [-76, -5], [76, 0], [-58, -56], [58, -58], [-56, 56], [58, 56],
    [-24, -56], [24, 56], [-62, 16], [56, -22], [72, -44], [-26, 68], [28, -68], [-18, -36],
  ];
  const darkTrees = [];
  const shinyTrees = [];
  for (let i = 0; i < 140; i++) {
    const angle = i * 2.39996;
    const radius = 12 + Math.sqrt(i / 140) * 80;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    if (clearPoints.some(([cx, cz]) => Math.hypot(tx - cx, tz - cz) < 8.5)) {
      continue;
    }
    const ty = getArenaHeight(tx, tz);
    const s = 0.9 + (i % 5) * 0.18;
    const entry = { x: tx, y: ty, z: tz, s, leanX: ((i % 5) - 2) * 0.025, leanZ: ((i % 3) - 1) * 0.035 };
    if (i % 4 === 1) shinyTrees.push(entry);
    else darkTrees.push(entry);
    trunkColliders.push({ x: tx, z: tz, radius: 0.42 * s, topY: ty + 8.5 });
  }

  function instanceProcTrees(entries, mat, seedBase) {
    if (entries.length === 0) return;
    const tree = new ProcTree({
      seed: seedBase,
      segments: lowTier ? 5 : 6,
      levels: lowTier ? 3 : 4,
      vMultiplier: 2.36,
      twigScale: 0.42,
      initalBranchLength: 0.62,
      lengthFalloffFactor: 0.84,
      lengthFalloffPower: 0.72,
      clumpMax: 0.44,
      clumpMin: 0.4,
      branchFactor: 2.45,
      dropAmount: -0.08,
      growAmount: 0.28,
      sweepAmount: 0.015,
      maxRadius: 0.18,
      climbRate: 0.44,
      trunkKink: 0.08,
      treeSteps: lowTier ? 4 : 5,
      taperRate: 0.94,
      radiusFalloffRate: 0.72,
      twistRate: 2.8,
      trunkLength: 2.5,
    });
    const trunkGeo = new THREE.BufferGeometry();
    trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(tree.verts.flat(), 3));
    trunkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tree.normals.flat(), 3));
    trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tree.UV.flat(), 2));
    trunkGeo.setIndex(tree.faces.flat());

    const twigGeo = new THREE.BufferGeometry();
    twigGeo.setAttribute('position', new THREE.Float32BufferAttribute(tree.vertsTwig.flat(), 3));
    twigGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tree.normalsTwig.flat(), 3));
    twigGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tree.uvsTwig.flat(), 2));
    twigGeo.setIndex(tree.facesTwig.flat());

    const tMesh = new THREE.InstancedMesh(trunkGeo, mat, entries.length);
    const wMesh = new THREE.InstancedMesh(twigGeo, twigMat, entries.length);
    const dummy = new THREE.Object3D();
    entries.forEach((e, idx) => {
      dummy.position.set(e.x, e.y - 0.15, e.z);
      dummy.rotation.set(e.leanX, idx * 1.4, e.leanZ);
      dummy.scale.setScalar(e.s * 1.5);
      dummy.updateMatrix();
      tMesh.setMatrixAt(idx, dummy.matrix);
      wMesh.setMatrixAt(idx, dummy.matrix);
    });
    arenaGroup.add(tMesh, wMesh);
  }
  instanceProcTrees(darkTrees, barkMat, 404);
  instanceProcTrees(shinyTrees, shinyBarkMat, 808);

  // 3. WEST WING: Winding River, Moonlit Lake, Dual Wooden Bridges & Long Cave Tunnel
  const waterLevel = -0.22;
  const waterNormalMap = groundMaps.normalMap.clone();
  waterNormalMap.needsUpdate = true;
  waterNormalMap.repeat.set(14, 40);
  const riverWaterMat = new THREE.MeshStandardMaterial({
    color: 0x09111a,
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.04,
    metalness: 0.9,
    transparent: true,
    opacity: 0.92,
  });
  const waterSheet = new THREE.Mesh(new THREE.PlaneGeometry(42, 200), riverWaterMat);
  waterSheet.rotation.x = -Math.PI / 2;
  waterSheet.position.set(-44, waterLevel, 0);
  arenaGroup.add(waterSheet);

  // Two Wooden Bridges crossing the River (North z=-22 & South z=+24)
  [-22, 24].forEach((bz) => {
    const bridgeY = 0.44;
    const bridgeCenterX = -44 + Math.sin(bz * 0.045) * 6.5;
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.25, 3.6), woodMat);
    bridgeDeck.position.set(bridgeCenterX, bridgeY, bz);
    arenaGroup.add(bridgeDeck);
    logColliders.push({
      minX: bridgeCenterX - 9.0,
      maxX: bridgeCenterX + 9.0,
      minY: bridgeY - 0.15,
      maxY: bridgeY + 0.15,
      minZ: bz - 1.8,
      maxZ: bz + 1.8,
    });
    [-8, 0, 8].forEach((ox) => {
      [-1.65, 1.65].forEach((oz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.4, 6), woodMat);
        post.position.set(bridgeCenterX + ox, bridgeY + 0.65, bz + oz);
        arenaGroup.add(post);
      });
    });
  });

  // Walkable Long Rock Cave Tunnel with Side Hiding Alcoves (x = -76, z = -34 to +24)
  const caveX = -76;
  const caveCenterZ = -5;
  const caveBaseY = getArenaHeight(caveX, caveCenterZ);
  const canyonRockGeo = createOrganicRockGeo(1.85);
  for (let zOff = -26; zOff <= 26; zOff += 4.0) {
    // Leave side alcove gaps at zOff = -10 and +10 so Seekers can slip into hiding pockets!
    const isAlcove = Math.abs(zOff + 10) < 2.2 || Math.abs(zOff - 10) < 2.2;
    [-4.2, 4.2].forEach((xOff) => {
      const m = new THREE.Mesh(canyonRockGeo, rockMat);
      m.position.set(caveX + xOff + (isAlcove ? Math.sign(xOff) * 2.4 : 0), caveBaseY + 1.6, caveCenterZ + zOff);
      m.scale.set(1.2, 1.9, 1.5);
      arenaGroup.add(m);
      trunkColliders.push({
        x: caveX + xOff + (isAlcove ? Math.sign(xOff) * 2.4 : 0),
        z: caveCenterZ + zOff,
        radius: 1.55,
        topY: caveBaseY + 5,
      });
    });
    const roofRock = new THREE.Mesh(canyonRockGeo, rockMat);
    roofRock.position.set(caveX, caveBaseY + 4.3, caveCenterZ + zOff);
    roofRock.scale.set(2.8, 0.95, 1.6);
    arenaGroup.add(roofRock);
  }
  const stalGeo = new THREE.ConeGeometry(0.45, 2.2, 6);
  [[-2.2, -16], [2.2, -2], [-2.0, 12], [2.0, 18]].forEach(([sx, sz]) => {
    const st = new THREE.Mesh(stalGeo, rockMat);
    st.position.set(caveX + sx, caveBaseY + 1.0, caveCenterZ + sz);
    arenaGroup.add(st);
  });

  // 4. EAST WING (+76, 0): Ruined Castle Keep with Dual Open Archways (West & East pass-through!)
  const castleX = 76;
  const castleZ = 0;
  const castleY = getArenaHeight(castleX, castleZ);
  const towerGeo = new THREE.CylinderGeometry(1.55, 1.75, 11.0, 8);
  const battlementGeo = new THREE.CylinderGeometry(1.85, 1.65, 1.2, 8);
  [[-8, -8], [8, -8], [-8, 8], [8, 8]].forEach(([ox, oz]) => {
    const tx = castleX + ox;
    const tz = castleZ + oz;
    const ty = getArenaHeight(tx, tz);
    const tower = new THREE.Mesh(towerGeo, rockMat);
    tower.position.set(tx, ty + 5.2, tz);
    const crown = new THREE.Mesh(battlementGeo, rockMat);
    crown.position.set(tx, ty + 11.0, tz);
    arenaGroup.add(tower, crown);
    trunkColliders.push({ x: tx, z: tz, radius: 1.7, topY: ty + 11.5 });
  });
  addWallBox(castleX, castleY + 2.4, castleZ - 8, 12, 5.2, 1.0, rockMat);
  addWallBox(castleX, castleY + 2.4, castleZ + 8, 12, 5.2, 1.0, rockMat);
  // Open West & East gate archways (no dead-end trap!)
  [-8, 8].forEach((sideX) => {
    addWallBox(castleX + sideX, castleY + 2.4, castleZ - 4.8, 1.0, 5.2, 3.8, rockMat);
    addWallBox(castleX + sideX, castleY + 2.4, castleZ + 4.8, 1.0, 5.2, 3.8, rockMat);
    addWallBox(castleX + sideX, castleY + 4.9, castleZ, 1.1, 1.4, 5.8, rockMat);
  });

  // 4b. Six Granny Houses (2 opposite doorways + windows + hiding wardrobe + bloodstain + candle!)
  function addGrannyHouse(hx, hz) {
    const hy = getArenaHeight(hx, hz);
    const w = 6.4;
    const d = 6.4;
    const h = 3.4;

    const floorBoard = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.14, d - 0.2), woodMat);
    floorBoard.position.set(hx, hy + 0.08, hz);
    arenaGroup.add(floorBoard);

    // Front & Back doorways (never a 1-door dead end!)
    [-d / 2, d / 2].forEach((sideZ) => {
      addWallBox(hx - 2.1, hy + h / 2, hz + sideZ, 2.2, h, 0.4, woodMat);
      addWallBox(hx + 2.1, hy + h / 2, hz + sideZ, 2.2, h, 0.4, woodMat);
    });
    // Left & Right walls with window cutouts
    [-w / 2, w / 2].forEach((sideX) => {
      addWallBox(hx + sideX, hy + 0.65, hz, 0.4, 1.3, d, woodMat);
      addWallBox(hx + sideX, hy + 2.8, hz, 0.4, 1.2, d, woodMat);
      addWallBox(hx + sideX, hy + 1.75, hz - 2.1, 0.4, 0.9, 2.2, woodMat);
      addWallBox(hx + sideX, hy + 1.75, hz + 2.1, 0.4, 0.9, 2.2, woodMat);
    });

    // Interior Table + Chair + Blood Pool + Boarded Plank + Candle
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.0), woodMat);
    tableTop.position.set(hx - 1.5, hy + 0.9, hz - 1.4);
    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.85, 6), woodMat);
    tableLeg.position.set(hx - 1.5, hy + 0.45, hz - 1.4);
    const bloodPool = new THREE.Mesh(
      new THREE.CircleGeometry(0.8, 10),
      new THREE.MeshBasicMaterial({ color: 0x3a0505, transparent: true, opacity: 0.72 })
    );
    bloodPool.rotation.x = -Math.PI / 2;
    bloodPool.position.set(hx + 0.4, hy + 0.16, hz + 0.5);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a8 }));
    candle.position.set(hx - 1.5, hy + 1.06, hz - 1.4);
    const candleLight = new THREE.PointLight(0xffb870, 2.4, 6.5, 1.6);
    candleLight.position.set(hx - 1.5, hy + 1.25, hz - 1.4);
    arenaGroup.add(tableTop, tableLeg, bloodPool, candle, candleLight);

    // Interior Granny Hiding Wardrobe in the NE corner of every house!
    addHidingWardrobe(hx + 2.0, hz - 1.9, 0);

    // Broken slanted roof
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, d + 0.5), rockMat);
    roofL.position.set(hx - 1.5, hy + h + 0.55, hz);
    roofL.rotation.z = 0.42;
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, d - 1.2), rockMat);
    roofR.position.set(hx + 1.55, hy + h + 0.45, hz - 0.5);
    roofR.rotation.z = -0.42;
    arenaGroup.add(roofL, roofR);
  }

  [
    [-58, -56], [58, -58], [-24, -56], [24, 56], [-62, 16], [56, -22],
  ].forEach(([hx, hz]) => addGrannyHouse(hx, hz));

  // 6 Standalone Hiding Wardrobes / Hollow Crypts along dark forest lanes
  [
    [-18, -14, 0], [22, -16, Math.PI], [-20, 22, 0], [22, 22, Math.PI], [42, -32, 0], [-42, 42, Math.PI],
  ].forEach(([wx, wz, rot]) => addHidingWardrobe(wx, wz, rot));

  // 4c. Central Graveyard & Obelisk (0, 0)
  const obeliskY = getArenaHeight(0, 0);
  const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.85, 6.2, 4), rockMat);
  obelisk.position.set(0, obeliskY + 3.0, 0);
  obelisk.rotation.y = Math.PI / 4;
  arenaGroup.add(obelisk);
  trunkColliders.push({ x: 0, z: 0, radius: 0.8, topY: obeliskY + 6 });

  const headstoneGeo = new THREE.BoxGeometry(0.8, 1.35, 0.24);
  [[-6, -4], [-3, -6], [3, -6], [6, -4], [-6, 4], [-3, 6], [3, 6], [6, 4]].forEach(([gx, gz], idx) => {
    const gy = getArenaHeight(gx, gz);
    const hs = new THREE.Mesh(headstoneGeo, rockMat);
    hs.position.set(gx, gy + 0.6, gz);
    hs.rotation.z = ((idx % 3) - 1) * 0.14;
    hs.rotation.y = ((idx % 4) - 1.5) * 0.12;
    arenaGroup.add(hs);
    logColliders.push({ minX: gx - 0.45, maxX: gx + 0.45, minY: gy, maxY: gy + 1.3, minZ: gz - 0.2, maxZ: gz + 0.2 });
  });

  // 4d. Two Walkable Wooden Watchtowers (SW: -26, 68 & NE: 28, -68)
  function addWatchtower(wtX, wtZ) {
    const wtY = getArenaHeight(wtX, wtZ);
    [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]].forEach(([ox, oz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.5, 6), woodMat);
      leg.position.set(wtX + ox, wtY + 2.6, wtZ + oz);
      arenaGroup.add(leg);
      trunkColliders.push({ x: wtX + ox, z: wtZ + oz, radius: 0.25, topY: wtY + 5.5 });
    });
    const wtDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 4.4), woodMat);
    wtDeck.position.set(wtX, wtY + 3.4, wtZ);
    logColliders.push({ minX: wtX - 2.2, maxX: wtX + 2.2, minY: wtY + 3.25, maxY: wtY + 3.55, minZ: wtZ - 2.2, maxZ: wtZ + 2.2 });
    for (let s = 0; s < 5; s++) {
      const sy = wtY + 0.5 + s * 0.62;
      const sz = wtZ + 5.0 - s * 0.7;
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.9), woodMat);
      stepMesh.position.set(wtX, sy, sz);
      arenaGroup.add(stepMesh);
      logColliders.push({ minX: wtX - 0.9, maxX: wtX + 0.9, minY: sy - 0.15, maxY: sy + 0.15, minZ: sz - 0.45, maxZ: sz + 0.45 });
    }
    const wtRoof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.8, 4), rockMat);
    wtRoof.position.set(wtX, wtY + 6.4, wtZ);
    wtRoof.rotation.y = Math.PI / 4;
    arenaGroup.add(wtDeck, wtRoof);
  }
  addWatchtower(-26, 68);
  addWatchtower(28, -68);

  // 4e. Two Dead by Daylight Killer Shacks (SW: -56, 56 & SE: 58, 56)
  function addKillerShack(ksX, ksZ) {
    const ksY = getArenaHeight(ksX, ksZ);
    const ksFloor = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.16, 7.0), woodMat);
    ksFloor.position.set(ksX, ksY + 0.08, ksZ);
    arenaGroup.add(ksFloor);
    addWallBox(ksX, ksY + 1.8, ksZ - 3.5, 7.2, 3.6, 0.35, woodMat);
    addWallBox(ksX - 2.3, ksY + 1.8, ksZ + 3.5, 2.6, 3.6, 0.35, woodMat);
    addWallBox(ksX + 2.3, ksY + 1.8, ksZ + 3.5, 2.6, 3.6, 0.35, woodMat);
    addWallBox(ksX - 3.5, ksY + 1.8, ksZ - 2.2, 0.35, 3.6, 2.8, woodMat);
    addWallBox(ksX - 3.5, ksY + 1.8, ksZ + 2.2, 0.35, 3.6, 2.8, woodMat);
    addWallBox(ksX + 3.5, ksY + 0.55, ksZ, 0.35, 1.1, 7.0, woodMat);
    addWallBox(ksX + 3.5, ksY + 3.0, ksZ, 0.35, 1.2, 7.0, woodMat);
    addWallBox(ksX + 3.5, ksY + 1.8, ksZ - 2.3, 0.35, 1.4, 2.4, woodMat);
    addWallBox(ksX + 3.5, ksY + 1.8, ksZ + 2.3, 0.35, 1.4, 2.4, woodMat);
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
  }
  addKillerShack(-56, 56);
  addKillerShack(58, 56);

  // 4f. Two Dead by Daylight Exit Gates (North: 0, -86 & South: 0, 86)
  const gateRedMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  [[0, -86], [0, 86]].forEach(([gx, gz]) => {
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
    const sirenLight = new THREE.PointLight(0xff2222, 3.2, 10, 1.6);
    sirenLight.position.set(gx + 3.6, gy + 5.6, gz);
    arenaGroup.add(pL, pR, header, gateBars, siren, sirenLight);
    logColliders.push({ minX: gx - 4.3, maxX: gx + 4.3, minY: gy, maxY: gy + 5.5, minZ: gz - 0.8, maxZ: gz + 0.8 });
  });

  // 4g. 6x Sacrificial Meat Hooks, 10x Loop Pallets & 8x Bear Traps
  [[-24, -26], [28, -26], [-24, 28], [28, 28], [46, -6], [-18, 52]].forEach(([hx, hz]) => {
    const hy = getArenaHeight(hx, hz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 6), ironMat);
    mast.position.set(hx, hy + 1.7, hz);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.12), ironMat);
    arm.position.set(hx + 0.45, hy + 3.3, hz);
    const hookCurved = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 6, 10, Math.PI * 1.4), ironMat);
    hookCurved.position.set(hx + 0.9, hy + 2.95, hz);
    const hookGlow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), gateRedMat);
    hookGlow.position.set(hx + 0.9, hy + 3.3, hz);
    const hookLight = new THREE.PointLight(0xff2222, 2.2, 8, 1.6);
    hookLight.position.set(hx + 0.9, hy + 3.3, hz);
    arenaGroup.add(mast, arm, hookCurved, hookGlow, hookLight);
    trunkColliders.push({ x: hx, z: hz, radius: 0.25, topY: hy + 3.4 });
  });

  [
    [-12, -44, 0.2], [18, -42, -0.4], [-34, -8, 0.7], [34, -8, -0.3], [16, 14, 0.5],
    [-16, 44, 0.1], [38, 38, -0.5], [-40, -42, 0.4], [52, -14, 0.9], [0, -24, 0.0],
  ].forEach(([px, pz, rot]) => {
    const py = getArenaHeight(px, pz);
    const g = new THREE.Group();
    g.position.set(px, py, pz);
    g.rotation.y = rot;
    const pilL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.1, 0.65), rockMat);
    pilL.position.set(-1.45, 1.05, 0);
    const pilR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.1, 0.65), rockMat);
    pilR.position.set(1.45, 1.05, 0);
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.85, 0.14), woodMat);
    pallet.position.set(-0.25, 0.95, 0);
    pallet.rotation.z = -0.22;
    g.add(pilL, pilR, pallet);
    arenaGroup.add(g);
    trunkColliders.push({ x: px - 1.45 * Math.cos(rot), z: pz + 1.45 * Math.sin(rot), radius: 0.45, topY: py + 2.1 });
    trunkColliders.push({ x: px + 1.45 * Math.cos(rot), z: pz - 1.45 * Math.sin(rot), radius: 0.45, topY: py + 2.1 });
  });

  [[-10, -20], [14, 8], [-28, 10], [28, -28], [8, 36], [-38, -28], [44, 24], [-10, 62]].forEach(([tx, tz]) => {
    const ty = getArenaHeight(tx, tz);
    const trapRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 6, 12), ironMat);
    trapRing.rotation.x = Math.PI / 2;
    trapRing.position.set(tx, ty + 0.05, tz);
    const trapPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 8), ironMat);
    trapPlate.position.set(tx, ty + 0.04, tz);
    arenaGroup.add(trapRing, trapPlate);
  });

  // 4h. Campfires, Trail Lanterns, Old Ritual Well & Ruined Windmill
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff8844 });
  const campLogGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.2, 6);
  [[14, -18], [-16, -8], [16, 42], [-34, -46]].forEach(([fx, fz]) => {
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
    const fireLight = new THREE.PointLight(0xff9955, 4.8, 11, 1.6);
    fireLight.position.set(fx, fy + 0.7, fz);
    arenaGroup.add(l1, l2, ember, fireLight);
  });

  const postGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.2, 6);
  const lampGeo = new THREE.BoxGeometry(0.3, 0.38, 0.3);
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd6a0 });
  [[-6, -54], [6, -18], [-22, 0], [28, 0], [6, 54], [-58, -10], [58, 22]].forEach(([px, pz]) => {
    const py = getArenaHeight(px, pz);
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.set(px, py + 1.6, pz);
    const lamp = new THREE.Mesh(lampGeo, lampGlowMat);
    lamp.position.set(px, py + 3.2, pz);
    const lLight = new THREE.PointLight(0xffd090, 3.6, 10, 1.6);
    lLight.position.set(px, py + 3.2, pz);
    arenaGroup.add(post, lamp, lLight);
    trunkColliders.push({ x: px, z: pz, radius: 0.18, topY: py + 3.2 });
  });

  // Old Ritual Well (-18, -36)
  const wellX = -18;
  const wellZ = -36;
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

  // Ruined Windmill with animated blades (NE: 72, -44)
  const wmX = 72;
  const wmZ = -44;
  const wmY = getArenaHeight(wmX, wmZ);
  const millTower = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 9.0, 8), rockMat);
  millTower.position.set(wmX, wmY + 4.5, wmZ);
  arenaGroup.add(millTower);
  trunkColliders.push({ x: wmX, z: wmZ, radius: 2.2, topY: wmY + 9 });
  const millRoof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.0, 8), woodMat);
  millRoof.position.set(wmX, wmY + 10.0, wmZ);
  arenaGroup.add(millRoof);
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

  // River Stepping Stones at z = -54 and z = +54
  [-54, 54].forEach((rz) => {
    const center = -44 + Math.sin(rz * 0.045) * 6.5;
    for (let sx = center - 7; sx <= center + 7; sx += 3.2) {
      const sy = waterLevel + 0.05;
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.45, 7), rockMat);
      stone.position.set(sx, sy, rz + Math.sin(sx) * 0.6);
      arenaGroup.add(stone);
      logColliders.push({
        minX: sx - 0.75,
        maxX: sx + 0.75,
        minY: sy - 0.25,
        maxY: sy + 0.25,
        minZ: rz - 0.85,
        maxZ: rz + 0.85,
      });
    }
  });

  // 5. Stones, Dense Hiding Fern Shrubs, GPU Wind Grass & Drifting Mist
  const rockGeo = createOrganicRockGeo(0.55);
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, 140);
  const d = new THREE.Object3D();
  for (let i = 0; i < 140; i++) {
    const rx = Math.sin(i * 7.3) * 88;
    const rz = Math.cos(i * 5.1) * 88;
    d.position.set(rx, getArenaHeight(rx, rz) + 0.08, rz);
    d.rotation.set(i, i * 2, 0);
    d.scale.setScalar(0.45 + (i % 4) * 0.28);
    d.updateMatrix();
    rockInst.setMatrixAt(i, d.matrix);
  }
  arenaGroup.add(rockInst);

  // Crossed fern hiding shrubs (tall & dense enough to crouch-hide in!)
  const frondGeo = new THREE.PlaneGeometry(1.35, 0.95, 2, 2);
  frondGeo.translate(0, 0.48, 0);
  const shrubCount = lowTier ? 200 : 360;
  const s1 = new THREE.InstancedMesh(frondGeo, twigMat, shrubCount);
  const s2 = new THREE.InstancedMesh(frondGeo, twigMat, shrubCount);
  for (let i = 0; i < shrubCount; i++) {
    const sx = (Math.random() - 0.5) * 176;
    const sz = (Math.random() - 0.5) * 176;
    const ry = Math.random() * Math.PI;
    d.position.set(sx, getArenaHeight(sx, sz) - 0.02, sz);
    d.rotation.set(0.25, ry, 0);
    d.scale.setScalar(0.75 + Math.random() * 0.85);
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
  const grassCount = lowTier ? 900 : 2200;
  const bladeGeo = new THREE.PlaneGeometry(0.15, 0.72, 1, 2);
  bladeGeo.translate(0, 0.36, 0);
  const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  for (let i = 0; i < grassCount; i++) {
    const gx = (Math.random() - 0.5) * 180;
    const gz = (Math.random() - 0.5) * 180;
    d.position.set(gx, getArenaHeight(gx, gz) - 0.02, gz);
    d.rotation.set(0, Math.random() * Math.PI * 2, 0);
    d.scale.setScalar(0.65 + Math.random() * 0.85);
    d.updateMatrix();
    grassInst.setMatrixAt(i, d.matrix);
  }
  arenaGroup.add(grassInst);

  // Drifting Ground Mist
  const { mistUniforms, mistMat } = createMistShaderMat();
  const mistGeo = new THREE.PlaneGeometry(16, 6.0);
  const mistSprites = [];
  const mistCount = lowTier ? 16 : 42;
  for (let i = 0; i < mistCount; i++) {
    const sp = new THREE.Mesh(mistGeo, mistMat);
    const mx = (Math.random() - 0.5) * 165;
    const mz = (Math.random() - 0.5) * 165;
    sp.position.set(mx, getArenaHeight(mx, mz) + 1.3, mz);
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
