import * as THREE from 'three';
import { ProcTree } from './proctree.js';
import {
  createBarkTextures,
  createGroundTextures,
  createStoneTexture,
  createWoodPlankTextures,
  createGlowTexture,
} from './textures.js';
import { disposeWorld } from './chapters.js';

export { disposeWorld };

// Deterministic PRNG so every level (1..50) has a consistent, reproducible layout
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getLevelDifficulty(levelNum) {
  const lv = Math.max(1, Math.min(50, levelNum));
  const t = (lv - 1) / 49; // 0.0 at Lv 1 -> 1.0 at Lv 50
  const biomeIdx = Math.min(4, Math.floor((lv - 1) / 10)); // 0:Forest, 1:Cave, 2:Mine, 3:Ruin, 4:Void
  const biomeNames = [
    'THE ASH FOREST',
    'THE BAT CAVERNS',
    'THE FLOODED MINES',
    'THE RUINED SANCTUARY',
    'THE MEMORY VOID',
  ];

  return {
    level: lv,
    t,
    biomeIdx,
    biomeName: biomeNames[biomeIdx],
    length: Math.round(115 + t * 95), // 115m -> 210m
    orbBaseSpeed: 5.0 + t * 2.4, // 5.0 -> 7.4 m/s
    obstacleCount: Math.round(5 + t * 9), // 5 -> 14 log/rock obstacles
    batCount: biomeIdx === 1 || (biomeIdx === 4 && lv >= 45) ? Math.round(6 + t * 16) : 0,
    hasStalker: biomeIdx === 3 || (biomeIdx === 4 && lv >= 43),
    stalkerSpeed: 3.4 + t * 2.2,
    hasWater: biomeIdx === 2,
    hasFakeOrb: biomeIdx === 4,
    orbIntensity: 28.0 - t * 6.0, // slightly dimmer as levels get harder
  };
}

