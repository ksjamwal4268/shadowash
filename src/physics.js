import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { getArenaHeight } from './arena.js';

/**
 * 3D Rigid-Body Physics Engine (cannon-es) for dynamic props,
 * throwable tactical grenades, and obstacle collisions.
 */
export function createPhysicsWorld(scene, arena, qualityTier = 'high') {
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -22, 0),
  });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.defaultContactMaterial.friction = 0.45;
  world.defaultContactMaterial.restitution = 0.35;

  const dynamicObjects = []; // { mesh, body, radius }
  const grenades = [];       // { mesh, body, light, life, onExplode }

  // Static obstacles from arena log/wall AABB colliders
  for (const c of arena.logColliders || []) {
    const sx = Math.max(0.2, (c.maxX - c.minX) * 0.5);
    const sy = Math.max(0.2, (c.maxY - c.minY) * 0.5);
    const sz = Math.max(0.2, (c.maxZ - c.minZ) * 0.5);
    const body = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Box(new CANNON.Vec3(sx, sy, sz)),
      position: new CANNON.Vec3((c.minX + c.maxX) * 0.5, (c.minY + c.maxY) * 0.5, (c.minZ + c.maxZ) * 0.5),
    });
    world.addBody(body);
  }

  // Static cylinders for tree trunks
  for (const t of arena.trunkColliders || []) {
    const body = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Cylinder(t.r, t.r, 5, 6),
      position: new CANNON.Vec3(t.x, getArenaHeight(t.x, t.z) + 2.5, t.z),
    });
    world.addBody(body);
  }

  // Spawn interactive dynamic props (crates & barrels)
  const propCount = qualityTier === 'low' ? 8 : 18;
  const crateGeo = new THREE.BoxGeometry(0.95, 0.95, 0.95);
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x7a654e, roughness: 0.8, metalness: 0.1 });
  const barrelGeo = new THREE.CylinderGeometry(0.38, 0.38, 1.05, 10);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x993322, roughness: 0.45, metalness: 0.55 });

  for (let i = 0; i < propCount; i++) {
    const angle = i * 2.39996;
    const rad = 8 + (i % 6) * 7.5;
    const px = Math.cos(angle) * rad;
    const pz = Math.sin(angle) * rad;
    const py = getArenaHeight(px, pz) + 0.65;

    const isBarrel = i % 3 === 0;
    const mesh = new THREE.Mesh(isBarrel ? barrelGeo : crateGeo, isBarrel ? barrelMat : crateMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(px, py, pz);
    scene.add(mesh);

    const shape = isBarrel
      ? new CANNON.Cylinder(0.38, 0.38, 1.05, 8)
      : new CANNON.Box(new CANNON.Vec3(0.475, 0.475, 0.475));
    const body = new CANNON.Body({
      mass: isBarrel ? 14 : 18,
      shape,
      position: new CANNON.Vec3(px, py, pz),
      linearDamping: 0.25,
      angularDamping: 0.35,
    });
    world.addBody(body);
    dynamicObjects.push({ mesh, body, radius: 0.55, isBarrel });
  }

  function applyExplosionImpulse(origin, radius = 9, force = 26) {
    for (const obj of dynamicObjects) {
      const dx = obj.body.position.x - origin.x;
      const dy = obj.body.position.y - origin.y + 0.4;
      const dz = obj.body.position.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < radius && dist > 0.01) {
        const strength = (1 - dist / radius) * force;
        obj.body.applyImpulse(
          new CANNON.Vec3((dx / dist) * strength, Math.max(0.35, dy / dist) * strength, (dz / dist) * strength)
        );
      }
    }
  }

  function pushNearbyProps(playerPos, playerVel) {
    for (const obj of dynamicObjects) {
      const dx = obj.body.position.x - playerPos.x;
      const dz = obj.body.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.15 && Math.abs(obj.body.position.y - (playerPos.y + 0.6)) < 1.3 && dist > 0.01) {
        const push = 16;
        obj.body.applyImpulse(
          new CANNON.Vec3((dx / dist) * push + playerVel.x * 0.4, 2.5, (dz / dist) * push + playerVel.z * 0.4)
        );
      }
    }
  }

  function spawnGrenade(origin, dir, onExplode) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffcc55, emissive: 0xff8811, emissiveIntensity: 1.8 })
    );
    mesh.position.copy(origin);
    scene.add(mesh);

    const light = new THREE.PointLight(0xffaa33, 4.0, 9.0, 1.5);
    light.position.copy(origin);
    scene.add(light);

    const body = new CANNON.Body({
      mass: 1.5,
      shape: new CANNON.Sphere(0.16),
      position: new CANNON.Vec3(origin.x, origin.y, origin.z),
      velocity: new CANNON.Vec3(dir.x * 21, dir.y * 21 + 4.5, dir.z * 21),
      linearDamping: 0.12,
    });
    world.addBody(body);
    grenades.push({ mesh, body, light, life: 1.5, onExplode });
  }

  function step(dt) {
    world.step(1 / 60, dt, 3);

    // Terrain height constraint for dynamic props
    for (const obj of dynamicObjects) {
      const groundY = getArenaHeight(obj.body.position.x, obj.body.position.z) + obj.radius;
      if (obj.body.position.y < groundY) {
        obj.body.position.y = groundY;
        if (obj.body.velocity.y < 0) obj.body.velocity.y *= -0.3;
        obj.body.velocity.x *= 0.88;
        obj.body.velocity.z *= 0.88;
      }
      obj.mesh.position.set(obj.body.position.x, obj.body.position.y, obj.body.position.z);
      obj.mesh.quaternion.set(obj.body.quaternion.x, obj.body.quaternion.y, obj.body.quaternion.z, obj.body.quaternion.w);
    }

    // Grenades
    for (let i = grenades.length - 1; i >= 0; i--) {
      const g = grenades[i];
      g.life -= dt;
      const groundY = getArenaHeight(g.body.position.x, g.body.position.z) + 0.16;
      if (g.body.position.y < groundY) {
        g.body.position.y = groundY;
        if (g.body.velocity.y < 0) g.body.velocity.y *= -0.55;
        g.body.velocity.x *= 0.82;
        g.body.velocity.z *= 0.82;
      }
      g.mesh.position.set(g.body.position.x, g.body.position.y, g.body.position.z);
      g.light.position.copy(g.mesh.position);

      if (g.life <= 0) {
        const expPos = g.mesh.position.clone();
        applyExplosionImpulse(expPos, 10, 32);
        if (g.onExplode) g.onExplode(expPos);
        world.removeBody(g.body);
        scene.remove(g.mesh);
        scene.remove(g.light);
        g.mesh.geometry.dispose();
        g.mesh.material.dispose();
        grenades.splice(i, 1);
      }
    }
  }

  return {
    world,
    dynamicObjects,
    step,
    pushNearbyProps,
    applyExplosionImpulse,
    spawnGrenade,
  };
}
