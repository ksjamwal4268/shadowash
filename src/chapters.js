import * as THREE from 'three';
import { ProcTree } from './proctree.js';
import {
  createBarkTextures,
  createStoneTexture,
  createWoodPlankTextures,
  createGlowTexture,
} from './textures.js';

// Zero-leak GPU memory disposer between chapters (per Sludge Gap Hunter audit)
export function disposeWorld(worldGroup) {
  if (!worldGroup) return;
  const disposedMats = new Set();
  const disposedGeos = new Set();
  worldGroup.traverse((obj) => {
    if (obj.geometry && !disposedGeos.has(obj.geometry)) {
      disposedGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          if (m.map) m.map.dispose();
          if (m.normalMap) m.normalMap.dispose();
          m.dispose();
        }
      }
    }
  });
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
        gl_FragColor = vec4(0.14, 0.16, 0.2, alpha);
      }
    `,
  });
  return { mistUniforms, mistMat };
}

// ============================================================================
// CHAPTER III — THE FLOODED MINE
// ============================================================================
export function getMineFloorHeight(x, z) {
  return -0.55 + Math.sin(z * 0.07) * 0.18 + Math.cos(x * 0.3) * 0.1;
}

export function buildMineWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const stoneTex = createStoneTexture();
  stoneTex.repeat.set(8, 26);
  const woodMaps = createWoodPlankTextures();

  const wallMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x3b3e44,
    roughness: 0.85,
    side: THREE.BackSide,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x2f3238,
    roughness: 0.78,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    normalMap: woodMaps.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: 0x6b645c,
    roughness: 0.88,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x282a2e,
    roughness: 0.45,
    metalness: 0.75,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e12,
    roughness: 0.06,
    metalness: 0.82,
    transparent: true,
    opacity: 0.88,
  });

  // Mine floor & dark tunnel
  const floorGeo = new THREE.PlaneGeometry(14, 155, 14, 60);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const vz = fp.getZ(i) - 68;
    fp.setZ(i, vz);
    fp.setY(i, getMineFloorHeight(fp.getX(i), vz));
  }
  floorGeo.computeVertexNormals();
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  worldGroup.add(floorMesh);

  const tunnelGeo = new THREE.CylinderGeometry(6.2, 6.2, 158, 12, 48, true);
  tunnelGeo.rotateX(Math.PI / 2);
  const tp = tunnelGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const vx = tp.getX(i);
    const vy = tp.getY(i);
    const vz = tp.getZ(i) - 68;
    const n = Math.sin(vz * 0.2 + vx * 0.5) * 0.45;
    tp.setX(i, vx + n);
    tp.setY(i, vy + 2.1);
    tp.setZ(i, vz);
  }
  tunnelGeo.computeVertexNormals();
  const tunnelMesh = new THREE.Mesh(tunnelGeo, wallMat);
  tunnelMesh.receiveShadow = true;
  worldGroup.add(tunnelMesh);

  // Glossy black floodwater plane at y = -0.22
  const waterLevel = -0.22;
  const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 154), waterMat);
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.set(0, waterLevel, -68);
  waterPlane.receiveShadow = true;
  worldGroup.add(waterPlane);

  // Rotting timber support arches & hanging chains
  const beamGeo = new THREE.BoxGeometry(0.45, 5.2, 0.45);
  const topBeamGeo = new THREE.BoxGeometry(8.2, 0.45, 0.45);
  const chainGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 5);
  const beamCount = 16;
  const leftBeams = new THREE.InstancedMesh(beamGeo, woodMat, beamCount);
  const rightBeams = new THREE.InstancedMesh(beamGeo, woodMat, beamCount);
  const topBeams = new THREE.InstancedMesh(topBeamGeo, woodMat, beamCount);
  const chains = new THREE.InstancedMesh(chainGeo, ironMat, beamCount);
  leftBeams.castShadow = true;
  rightBeams.castShadow = true;

  const trunkColliders = [];
  const logColliders = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < beamCount; i++) {
    const bz = -4 - i * 9;
    dummy.position.set(-3.8, 1.8, bz);
    dummy.rotation.set(0, 0, -0.06);
    dummy.updateMatrix();
    leftBeams.setMatrixAt(i, dummy.matrix);

    dummy.position.set(3.8, 1.8, bz);
    dummy.rotation.set(0, 0, 0.06);
    dummy.updateMatrix();
    rightBeams.setMatrixAt(i, dummy.matrix);

    dummy.position.set(0, 4.3, bz);
    dummy.rotation.set(0, 0, (Math.random() - 0.5) * 0.05);
    dummy.updateMatrix();
    topBeams.setMatrixAt(i, dummy.matrix);

    dummy.position.set((Math.random() - 0.5) * 4.5, 3.1, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    chains.setMatrixAt(i, dummy.matrix);

    trunkColliders.push({ x: -3.8, z: bz, radius: 0.35, topY: 4.5 });
    trunkColliders.push({ x: 3.8, z: bz, radius: 0.35, topY: 4.5 });
  }
  worldGroup.add(leftBeams, rightBeams, topBeams, chains);

  // Creaking, sinking wooden planks over the black water
  const planks = [];
  const plankGeo = new THREE.BoxGeometry(2.6, 0.2, 6.2);
  const plankZones = [-10, -18, -28, -38, -48, -58, -70, -80, -90, -102, -112, -124];
  plankZones.forEach((pz, idx) => {
    const px = idx % 2 === 0 ? -0.9 : 0.9;
    const baseY = 0.06;
    const mesh = new THREE.Mesh(plankGeo, woodMat);
    mesh.position.set(px, baseY, pz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    worldGroup.add(mesh);

    const collider = {
      minX: px - 1.3,
      maxX: px + 1.3,
      minY: baseY - 0.15,
      maxY: baseY + 0.12,
      minZ: pz - 3.1,
      maxZ: pz + 3.1,
    };
    logColliders.push(collider);
    planks.push({ mesh, collider, baseY, sinkOffset: 0, steppedAt: -1, creaked: false });
  });

  // Low collapsed mine beams to duck under
  [-23, -64, -107].forEach((az) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.7, 0.8), woodMat);
    beam.position.set(0, 1.55, az);
    beam.rotation.z = 0.06;
    beam.castShadow = true;
    worldGroup.add(beam);
    logColliders.push({
      minX: -4.1, maxX: 4.1, minY: 1.15, maxY: 1.9, minZ: az - 0.4, maxZ: az + 0.4,
    });
  });

  const { mistUniforms, mistMat } = createMistShaderMat();
  const mistSprites = [];
  const mistGeo = new THREE.PlaneGeometry(10, 4.5);
  for (let i = 0; i < 20; i++) {
    const sp = new THREE.Mesh(mistGeo, mistMat);
    const mx = (Math.random() - 0.5) * 7;
    sp.position.set(mx, 0.9, 2 - i * 7);
    worldGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.25, phase: i });
  }

  const lightPath = [
    [0, -4], [-0.9, -12], [0.9, -20], [0, -28], [0.9, -38], [-0.9, -48],
    [0.9, -58], [0, -68], [0.9, -80], [-0.9, -90], [0.9, -102], [-0.9, -112], [0, -124], [0, -136],
  ].map(([lx, lz]) => new THREE.Vector3(lx, (lz === -23 || lz === -64 || lz === -107 ? 0.95 : 1.95), lz));

  const storyBeats = [
    { z: 0, text: 'An old flooded mine... that black water is freezing.', triggered: false },
    { z: -15, text: 'The planks are rotting—don\'t stand on them too long!', triggered: false },
    { z: -55, text: 'If I fall in the water, it\'ll slow me down. Keep moving.', triggered: false },
    { z: -100, text: 'I can hear something echoing up ahead...', triggered: false },
  ];

  return {
    worldGroup,
    trunkColliders,
    logColliders,
    planks,
    waterLevel,
    mistUniforms,
    mistSprites,
    watchers: [],
    bats: [],
    isCave: true,
    isMine: true,
    lightPath,
    storyBeats,
    spawn: new THREE.Vector3(0, 0.2, 4),
    goal: new THREE.Vector3(0, 0.2, -136),
  };
}

// ============================================================================
// CHAPTER IV — THE RUINED SANCTUARY (Shadow Stalker)
// ============================================================================
export function getRuinFloorHeight(x, z) {
  return Math.sin(z * 0.05) * 0.3 + Math.cos(x * 0.14) * 0.15;
}

export function buildSanctuaryWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const stoneTex = createStoneTexture();
  stoneTex.repeat.set(14, 30);
  const barkMaps = createBarkTextures();

  const floorMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x52555a, roughness: 0.85 });
  const pillarMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x6c7076, roughness: 0.82 });
  const rootMat = new THREE.MeshStandardMaterial({ map: barkMaps.map, normalMap: barkMaps.normalMap, color: 0x45423e, roughness: 0.9 });

  const floorGeo = new THREE.PlaneGeometry(54, 165, 24, 68);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const vz = fp.getZ(i) - 70;
    fp.setZ(i, vz);
    fp.setY(i, getRuinFloorHeight(fp.getX(i), vz));
  }
  floorGeo.computeVertexNormals();
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  worldGroup.add(floorMesh);

  const trunkColliders = [];
  const logColliders = [];

  // Cracked stone ruin columns
  const colGeo = new THREE.CylinderGeometry(0.55, 0.65, 7.5, 8);
  const colCount = 36;
  const colInst = new THREE.InstancedMesh(colGeo, pillarMat, colCount);
  colInst.castShadow = true;
  colInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < colCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const cx = i < 12 ? (Math.random() - 0.5) * 6 : side * (4.5 + Math.random() * 6);
    const cz = -8 - i * 3.8;
    const cy = getRuinFloorHeight(cx, cz);
    dummy.position.set(cx, cy + 3.4, cz);
    dummy.rotation.set((Math.random() - 0.5) * 0.12, i, (Math.random() - 0.5) * 0.12);
    dummy.scale.setScalar(0.85 + Math.random() * 0.4);
    dummy.updateMatrix();
    colInst.setMatrixAt(i, dummy.matrix);
    trunkColliders.push({ x: cx, z: cz, radius: 0.58, topY: cy + 7 });
  }
  worldGroup.add(colInst);

  // Fallen stone lintels to jump over or duck under
  [-28, -68, -104].forEach((lz, idx) => {
    const isArch = idx === 1;
    const ly = getRuinFloorHeight(0, lz) + (isArch ? 1.85 : 0.45);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.85, 1.3), pillarMat);
    lintel.position.set(0, ly, lz);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    worldGroup.add(lintel);
    logColliders.push({
      minX: -3.75, maxX: 3.75, minY: ly - 0.42, maxY: ly + 0.42, minZ: lz - 0.65, maxZ: lz + 0.65,
    });
  });

  // The Shadow Stalker (hunts from behind in the dark, freezes when orb light hits it!)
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
  stalkerGroup.position.set(0, getRuinFloorHeight(0, 14), 14);
  worldGroup.add(stalkerGroup);

  const { mistUniforms, mistMat } = createMistShaderMat();
  const mistSprites = [];
  const mistGeo = new THREE.PlaneGeometry(11, 5);
  for (let i = 0; i < 28; i++) {
    const sp = new THREE.Mesh(mistGeo, mistMat);
    const mx = (Math.random() - 0.5) * 16;
    const mz = 4 - i * 5;
    sp.position.set(mx, getRuinFloorHeight(mx, mz) + 1.1, mz);
    worldGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.3, phase: i });
  }

  const lightPath = [
    [0, -4], [0, -18], [0, -28], [0, -45], [0, -68], [0, -88], [0, -104], [0, -124], [0, -138],
  ].map(([lx, lz]) => new THREE.Vector3(lx, getRuinFloorHeight(lx, lz) + (lz === -68 ? 0.95 : 2.1), lz));

  const storyBeats = [
    { z: 0, text: 'Broken pillars... something else is down here with me.', triggered: false },
    { z: -20, text: 'I hear footsteps behind me! It stops when the light is near it...', triggered: false },
    { z: -60, text: 'Don\'t let it catch up! Keep moving with the light!', triggered: false },
    { z: -115, text: 'Just ahead—there\'s a rift in the dark!', triggered: false },
  ];

  return {
    worldGroup,
    trunkColliders,
    logColliders,
    stalker: { group: stalkerGroup, pos: stalkerGroup.position, frozen: false },
    mistUniforms,
    mistSprites,
    watchers: [],
    bats: [],
    isCave: false,
    lightPath,
    storyBeats,
    spawn: new THREE.Vector3(0, getRuinFloorHeight(0, 4), 4),
    goal: new THREE.Vector3(0, getRuinFloorHeight(0, -138), -138),
  };
}

// ============================================================================
// CHAPTER V — THE MEMORY VOID (Dual-Orb Deception & Doorway Finale)
// ============================================================================
export function getVoidFloorHeight(x, z) {
  return Math.sin(z * 0.06) * 0.25;
}

export function buildMemoryVoidWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const stoneTex = createStoneTexture();
  const woodMaps = createWoodPlankTextures();
  const glowTex = createGlowTexture();

  const pathMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x5c6066, roughness: 0.8 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodMaps.map, normalMap: woodMaps.normalMap, color: 0x807a72, roughness: 0.85 });

  // Surreal narrow stone path through the void
  const pathGeo = new THREE.PlaneGeometry(9, 145, 8, 56);
  pathGeo.rotateX(-Math.PI / 2);
  const pp = pathGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const vz = pp.getZ(i) - 62;
    pp.setZ(i, vz);
    pp.setY(i, getVoidFloorHeight(pp.getX(i), vz));
  }
  pathGeo.computeVertexNormals();
  const pathMesh = new THREE.Mesh(pathGeo, pathMat);
  pathMesh.receiveShadow = true;
  worldGroup.add(pathMesh);

  // Floating surreal memory fragments (trees & rocks drifting in the void)
  const tree = new ProcTree({ seed: 262, segments: 6, levels: 3 });
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.Float32BufferAttribute(ProcTree.flattenArray(tree.verts), 3));
  tGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ProcTree.flattenArray(tree.UV), 2));
  tGeo.setIndex(ProcTree.flattenArray(tree.faces));
  tGeo.computeVertexNormals();
  const treeInst = new THREE.InstancedMesh(tGeo, woodMat, 18);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 18; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    dummy.position.set(side * (6.5 + Math.random() * 7), -1 + Math.random() * 4, -8 - i * 7);
    dummy.rotation.set((Math.random() - 0.5) * 0.3, i, (Math.random() - 0.5) * 0.3);
    dummy.scale.setScalar(0.9 + Math.random() * 0.5);
    dummy.updateMatrix();
    treeInst.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(treeInst);

  // Final Wooden Doorframe standing alone at z = -126
  const doorZ = -126;
  const doorY = getVoidFloorHeight(0, doorZ);
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 0.28), woodMat);
  frameL.position.set(-1.1, doorY + 1.6, doorZ);
  const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 0.28), woodMat);
  frameR.position.set(1.1, doorY + 1.6, doorZ);
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.28, 0.28), woodMat);
  frameTop.position.set(0, doorY + 3.2, doorZ);
  const doorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 3.0),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  doorGlow.position.set(0, doorY + 1.5, doorZ);
  const doorLight = new THREE.PointLight(0xffffff, 4.0, 18, 1.5);
  doorLight.position.set(0, doorY + 1.8, doorZ + 1.0);
  worldGroup.add(frameL, frameR, frameTop, doorGlow, doorLight);

  // Fake Cold Pale-Blue Orb (tries to lure player off the path!)
  const fakeOrb = new THREE.Group();
  fakeOrb.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshBasicMaterial({ color: 0xaad4ff })));
  const fakeSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: 0x88bbff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  fakeSprite.scale.set(1.4, 1.4, 1);
  fakeOrb.add(fakeSprite);
  fakeOrb.add(new THREE.PointLight(0x88bbff, 2.2, 11, 1.8));
  fakeOrb.position.set(2.5, 2.0, -32);
  worldGroup.add(fakeOrb);

  const { mistUniforms, mistMat } = createMistShaderMat();
  const mistSprites = [];
  const mistGeo = new THREE.PlaneGeometry(12, 5);
  for (let i = 0; i < 22; i++) {
    const sp = new THREE.Mesh(mistGeo, mistMat);
    const mx = (Math.random() - 0.5) * 14;
    sp.position.set(mx, 1.0, 2 - i * 6);
    worldGroup.add(sp);
    mistSprites.push({ sprite: sp, baseX: mx, speed: 0.3, phase: i });
  }

  const lightPath = [
    [0, -4], [0, -18], [-1.5, -36], [0, -56], [1.2, -76], [0, -98], [0, -124],
  ].map(([lx, lz]) => new THREE.Vector3(lx, getVoidFloorHeight(lx, lz) + 2.0, lz));

  const storyBeats = [
    { z: 0, text: 'Everything is floating... what is this place?', triggered: false },
    { z: -26, text: 'Wait—there are TWO lights?! That blue one feels freezing cold...', triggered: false },
    { z: -50, text: 'Follow the warm one. The one that burns.', triggered: false },
    { z: -96, text: 'That doorway... I remember why I ran into the woods.', triggered: false },
  ];

  return {
    worldGroup,
    trunkColliders: [],
    logColliders: [],
    fakeOrb: { group: fakeOrb, pos: fakeOrb.position },
    mistUniforms,
    mistSprites,
    watchers: [],
    bats: [],
    isCave: false,
    isVoid: true,
    lightPath,
    storyBeats,
    spawn: new THREE.Vector3(0, getVoidFloorHeight(0, 4), 4),
    goal: new THREE.Vector3(0, doorY + 1.0, doorZ),
  };
}
