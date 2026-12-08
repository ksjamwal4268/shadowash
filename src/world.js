import * as THREE from 'three';
import { ProcTree } from './proctree.js';
import { createBarkTextures, createGroundTextures, createStoneTexture, createGlowTexture } from './textures.js';

// Continuous organic forest height function
export function getTerrainHeight(x, z) {
  const trailWave = Math.sin(z * 0.055) * 0.45 + Math.cos(z * 0.12 + x * 0.08) * 0.22;
  const sideDist = Math.max(0, Math.abs(x) - 8.5);
  const bankRise = Math.min(7.5, sideDist * sideDist * 0.045);
  return trailWave + bankRise;
}

// Smooth, natural forest boulders (no spiky/pin vertices)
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

// Convert proctree.js output into Three.js BufferGeometries (trunk+branches & twig clusters)
function buildProcTreeGeometries(config) {
  const tree = new ProcTree(config);

  const trunkGeo = new THREE.BufferGeometry();
  trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(ProcTree.flattenArray(tree.verts), 3));
  trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ProcTree.flattenArray(tree.UV), 2));
  trunkGeo.setIndex(ProcTree.flattenArray(tree.faces));
  trunkGeo.computeVertexNormals();

  let twigGeo = null;
  if (tree.vertsTwig && tree.vertsTwig.length > 0) {
    twigGeo = new THREE.BufferGeometry();
    twigGeo.setAttribute('position', new THREE.Float32BufferAttribute(ProcTree.flattenArray(tree.vertsTwig), 3));
    twigGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ProcTree.flattenArray(tree.uvsTwig), 2));
    twigGeo.setIndex(ProcTree.flattenArray(tree.facesTwig));
    twigGeo.computeVertexNormals();
  }

  return { trunkGeo, twigGeo };
}