export function getLevelFloorHeight(levelNum, x, z) {
  const diff = getLevelDifficulty(levelNum);
  if (diff.biomeIdx === 0) {
    const wave = Math.sin(z * 0.055 + levelNum) * 0.42 + Math.cos(z * 0.12 + x * 0.08) * 0.2;
    const side = Math.max(0, Math.abs(x) - 8.5);
    return wave + Math.min(7.5, side * side * 0.045);
  }
  if (diff.biomeIdx === 1) {
    return Math.sin(z * 0.08 + levelNum) * 0.35 + Math.cos(x * 0.25 + z * 0.14) * 0.14;
  }
  if (diff.biomeIdx === 2) {
    return -0.55 + Math.sin(z * 0.07 + levelNum) * 0.18 + Math.cos(x * 0.3) * 0.1;
  }
  if (diff.biomeIdx === 3) {
    return Math.sin(z * 0.05 + levelNum) * 0.3 + Math.cos(x * 0.14) * 0.15;
  }
  return Math.sin(z * 0.06 + levelNum) * 0.25;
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
        float alpha = radial * wisp * 0.085;
        gl_FragColor = vec4(0.14, 0.16, 0.2, alpha);
      }
    `,
  });
  return { mistUniforms, mistMat };
}

export function buildLevelWorld(scene, levelNum) {
  const diff = getLevelDifficulty(levelNum);
  const rand = mulberry32(levelNum * 9973 + 1337);
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const barkMaps = createBarkTextures();
  const groundMaps = createGroundTextures();
  const stoneTex = createStoneTexture();
  stoneTex.repeat.set(10, 26);
  const woodMaps = createWoodPlankTextures();
  const glowTex = createGlowTexture();

  const groundMat = new THREE.MeshStandardMaterial({
    map: diff.biomeIdx === 0 ? groundMaps.map : stoneTex,
    normalMap: diff.biomeIdx === 0 ? groundMaps.normalMap : null,
    color: diff.biomeIdx === 2 ? 0x2f3238 : 0x56595e,
    roughness: 0.88,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    color: 0x767676,
    roughness: 0.88,
  });
  const shinyBarkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    color: 0xe4e4e4,
    roughness: 0.28,
    metalness: 0.15,
  });
  const twigMat = new THREE.MeshStandardMaterial({
    color: 0x2a2c2e,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x52555a,
    roughness: 0.84,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    normalMap: woodMaps.normalMap,
    color: 0x6e675e,
    roughness: 0.88,
  });

  const len = diff.length;
  const endZ = -len;
  const midZ = -len * 0.5 + 4;

  // 1. Floor Terrain
  const floorW = diff.biomeIdx === 4 ? 9.5 : diff.biomeIdx === 1 || diff.biomeIdx === 2 ? 16 : 64;
  const floorGeo = new THREE.PlaneGeometry(floorW, len + 24, 18, 72);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const vx = fp.getX(i);
    const vz = fp.getZ(i) + midZ;
    fp.setZ(i, vz);
    fp.setY(i, getLevelFloorHeight(levelNum, vx, vz));
  }
  floorGeo.computeVertexNormals();
  worldGroup.add(new THREE.Mesh(floorGeo, groundMat));

  const trunkColliders = [];
  const logColliders = [];
  const planks = [];
  const bats = [];
  let grassUniforms = null;
  let stalker = null;
  let fakeOrb = null;

  // 2. Biome-Specific Environment
  if (diff.biomeIdx === 0) {
    // FOREST BIOME: proctree.js branched trees + wind grass + stones
    const treeData = [];
    const shinyData = [];
    const treeDensity = 3.6 - diff.t * 0.5;
    for (let z = 8; z >= endZ - 10; z -= treeDensity) {
      for (const side of [-1, 1]) {
        const x1 = side * (4.6 + rand() * 4.5);
        const x2 = side * (10.0 + rand() * 12.0);
        [x1, x2].forEach((tx) => {
          const tz = z + (rand() - 0.5) * 2.2;
          const ty = getLevelFloorHeight(levelNum, tx, tz);
          const s = 0.8 + rand() * 0.7;
          const entry = { x: tx, y: ty, z: tz, s, leanX: (rand() - 0.5) * 0.1, leanZ: (rand() - 0.5) * 0.25 };
          if (rand() < 0.22) shinyData.push(entry);
          else treeData.push(entry);
          trunkColliders.push({ x: tx, z: tz, radius: 0.38 * s, topY: ty + 8 * s });
        });
      }
      // Trail obstacle trees to weave through (more in higher forest levels)
      if (z < -8 && z > endZ + 8 && rand() < 0.35 + diff.t * 0.5) {
        const tx = (rand() - 0.5) * 4.4;
        const tz = z;
        const ty = getLevelFloorHeight(levelNum, tx, tz);
        const s = 0.75 + rand() * 0.4;
        const entry = { x: tx, y: ty, z: tz, s, leanX: 0, leanZ: (rand() - 0.5) * 0.15 };
        if (rand() < 0.3) shinyData.push(entry);
        else treeData.push(entry);
        trunkColliders.push({ x: tx, z: tz, radius: 0.36 * s, topY: ty + 7 * s });
      }
    }

    const buildInst = (list, mat, seed) => {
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
        d.position.set(tp.x, tp.y - 0.15, tp.z);
        d.rotation.set(tp.leanX, idx * 1.4, tp.leanZ);
        d.scale.setScalar(tp.s * 1.2);
        d.updateMatrix();
        inst.setMatrixAt(idx, d.matrix);
      });
      worldGroup.add(inst);
    };
    buildInst(treeData, barkMat, 262 + levelNum);
    buildInst(shinyData, shinyBarkMat, 711 + levelNum);

    // GPU Wind + Player-Parting Grass
    grassUniforms = { uTime: { value: 0 }, uPlayerPos: { value: new THREE.Vector3() } };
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
          float sway = sin(uTime * 2.1 + instWorld.x * 0.55 + instWorld.z * 0.42) * 0.16;
          transformed.x += sway * hFactor;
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
    const grassCount = 1000;
    const bladeGeo = new THREE.PlaneGeometry(0.14, 0.68, 1, 2);
    bladeGeo.translate(0, 0.34, 0);
    const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < grassCount; i++) {
      const gx = (rand() - 0.5) * 26;
      const gz = 8 - rand() * (len + 16);
      d.position.set(gx, getLevelFloorHeight(levelNum, gx, gz) - 0.03, gz);
      d.rotation.set(0, rand() * Math.PI * 2, 0);
      d.scale.setScalar(0.6 + rand() * 0.85);
      d.updateMatrix();
      grassInst.setMatrixAt(i, d.matrix);
    }
    worldGroup.add(grassInst);
  } else if (diff.biomeIdx === 1 || diff.biomeIdx === 2) {
    // CAVE OR MINE TUNNEL
    const wallMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x393c42, roughness: 0.88, side: THREE.BackSide });
    const tunnelGeo = new THREE.CylinderGeometry(6.8, 6.8, len + 26, 14, 48, true);
    tunnelGeo.rotateX(Math.PI / 2);
    const tp = tunnelGeo.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const vx = tp.getX(i);
      const vy = tp.getY(i);
      const vz = tp.getZ(i) + midZ;
      const n = Math.sin(vz * 0.25 + vx * 0.6) * 0.65;
      tp.setX(i, vx + n);
      tp.setY(i, vy + 2.2);
      tp.setZ(i, vz);
    }
    tunnelGeo.computeVertexNormals();
    worldGroup.add(new THREE.Mesh(tunnelGeo, wallMat));

    if (diff.biomeIdx === 2) {
      // Flooded Mine water & sinking planks
      const waterMat = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.06, metalness: 0.82, transparent: true, opacity: 0.88 });
      const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(15, len + 20), waterMat);
      waterPlane.rotation.x = -Math.PI / 2;
      waterPlane.position.set(0, -0.22, midZ);
      worldGroup.add(waterPlane);

      const plankGeo = new THREE.BoxGeometry(2.5, 0.2, 6.0);
      for (let pz = -10; pz > endZ + 8; pz -= 9) {
        const px = (rand() - 0.5) * 2.2;
        const mesh = new THREE.Mesh(plankGeo, woodMat);
        mesh.position.set(px, 0.06, pz);
        worldGroup.add(mesh);
        const col = { minX: px - 1.25, maxX: px + 1.25, minY: -0.09, maxY: 0.18, minZ: pz - 3.0, maxZ: pz + 3.0 };
        logColliders.push(col);
        planks.push({ mesh, collider: col, baseY: 0.06, sinkOffset: 0, creaked: false });
      }
    }
  } else if (diff.biomeIdx === 3) {
    // RUINED SANCTUARY: Stone columns
    const colGeo = new THREE.CylinderGeometry(0.52, 0.62, 7.2, 8);
    const colCount = 34;
    const colInst = new THREE.InstancedMesh(colGeo, rockMat, colCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < colCount; i++) {
      const cx = i < 12 ? (rand() - 0.5) * 5.2 : (i % 2 === 0 ? -1 : 1) * (4.5 + rand() * 5);
      const cz = -8 - rand() * (len - 14);
      const cy = getLevelFloorHeight(levelNum, cx, cz);
      d.position.set(cx, cy + 3.3, cz);
      d.rotation.set((rand() - 0.5) * 0.12, i, (rand() - 0.5) * 0.12);
      d.scale.setScalar(0.85 + rand() * 0.35);
      d.updateMatrix();
      colInst.setMatrixAt(i, d.matrix);
      trunkColliders.push({ x: cx, z: cz, radius: 0.55, topY: cy + 7 });
    }
    worldGroup.add(colInst);
  } else {
    // MEMORY VOID: Floating surreal trees + Fake cold orb
    const t = new ProcTree({ seed: 262 + levelNum, segments: 6, levels: 3 });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(ProcTree.flattenArray(t.verts), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(ProcTree.flattenArray(t.UV), 2));
    g.setIndex(ProcTree.flattenArray(t.faces));
    g.computeVertexNormals();
    const inst = new THREE.InstancedMesh(g, woodMat, 16);
    const d = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      d.position.set(side * (6.2 + rand() * 6), -0.5 + rand() * 3.5, -8 - rand() * (len - 14));
      d.rotation.set((rand() - 0.5) * 0.3, i, (rand() - 0.5) * 0.3);
      d.scale.setScalar(0.9 + rand() * 0.5);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    }
    worldGroup.add(inst);
  }

  // 3. Parkour Obstacles (Logs / Rock Ridges / Low Duck Arches scaling with level)
  for (let i = 0; i < diff.obstacleCount; i++) {
    const oz = -14 - ((len - 26) / diff.obstacleCount) * i - rand() * 4;
    const isDuck = i % 2 === 1;
    const gy = getLevelFloorHeight(levelNum, 0, oz);
    if (isDuck) {
      const y = gy + 1.85;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 9.5, 8), diff.biomeIdx === 0 ? barkMat : rockMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, y, oz);
      worldGroup.add(bar);
      logColliders.push({ minX: -4.75, maxX: 4.75, minY: y - 0.45, maxY: y + 0.45, minZ: oz - 0.45, maxZ: oz + 0.45 });
    } else {
      const y = gy + 0.42;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 9.0, 8), diff.biomeIdx === 0 ? barkMat : rockMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, y, oz);
      worldGroup.add(bar);
      logColliders.push({ minX: -4.5, maxX: 4.5, minY: y - 0.45, maxY: y + 0.45, minZ: oz - 0.45, maxZ: oz + 0.45 });
    }
  }

  // Smooth natural stones along floor
  const rockGeo = createOrganicRockGeo(0.52);
  const rockCount = 55;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const rd = new THREE.Object3D();
  for (let i = 0; i < rockCount; i++) {
    const rx = (rand() - 0.5) * 9.0;
    const rz = 4 - rand() * len;
    rd.position.set(rx, getLevelFloorHeight(levelNum, rx, rz) + 0.08, rz);
    rd.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    rd.scale.setScalar(0.35 + rand() * 0.75);
    rd.updateMatrix();
    rockInst.setMatrixAt(i, rd.matrix);
  }
  worldGroup.add(rockInst);

  // 4. Mid-Level Checkpoints (2 to 3 glowing stone cairns per level!)
  const checkpoints = [];
  const cpCount = len > 160 ? 3 : 2;
  const cpGeo = new THREE.OctahedronGeometry(0.42, 0);
  for (let c = 1; c <= cpCount; c++) {
    const cz = -Math.round((len / (cpCount + 1)) * c);
    const cy = getLevelFloorHeight(levelNum, 0, cz);
    const mat = new THREE.MeshStandardMaterial({ color: 0x666666, emissive: 0x222222, roughness: 0.4 });
    const mesh = new THREE.Mesh(cpGeo, mat);
    mesh.position.set(0, cy + 0.9, cz);
    worldGroup.add(mesh);
    checkpoints.push({ pos: new THREE.Vector3(0, cy, cz), mesh, activated: false });
  }

  // 5. Bats (Cave & late Void)
  if (diff.batCount > 0) {
    const batBodyGeo = new THREE.SphereGeometry(0.11, 7, 7);
    const wingVerts = new Float32Array([0, 0, 0.08, 0.46, 0.08, -0.02, 0.18, 0, -0.14, 0, 0, 0.08, 0.18, 0, -0.14, 0, 0, -0.1]);
    const batWingGeo = new THREE.BufferGeometry();
    batWingGeo.setAttribute('position', new THREE.BufferAttribute(wingVerts, 3));
    batWingGeo.computeVertexNormals();
    const batMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.6, side: THREE.DoubleSide });

    for (let i = 0; i < diff.batCount; i++) {
      const bz = -24 - ((len - 36) / diff.batCount) * i;
      const bx = (rand() - 0.5) * 4.5;
      const by = 4.2 + rand() * 1.1;
      const batGroup = new THREE.Group();
      batGroup.position.set(bx, by, bz);
      batGroup.add(new THREE.Mesh(batBodyGeo, batMat));
      const leftWing = new THREE.Mesh(batWingGeo, batMat);
      leftWing.rotation.y = Math.PI;
      const rightWing = new THREE.Mesh(batWingGeo, batMat);
      batGroup.add(leftWing, rightWing);
      worldGroup.add(batGroup);
      bats.push({
        group: batGroup,
        leftWing,
        rightWing,
        homePos: new THREE.Vector3(bx, by, bz),
        active: false,
        passed: false,
        phase: i * 1.1,
        speed: 7.5 + diff.t * 3.5,
      });
    }
  }

  // 6. Shadow Stalker (Sanctuary & Void)
  if (diff.hasStalker) {
    const stalkerGroup = new THREE.Group();
    const sMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.9 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xd0d0d0 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 2.5, 8), sMat);
    body.position.y = 1.25;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), sMat);
    head.position.y = 2.7;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), eyeMat);
    eyeL.position.set(-0.08, 2.74, 0.23);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), eyeMat);
    eyeR.position.set(0.08, 2.74, 0.23);
    stalkerGroup.add(body, head, eyeL, eyeR);
    stalkerGroup.position.set(0, getLevelFloorHeight(levelNum, 0, 14), 14);
    worldGroup.add(stalkerGroup);
    stalker = { group: stalkerGroup, pos: stalkerGroup.position, frozen: false, speed: diff.stalkerSpeed };
  }

  // 7. Fake Cold Orb (Memory Void)
  if (diff.hasFakeOrb) {
    const fOrb = new THREE.Group();
    fOrb.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshBasicMaterial({ color: 0xaad4ff })));
    const fSp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, color: 0x88bbff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    fSp.scale.set(1.4, 1.4, 1);
    fOrb.add(fSp);
    fOrb.add(new THREE.PointLight(0x88bbff, 14.0, 14, 1.5));
    fOrb.position.set(2.5, 2.0, -32);
    worldGroup.add(fOrb);
    fakeOrb = { group: fOrb, pos: fOrb.position };
  }

  // 8. Exit Portal Beacon
  const goalY = getLevelFloorHeight(levelNum, 0, endZ);
  const exitBeacon = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  exitBeacon.position.set(0, goalY + 2.2, endZ);
  worldGroup.add(exitBeacon);

  // 9. Mist
  const { mistUniforms, mistMat } = createMistShaderMat();
  const mistSprites = [];
  const mistGeo = new THREE.PlaneGeometry(11, 5);
  for (let i = 0; i < 22; i++) {
    const sp = new THREE.Mesh(mistGeo, mistMat);
    const mx = (rand() - 0.5) * 14;
    const mz = 4 - (len / 22) * i;
    sp.position.set(mx, getLevelFloorHeight(levelNum, mx, mz) + 1.1, mz);
    worldGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.28, phase: i });
  }

  // 10. Light Path & Story Captions
  const lightPath = [];
  for (let z = -4; z >= endZ; z -= 14) {
    const lx = (rand() - 0.5) * 1.8;
    lightPath.push(new THREE.Vector3(lx, getLevelFloorHeight(levelNum, lx, z) + 2.0, z));
  }
  lightPath.push(new THREE.Vector3(0, goalY + 2.0, endZ));

  const storyBeats = [
    { z: 0, text: `Level ${levelNum}: ${diff.biomeName}. Keep moving with the light.`, triggered: false },
  ];
  if (diff.batCount > 0) {
    storyBeats.push({ z: -20, text: 'Bats ahead! Hold [F] or Right-Click to cover your face!', triggered: false });
  }
  if (diff.hasStalker) {
    storyBeats.push({ z: -18, text: 'Something is stalking behind me... keep the light between us!', triggered: false });
  }

  return {
    worldGroup,
    diff,
    trunkColliders,
    logColliders,
    planks,
    waterLevel: -0.22,
    isMine: diff.biomeIdx === 2,
    isCave: diff.biomeIdx === 1 || diff.biomeIdx === 2,
    isVoid: diff.biomeIdx === 4,
    checkpoints,
    bats,
    stalker,
    fakeOrb,
    grassUniforms,
    mistUniforms,
    mistSprites,
    watchers: [],
    lightPath,
    storyBeats,
    spawn: new THREE.Vector3(0, getLevelFloorHeight(levelNum, 0, 4) + 0.1, 4),
    goal: new THREE.Vector3(0, goalY + 1.0, endZ),
  };
}