export function buildForestWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const barkMaps = createBarkTextures();
  const groundMaps = createGroundTextures();
  const stoneTex = createStoneTexture();
  const glowTex = createGlowTexture();

  const groundMat = new THREE.MeshStandardMaterial({
    map: groundMaps.map,
    normalMap: groundMaps.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    color: 0x626569,
    roughness: 0.94,
    metalness: 0.0,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    color: 0x7c7c7c,
    roughness: 0.88,
    metalness: 0.0,
  });
  const shinyBarkMat = new THREE.MeshStandardMaterial({
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: 0xe6e6e6,
    roughness: 0.28,
    metalness: 0.15,
  });
  const twigMat = new THREE.MeshStandardMaterial({
    color: 0x2a2c2e,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const shinyTwigMat = new THREE.MeshStandardMaterial({
    color: 0x6c7076,
    roughness: 0.45,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x52555a,
    roughness: 0.85,
    metalness: 0.05,
  });

  // GPU Wind + Player-Parting Grass Shader (GrassSystemThreeJS pattern, 1 draw call)
  const grassUniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3() },
  };
  const grassMat = new THREE.MeshLambertMaterial({
    color: 0x4b4f52,
    side: THREE.DoubleSide,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = grassUniforms.uTime;
    shader.uniforms.uPlayerPos = grassUniforms.uPlayerPos;
    shader.vertexShader =
      `
      uniform float uTime;
      uniform vec3 uPlayerPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float hFactor = uv.y * uv.y;
      #ifdef USE_INSTANCING
        vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uTime * 2.1 + instWorld.x * 0.55 + instWorld.z * 0.42) * 0.16;
        float gust = cos(uTime * 0.9 + instWorld.z * 0.18) * 0.08;
        transformed.x += (sway + gust) * hFactor;
        transformed.z += (sway * 0.5) * hFactor;

        vec2 away = instWorld.xz - uPlayerPos.xz;
        float pDist = length(away);
        if (pDist < 1.6 && pDist > 0.001) {
          float push = (1.0 - pDist / 1.6) * 0.55 * hFactor;
          vec2 dir = normalize(away);
          transformed.x += dir.x * push;
          transformed.z += dir.y * push;
        }
      #endif
      `
    );
  };

  // --- 1. Continuous Organic Forest Floor ---
  const terrainGeo = new THREE.PlaneGeometry(76, 185, 40, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i) - 76;
    posAttr.setZ(i, vz);
    posAttr.setY(i, getTerrainHeight(vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, groundMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // --- Colliders ---
  const trunkColliders = [];
  const logColliders = [];

  // --- 2. Natural Fallen Trees ---
  function addNaturalFallenTree(x, z, radius, length, rotY = 0) {
    const y = getTerrainHeight(x, z) + radius * 0.65;
    const logGroup = new THREE.Group();
    logGroup.position.set(x, y, z);
    logGroup.rotation.y = rotY;
    logGroup.rotation.z = (Math.random() - 0.5) * 0.04;

    const trunkGeo = new THREE.CylinderGeometry(radius * 0.68, radius * 1.15, length, 10);
    trunkGeo.rotateZ(Math.PI / 2);
    const fallenTrunk = new THREE.Mesh(trunkGeo, barkMat);
    fallenTrunk.castShadow = true;
    fallenTrunk.receiveShadow = true;
    logGroup.add(fallenTrunk);

    const rootGeo = new THREE.DodecahedronGeometry(radius * 1.4, 1);
    const rootMesh = new THREE.Mesh(rootGeo, barkMat);
    rootMesh.position.set(-length * 0.48, 0.1, 0);
    rootMesh.scale.set(0.6, 1.1, 1.2);
    logGroup.add(rootMesh);

    const stubGeo = new THREE.CylinderGeometry(0.05, radius * 0.32, 2.2, 6);
    const stub1 = new THREE.Mesh(stubGeo, barkMat);
    stub1.position.set(length * 0.15, radius * 0.6, 0.35);
    stub1.rotation.set(0.55, 0.2, -0.5);
    logGroup.add(stub1);

    const stub2 = new THREE.Mesh(stubGeo, barkMat);
    stub2.position.set(-length * 0.18, radius * 0.5, -0.35);
    stub2.rotation.set(-0.6, -0.3, 0.45);
    logGroup.add(stub2);

    worldGroup.add(logGroup);

    logColliders.push({
      minX: x - length / 2,
      maxX: x + length / 2,
      minY: y - radius,
      maxY: y + radius * 0.88,
      minZ: z - radius,
      maxZ: z + radius,
    });
  }

  function addFallenArchTree(x, z, radius, length) {
    const groundY = getTerrainHeight(x, z);
    const y = groundY + 1.58 + radius * 0.55;
    const archGroup = new THREE.Group();
    archGroup.position.set(x, y, z);
    archGroup.rotation.z = 0.04;

    const trunkGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 1.12, length, 10);
    trunkGeo.rotateZ(Math.PI / 2);
    const archTrunk = new THREE.Mesh(trunkGeo, barkMat);
    archTrunk.castShadow = true;
    archTrunk.receiveShadow = true;
    archGroup.add(archTrunk);

    const branchGeo = new THREE.CylinderGeometry(0.05, radius * 0.28, 2.5, 6);
    const b1 = new THREE.Mesh(branchGeo, barkMat);
    b1.position.set(1.6, 0.45, 0.2);
    b1.rotation.set(0.3, 0.2, -0.7);
    archGroup.add(b1);

    const b2 = new THREE.Mesh(branchGeo, barkMat);
    b2.position.set(-2.0, 0.35, -0.25);
    b2.rotation.set(-0.4, 0, 0.65);
    archGroup.add(b2);

    worldGroup.add(archGroup);

    const stumpGeo = new THREE.CylinderGeometry(0.36, 0.62, 2.6, 8);
    [-length * 0.44, length * 0.44].forEach((offsetX) => {
      const stump = new THREE.Mesh(stumpGeo, barkMat);
      stump.position.set(x + offsetX, groundY + 1.15, z);
      stump.rotation.z = offsetX < 0 ? -0.12 : 0.12;
      worldGroup.add(stump);
      trunkColliders.push({ x: x + offsetX, z, radius: 0.48, topY: groundY + 2.5 });
    });

    logColliders.push({
      minX: x - length / 2,
      maxX: x + length / 2,
      minY: y - radius * 0.85,
      maxY: y + radius,
      minZ: z - radius,
      maxZ: z + radius,
    });
  }

  addNaturalFallenTree(0, -18, 0.48, 9.5, 0.08);
  addFallenArchTree(0, -34, 0.52, 10.5);
  addNaturalFallenTree(-0.5, -52, 0.52, 9.5, -0.09);
  addNaturalFallenTree(0.4, -72, 0.5, 10.0, 0.07);
  addFallenArchTree(0, -90, 0.54, 10.5);
  addNaturalFallenTree(0, -110, 0.52, 10.0, -0.06);
  addFallenArchTree(0, -128, 0.52, 10.0);

  // --- 3. Realistic Procedural Branched Trees via proctree.js + InstancedMesh ---
  const tallForestTrees = [];
  const deadTrees = [];
  const diagonalTrees = [];
  const smallTrees = [];
  const shinyTrees = [];

  const trailTreeCoords = [
    [-2.2, -10, 'tall'], [2.4, -13, 'shiny'],
    [-2.8, -25, 'shiny'], [1.9, -28, 'dead'], [0.2, -41, 'small'],
    [-2.4, -44, 'tall'], [2.6, -47, 'shiny'],
    [-1.8, -59, 'dead'], [2.2, -64, 'shiny'], [-0.4, -67, 'small'],
    [-2.6, -79, 'shiny'], [2.4, -83, 'tall'],
    [-1.9, -97, 'dead'], [2.1, -102, 'shiny'], [0.0, -105, 'small'],
    [-2.5, -117, 'tall'], [2.3, -121, 'shiny'],
    [-1.8, -135, 'shiny'], [2.2, -138, 'dead'],
  ];

  for (const [tx, tz, kind] of trailTreeCoords) {
    const ty = getTerrainHeight(tx, tz);
    const scale = kind === 'small' ? (0.5 + Math.random() * 0.25) : (0.95 + Math.random() * 0.35);
    const entry = { x: tx, y: ty, z: tz, s: scale, leanX: (Math.random() - 0.5) * 0.08, leanZ: (Math.random() - 0.5) * 0.08 };
    if (kind === 'shiny') shinyTrees.push(entry);
    else if (kind === 'dead') deadTrees.push(entry);
    else if (kind === 'small') smallTrees.push(entry);
    else tallForestTrees.push(entry);
    trunkColliders.push({ x: tx, z: tz, radius: 0.38 * scale, topY: ty + 9 * scale });
  }

  for (let z = 12; z >= -162; z -= 3.5) {
    for (const side of [-1, 1]) {
      const x1 = side * (5.0 + Math.random() * 4.5);
      const x2 = side * (10.5 + Math.random() * 14.0);
      [x1, x2].forEach((tx) => {
        const tz = z + (Math.random() - 0.5) * 2.4;
        const ty = getTerrainHeight(tx, tz);
        const r = Math.random();
        if (r < 0.16) {
          const s = 0.85 + Math.random() * 0.5;
          const tiltDir = tx < 0 ? 1 : -1;
          diagonalTrees.push({
            x: tx,
            y: ty,
            z: tz,
            s,
            leanX: (Math.random() - 0.5) * 0.22,
            leanZ: tiltDir * (0.4 + Math.random() * 0.35),
          });
          trunkColliders.push({ x: tx, z: tz, radius: 0.36 * s, topY: ty + 6 * s });
        } else if (r < 0.35) {
          const s = 0.42 + Math.random() * 0.26;
          smallTrees.push({ x: tx, y: ty, z: tz, s, leanX: (Math.random() - 0.5) * 0.08, leanZ: (Math.random() - 0.5) * 0.08 });
          trunkColliders.push({ x: tx, z: tz, radius: 0.24 * s, topY: ty + 4 * s });
        } else if (r < 0.55) {
          const s = 0.9 + Math.random() * 0.6;
          deadTrees.push({ x: tx, y: ty, z: tz, s, leanX: (Math.random() - 0.5) * 0.1, leanZ: (Math.random() - 0.5) * 0.1 });
          trunkColliders.push({ x: tx, z: tz, radius: 0.36 * s, topY: ty + 8 * s });
        } else if (r < 0.72) {
          const s = 0.9 + Math.random() * 0.7;
          shinyTrees.push({ x: tx, y: ty, z: tz, s, leanX: (Math.random() - 0.5) * 0.06, leanZ: (Math.random() - 0.5) * 0.06 });
          trunkColliders.push({ x: tx, z: tz, radius: 0.38 * s, topY: ty + 9 * s });
        } else {
          const s = 0.95 + Math.random() * 0.8;
          tallForestTrees.push({ x: tx, y: ty, z: tz, s, leanX: (Math.random() - 0.5) * 0.05, leanZ: (Math.random() - 0.5) * 0.05 });
          trunkColliders.push({ x: tx, z: tz, radius: 0.4 * s, topY: ty + 10 * s });
        }
      });
    }
  }

  for (let i = 0; i < 22; i++) {
    const tx = (Math.random() - 0.5) * 28;
    const tz = -156 - Math.random() * 12;
    const ty = getTerrainHeight(tx, tz);
    const s = 0.95 + Math.random() * 0.7;
    const entry = { x: tx, y: ty, z: tz, s, leanX: 0, leanZ: 0 };
    if (i % 4 === 0) shinyTrees.push(entry);
    else if (i % 3 === 0) deadTrees.push(entry);
    else tallForestTrees.push(entry);
    trunkColliders.push({ x: tx, z: tz, radius: 0.4 * s, topY: ty + 9 * s });
  }

  function instanceProcTrees(list, procConfig, tMat, twMat, includeTwigs = true) {
    if (list.length === 0) return;
    const { trunkGeo, twigGeo } = buildProcTreeGeometries(procConfig);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, tMat, list.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    const twigInst = includeTwigs && twigGeo ? new THREE.InstancedMesh(twigGeo, twMat, list.length) : null;

    const dummy = new THREE.Object3D();
    list.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y - 0.15, tp.z);
      dummy.rotation.set(tp.leanX, idx * 1.47, tp.leanZ);
      dummy.scale.set(tp.s * 1.25, tp.s * 1.25, tp.s * 1.25);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      if (twigInst) twigInst.setMatrixAt(idx, dummy.matrix);
    });

    worldGroup.add(trunkInst);
    if (twigInst) worldGroup.add(twigInst);
  }

  // Generate 5 realistic branched archetypes using proctree.js (levels: 3 for smooth 60 FPS on low-RAM PCs)
  instanceProcTrees(
    tallForestTrees,
    { seed: 262, segments: 6, levels: 3, vMultiplier: 1.8, twigScale: 0.35, initalBranchLength: 0.52, lengthFalloffFactor: 0.84, lengthFalloffPower: 0.7, clumpMax: 0.45, clumpMin: 0.4, branchFactor: 2.35, dropAmount: -0.1, growAmount: 0.25, sweepAmount: 0.01, maxRadius: 0.15, climbRate: 0.38, trunkKink: 0.08, treeSteps: 4, taperRate: 0.94, radiusFalloffRate: 0.72, twistRate: 2.8, trunkLength: 2.4 },
    barkMat,
    twigMat,
    true
  );

  instanceProcTrees(
    shinyTrees,
    { seed: 711, segments: 6, levels: 3, vMultiplier: 1.8, twigScale: 0.32, initalBranchLength: 0.5, lengthFalloffFactor: 0.85, lengthFalloffPower: 0.7, clumpMax: 0.42, clumpMin: 0.38, branchFactor: 2.2, dropAmount: -0.05, growAmount: 0.3, sweepAmount: 0.01, maxRadius: 0.13, climbRate: 0.42, trunkKink: 0.06, treeSteps: 4, taperRate: 0.95, radiusFalloffRate: 0.74, twistRate: 2.4, trunkLength: 2.5 },
    shinyBarkMat,
    shinyTwigMat,
    true
  );

  instanceProcTrees(
    smallTrees,
    { seed: 108, segments: 6, levels: 3, vMultiplier: 1.6, twigScale: 0.38, initalBranchLength: 0.55, lengthFalloffFactor: 0.82, lengthFalloffPower: 0.7, clumpMax: 0.48, clumpMin: 0.4, branchFactor: 2.45, dropAmount: 0.05, growAmount: 0.2, sweepAmount: 0.02, maxRadius: 0.11, climbRate: 0.35, trunkKink: 0.1, treeSteps: 3, taperRate: 0.92, radiusFalloffRate: 0.7, twistRate: 2.6, trunkLength: 1.6 },
    barkMat,
    twigMat,
    true
  );

  instanceProcTrees(
    deadTrees,
    { seed: 419, segments: 6, levels: 3, vMultiplier: 1.5, twigScale: 0.0, initalBranchLength: 0.5, lengthFalloffFactor: 0.84, lengthFalloffPower: 0.72, clumpMax: 0.45, clumpMin: 0.38, branchFactor: 2.3, dropAmount: -0.15, growAmount: 0.22, sweepAmount: 0.02, maxRadius: 0.13, climbRate: 0.4, trunkKink: 0.12, treeSteps: 4, taperRate: 0.92, radiusFalloffRate: 0.7, twistRate: 3.1, trunkLength: 2.3 },
    barkMat,
    twigMat,
    false
  );

  instanceProcTrees(
    diagonalTrees,
    { seed: 531, segments: 6, levels: 3, vMultiplier: 1.5, twigScale: 0.25, initalBranchLength: 0.48, lengthFalloffFactor: 0.84, lengthFalloffPower: 0.7, clumpMax: 0.44, clumpMin: 0.38, branchFactor: 2.35, dropAmount: -0.1, growAmount: 0.2, sweepAmount: 0.02, maxRadius: 0.13, climbRate: 0.38, trunkKink: 0.1, treeSteps: 4, taperRate: 0.93, radiusFalloffRate: 0.71, twistRate: 2.9, trunkLength: 2.2 },
    barkMat,
    twigMat,
    true
  );

  // --- 3b. Natural Crossed Fern & Forest Shrub Fronds (no geometric blobs) ---
  const shrubCount = 280;
  const frondGeo = new THREE.PlaneGeometry(0.95, 0.7, 2, 2);
  frondGeo.translate(0, 0.35, 0);
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const fy = fPos.getY(i) / 0.7;
    // Taper tip & arch naturally outward
    fPos.setX(i, fPos.getX(i) * (1.0 - fy * 0.72));
    fPos.setZ(i, fy * fy * 0.25);
  }
  frondGeo.computeVertexNormals();

  const shrubInst1 = new THREE.InstancedMesh(frondGeo, twigMat, shrubCount);
  const shrubInst2 = new THREE.InstancedMesh(frondGeo, twigMat, shrubCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < shrubCount; i++) {
    const sx = (Math.random() - 0.5) * 32;
    const finalX = Math.abs(sx) < 1.6 ? sx + (sx < 0 ? -1.8 : 1.8) : sx;
    const sz = 10 - Math.random() * 170;
    const sy = getTerrainHeight(finalX, sz);
    const sc = 0.55 + Math.random() * 0.85;
    const ry = Math.random() * Math.PI;
    dummy.position.set(finalX, sy - 0.02, sz);
    dummy.rotation.set(0.28, ry, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    shrubInst1.setMatrixAt(i, dummy.matrix);

    dummy.rotation.set(0.28, ry + Math.PI / 2, 0);
    dummy.updateMatrix();
    shrubInst2.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(shrubInst1, shrubInst2);

  // --- 4. GPU Wind-Swaying & Player-Parting Grass (1,200 tapered blades, 1 draw call, low-RAM) ---
  const grassCount = 1200;
  const bladeGeo = new THREE.PlaneGeometry(0.14, 0.72, 1, 2);
  bladeGeo.translate(0, 0.36, 0);
  // Taper the grass blade width toward the tip
  const gPos = bladeGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const yRatio = gPos.getY(i) / 0.72;
    gPos.setX(i, gPos.getX(i) * (1.0 - yRatio * 0.85));
  }
  bladeGeo.computeVertexNormals();

  const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  for (let i = 0; i < grassCount; i++) {
    const gx = (Math.random() - 0.5) * 32;
    const gz = 10 - Math.random() * 172;
    const gy = getTerrainHeight(gx, gz);
    const gs = 0.6 + Math.random() * 0.95;
    dummy.position.set(gx, gy - 0.03, gz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(gs, gs, gs);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(grassInst);

  // --- 5. Natural Forest Stones, Boulders & Trail Pebbles ---
  const rockGeo = createOrganicRockGeo(0.68);
  const rockCount = 140;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  for (let i = 0; i < rockCount; i++) {
    let rx;
    if (i < 65) {
      // Scattered stones & pebbles along the trail edges and near logs
      rx = (Math.random() - 0.5) * 9.5;
      if (Math.abs(rx) < 0.7) rx += rx < 0 ? -0.9 : 0.9;
    } else {
      const side = i % 2 === 0 ? -1 : 1;
      rx = side * (4.2 + Math.random() * 9.5);
    }
    const rz = 6 - Math.random() * 158;
    const ry = getTerrainHeight(rx, rz);
    dummy.position.set(rx, ry + (i < 65 ? 0.08 : 0.25), rz);
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    const sc = i < 65 ? (0.22 + Math.random() * 0.42) : (0.55 + Math.random() * 1.45);
    dummy.scale.set(sc * 1.25, sc * 0.68, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(rockInst);

  // --- 5b. Cave Mouth Rock Arch at End of Forest (z = -150) ---
  const archRockMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x3b3e42, roughness: 0.9 });
  const pillarGeo = new THREE.DodecahedronGeometry(2.6, 1);
  [[-3.6, -150], [3.6, -150], [0, -151]].forEach(([ax, az], idx) => {
    const m = new THREE.Mesh(pillarGeo, archRockMat);
    const ay = getTerrainHeight(ax, az) + (idx === 2 ? 4.4 : 2.0);
    m.position.set(ax, ay, az);
    m.scale.set(idx === 2 ? 2.2 : 1.0, idx === 2 ? 0.85 : 1.6, 1.3);
    m.receiveShadow = true;
    worldGroup.add(m);
  });

  // --- 6. Animated Volumetric-Style Ground Mist (Custom GLSL Wisps) ---
  const mistUniforms = {
    uTime: { value: 0 },
  };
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
        gl_FragColor = vec4(0.14, 0.16, 0.19, alpha);
      }
    `,
  });

  const mistSprites = [];
  const mistPlaneGeo = new THREE.PlaneGeometry(11, 5.5);
  for (let i = 0; i < 38; i++) {
    const sp = new THREE.Mesh(mistPlaneGeo, mistMat);
    const mx = (Math.random() - 0.5) * 24;
    const mz = 8 - Math.random() * 165;
    const my = getTerrainHeight(mx, mz) + 1.15 + Math.random() * 1.1;
    sp.position.set(mx, my, mz);
    sp.rotation.y = (Math.random() - 0.5) * 0.5;
    worldGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.25 + Math.random() * 0.35, phase: Math.random() * 10 });
  }

  // --- 6b. Falling Leaves & Twigs of Different Sizes ---
  const leafCount = 120;
  const leafGeo = new THREE.PlaneGeometry(0.14, 0.22);
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x6e7074, side: THREE.DoubleSide });
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const fallingLeaves = [];
  for (let i = 0; i < leafCount; i++) {
    fallingLeaves.push({
      x: (Math.random() - 0.5) * 26,
      y: 1 + Math.random() * 11,
      z: 8 - Math.random() * 165,
      scale: 0.5 + Math.random() * 1.25,
      speedY: 0.55 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      spin: 1.2 + Math.random() * 2.2,
    });
  }
  worldGroup.add(leafInst);

  const twigCount = 45;
  const twigGeo = new THREE.CylinderGeometry(0.014, 0.024, 0.45, 5);
  const twigInst = new THREE.InstancedMesh(twigGeo, barkMat, twigCount);
  const fallingTwigs = [];
  for (let i = 0; i < twigCount; i++) {
    fallingTwigs.push({
      x: (Math.random() - 0.5) * 24,
      y: 2 + Math.random() * 10,
      z: 8 - Math.random() * 165,
      scale: 0.55 + Math.random() * 1.35,
      speedY: 1.1 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      spin: 1.5 + Math.random() * 2.5,
    });
  }
  worldGroup.add(twigInst);

  // --- 7. Shadowy Watcher Silhouettes ---
  const watchers = [];
  const watcherSpots = [
    [-5.8, -30],
    [5.6, -68],
    [-5.4, -108],
  ];
  const bodyGeo = new THREE.CylinderGeometry(0.2, 0.32, 2.1, 8);
  const headGeo = new THREE.SphereGeometry(0.24, 8, 8);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.92 });

  for (const [wx, wz] of watcherSpots) {
    const wGroup = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, shadowMat);
    body.position.y = 1.05;
    const head = new THREE.Mesh(headGeo, shadowMat);
    head.position.y = 2.35;
    wGroup.add(body);
    wGroup.add(head);
    wGroup.position.set(wx, getTerrainHeight(wx, wz), wz);
    worldGroup.add(wGroup);
    watchers.push({ mesh: wGroup, vanished: false });
  }

  // --- 8. Flying Ball Path & Psychological Story Beats ---
  const lightPathRaw = [
    [0, -4],
    [0, -12],
    [-1.2, -20],
    [1.0, -28],
    [0, -34],
    [0, -44],
    [-1.0, -53],
    [1.2, -62],
    [0, -72],
    [-1.0, -82],
    [0, -90],
    [1.1, -101],
    [0, -110],
    [-1.0, -120],
    [0, -128],
    [0, -140],
    [0, -148],
  ];

  const lightPath = lightPathRaw.map(([lx, lz]) => {
    const isDuck = lz === -34 || lz === -90 || lz === -128;
    const ly = getTerrainHeight(lx, lz) + (isDuck ? 0.95 : 2.1);
    return new THREE.Vector3(lx, ly, lz);
  });

  const storyBeats = [
    { z: 0, text: 'Wait... where am I? Why is it so cold...', triggered: false },
    { z: -15, text: 'What is that light? Hey—wait for me...', triggered: false },
    { z: -31, text: 'A fallen tree... I gotta get low and slide under.', triggered: false },
    { z: -50, text: 'My chest hurts... I can\'t keep sprinting like this.', triggered: false },
    { z: -70, text: 'Why are some of these trees so pale? Just keep moving.', triggered: false },
    { z: -94, text: 'I swear something was just standing behind that tree...', triggered: false },
    { z: -120, text: 'Don\'t hit the trunks. Don\'t lose that light.', triggered: false },
    { z: -140, text: 'Hold on... I actually know this place.', triggered: false },
  ];

  const goalZ = -148;
  const goal = new THREE.Vector3(0, getTerrainHeight(0, goalZ) + 1.0, goalZ);

  return {
    worldGroup,
    trunkColliders,
    logColliders,
    grassUniforms,
    mistUniforms,
    mistSprites,
    leafInst,
    fallingLeaves,
    twigInst,
    fallingTwigs,
    watchers,
    lightPath,
    storyBeats,
    bats: [],
    isCave: false,
    spawn: new THREE.Vector3(0, getTerrainHeight(0, 4), 4),
    goal,
  };
}

// --- LEVEL 2: THE CAVE (Underground Cavern + Bat Swarms) ---
export function getCaveFloorHeight(x, z) {
  return Math.sin(z * 0.08) * 0.35 + Math.cos(x * 0.25 + z * 0.14) * 0.14;
}

export function buildCaveWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const stoneTex = createStoneTexture();
  stoneTex.repeat.set(10, 26);
  const glowTex = createGlowTexture();

  const caveFloorMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x4b4e54,
    roughness: 0.72,
    metalness: 0.08,
  });
  const caveWallMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x3a3d42,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.BackSide,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x565a60,
    roughness: 0.82,
    metalness: 0.05,
  });

  // 1. Uneven Wet Cave Floor (z = +8 to -150)
  const floorGeo = new THREE.PlaneGeometry(18, 162, 18, 72);
  floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const vx = fPos.getX(i);
    const vz = fPos.getZ(i) - 70;
    fPos.setZ(i, vz);
    fPos.setY(i, getCaveFloorHeight(vx, vz));
  }
  floorGeo.computeVertexNormals();
  const floorMesh = new THREE.Mesh(floorGeo, caveFloorMat);
  floorMesh.receiveShadow = true;
  worldGroup.add(floorMesh);

  // 2. Jagged Organic Rock Cavern Tunnel (Cylinder with displaced vertices)
  const tunnelGeo = new THREE.CylinderGeometry(7.2, 7.2, 164, 16, 60, true);
  tunnelGeo.rotateX(Math.PI / 2);
  const tPos = tunnelGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vy = tPos.getY(i);
    const vz = tPos.getZ(i) - 70;
    const noise = Math.sin(vz * 0.25 + vx * 0.6) * 0.95 + Math.cos(vy * 0.7 + vz * 0.15) * 0.75;
    const angle = Math.atan2(vy, vx);
    tPos.setX(i, vx + Math.cos(angle) * noise);
    tPos.setY(i, vy + 2.4 + Math.sin(angle) * noise * 0.65);
    tPos.setZ(i, vz);
  }
  tunnelGeo.computeVertexNormals();
  const tunnelMesh = new THREE.Mesh(tunnelGeo, caveWallMat);
  tunnelMesh.receiveShadow = true;
  worldGroup.add(tunnelMesh);

  // 3. Cave Obstacles: Fallen Rock Slabs (jump) & Low Stalactite Arches (duck)
  const trunkColliders = [];
  const logColliders = [];

  function addRockBarrier(x, z, w, h, d, isHighArch = false) {
    const gy = getCaveFloorHeight(x, z);
    const y = isHighArch ? gy + 1.55 + h * 0.45 : gy + h * 0.4;
    const geo = new THREE.DodecahedronGeometry(1.0, 1);
    const mesh = new THREE.Mesh(geo, rockMat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w * 0.55, h * 0.6, d * 0.6);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    worldGroup.add(mesh);

    logColliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  }

  addRockBarrier(0, -22, 8.0, 0.9, 1.4, false); // Jump over rock ridge
  addRockBarrier(0, -48, 9.0, 1.4, 1.8, true);  // Duck under low cave overhang
  addRockBarrier(0, -82, 8.0, 0.95, 1.4, false); // Jump over fallen slab
  addRockBarrier(0, -112, 9.0, 1.4, 1.8, true); // Duck under low cave overhang

  // 4. Stalactites (ceiling), Stalagmites (floor) & Scattered Cave Stones
  const spikeGeo = new THREE.ConeGeometry(0.45, 2.6, 6);
  const spikeCount = 90;
  const spikeInst = new THREE.InstancedMesh(spikeGeo, rockMat, spikeCount);
  spikeInst.castShadow = true;
  spikeInst.receiveShadow = true;
  const dummy = new THREE.Object3D();

  for (let i = 0; i < spikeCount; i++) {
    const isCeiling = i % 2 === 0;
    const sx = (Math.random() - 0.5) * 10.5;
    const sz = 4 - Math.random() * 148;
    const sc = 0.5 + Math.random() * 1.1;
    if (isCeiling) {
      dummy.position.set(sx, 6.2 - sc * 0.6, sz);
      dummy.rotation.set(Math.PI, Math.random() * 3, (Math.random() - 0.5) * 0.15);
    } else {
      const fx = Math.abs(sx) < 2.2 ? sx + (sx < 0 ? -2.4 : 2.4) : sx;
      dummy.position.set(fx, getCaveFloorHeight(fx, sz) + sc * 0.7, sz);
      dummy.rotation.set((Math.random() - 0.5) * 0.15, Math.random() * 3, 0);
      if (sc > 0.8) {
        trunkColliders.push({ x: fx, z: sz, radius: 0.42 * sc, topY: 4 });
      }
    }
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    spikeInst.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(spikeInst);

  // Scattered small cave stones
  const stoneGeo = createOrganicRockGeo(0.45);
  const stoneInst = new THREE.InstancedMesh(stoneGeo, rockMat, 95);
  for (let i = 0; i < 95; i++) {
    const rx = (Math.random() - 0.5) * 11;
    const rz = 4 - Math.random() * 145;
    dummy.position.set(rx, getCaveFloorHeight(rx, rz) + 0.06, rz);
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    const sc = 0.25 + Math.random() * 0.65;
    dummy.scale.set(sc * 1.3, sc * 0.6, sc);
    dummy.updateMatrix();
    stoneInst.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(stoneInst);

  // 4b. Glossy Wet Cave Water Puddles (reflect the flying orb & exit light)
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.06,
    metalness: 0.78,
  });
  const puddleCoords = [
    [-1.4, -14, 1.8], [1.6, -29, 2.1], [-0.8, -56, 2.3],
    [1.5, -74, 1.9], [-1.6, -104, 2.2], [0.9, -130, 2.4],
  ];
  for (const [px, pz, pr] of puddleCoords) {
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(pr, 16), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(px, getCaveFloorHeight(px, pz) + 0.05, pz);
    puddle.receiveShadow = true;
    worldGroup.add(puddle);
  }

  // 5. Animated 3D Cave Bats (pointed V-wings + ears, swoop at player's face!)
  const bats = [];
  const batBodyGeo = new THREE.SphereGeometry(0.11, 7, 7);
  // Natural pointed bat wing silhouette
  const wingVerts = new Float32Array([
    0, 0, 0.08,   0.46, 0.08, -0.02,   0.18, 0, -0.14,
    0, 0, 0.08,   0.18, 0, -0.14,      0, 0, -0.1,
  ]);
  const batWingGeo = new THREE.BufferGeometry();
  batWingGeo.setAttribute('position', new THREE.BufferAttribute(wingVerts, 3));
  batWingGeo.computeVertexNormals();
  const batMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.6, side: THREE.DoubleSide });

  const swarmZones = [-32, -34, -36, -64, -67, -69, -71, -96, -98, -101, -103, -124, -126, -128];
  swarmZones.forEach((bz, idx) => {
    const batGroup = new THREE.Group();
    const bx = (Math.random() - 0.5) * 4.5;
    const by = 4.2 + Math.random() * 1.2;
    batGroup.position.set(bx, by, bz);

    const body = new THREE.Mesh(batBodyGeo, batMat);
    body.scale.set(0.8, 0.8, 1.4);
    batGroup.add(body);

    const leftWing = new THREE.Mesh(batWingGeo, batMat);
    leftWing.rotation.y = Math.PI;
    const rightWing = new THREE.Mesh(batWingGeo, batMat);
    batGroup.add(leftWing);
    batGroup.add(rightWing);

    worldGroup.add(batGroup);
    bats.push({
      group: batGroup,
      leftWing,
      rightWing,
      homePos: new THREE.Vector3(bx, by, bz),
      active: false,
      passed: false,
      phase: idx * 1.1,
      speed: 7.5 + Math.random() * 3.0,
    });
  });

  // 6. Mist sprites
  const mistSprites = [];
  const mistMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x1d2026,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
  });
  for (let i = 0; i < 24; i++) {
    const sp = new THREE.Sprite(mistMat);
    const mx = (Math.random() - 0.5) * 8;
    const mz = 4 - Math.random() * 145;
    sp.position.set(mx, getCaveFloorHeight(mx, mz) + 1.0, mz);
    sp.scale.set(6.5, 2.8, 1);
    worldGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.3, phase: i });
  }

  // 6b. Faint Cave Exit Daylight Shaft at z = -142
  const exitLight = new THREE.PointLight(0xdde6f0, 2.8, 18, 1.5);
  exitLight.position.set(0, getCaveFloorHeight(0, -142) + 3.2, -142);
  worldGroup.add(exitLight);

  const exitPortal = new THREE.Mesh(
    new THREE.CircleGeometry(2.8, 16),
    new THREE.MeshBasicMaterial({ color: 0xcfd8e3, transparent: true, opacity: 0.35 })
  );
  exitPortal.position.set(0, getCaveFloorHeight(0, -144) + 2.6, -144);
  worldGroup.add(exitPortal);

  // Empty arrays for leafInst/twigInst compatibility
  const lightPath = [
    [0, -4], [0, -14], [0, -24], [0, -35], [0, -48],
    [0, -64], [0, -82], [0, -98], [0, -112], [0, -126], [0, -140],
  ].map(([lx, lz]) => new THREE.Vector3(lx, getCaveFloorHeight(lx, lz) + (lz === -48 || lz === -112 ? 0.95 : 2.1), lz));

  const storyBeats = [
    { z: 0, text: 'A cave... why did the light come down here?', triggered: false },
    { z: -26, text: 'Wait—did something just move on the ceiling?!', triggered: false },
    { z: -33, text: 'BATS! Hold [F] or Right-Click to cover your face and RUN!', triggered: false },
    { z: -62, text: 'More of them! Cover your face—don\'t stop running!', triggered: false },
    { z: -94, text: 'They\'re everywhere! Keep my arms up!', triggered: false },
    { z: -134, text: 'Wait... is that the end of the tunnel?', triggered: false },
  ];

  return {
    worldGroup,
    trunkColliders,
    logColliders,
    mistSprites,
    watchers: [],
    bats,
    isCave: true,
    lightPath,
    storyBeats,
    spawn: new THREE.Vector3(0, getCaveFloorHeight(0, 4), 4),
    goal: new THREE.Vector3(0, getCaveFloorHeight(0, -140), -140),
  };
}
