import * as THREE from 'three';
import { buildCombinedArena, getArenaHeight } from './arena.js';
import { sfx } from './audio.js';
import { resolveQualityTier, setupGraphics } from './graphics.js';
import { createPhysicsWorld } from './physics.js';
import { createTaskManager } from './tasks.js';

// --- DOM ---
const canvas = document.getElementById('game-canvas');
const hud = document.getElementById('hud');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const startBtn = document.getElementById('start-btn');
const loginBox = document.getElementById('login-box');
const loginUsernameInput = document.getElementById('login-username');
const loginBtn = document.getElementById('login-btn');
const displayUsernameEl = document.getElementById('display-username');
const switchUserBtn = document.getElementById('switch-user-btn');
const lobbyBox = document.getElementById('lobby-box');
const lobbyError = document.getElementById('lobby-error');
const roomVisibilitySel = document.getElementById('room-visibility');
const createPassRow = document.getElementById('create-pass-row');
const createPassInput = document.getElementById('create-passcode');
const createBtn = document.getElementById('create-btn');
const joinCodeInput = document.getElementById('join-code');
const joinPassInput = document.getElementById('join-passcode');
const joinBtn = document.getElementById('join-btn');
const publicListEl = document.getElementById('public-list');
const refreshRoomsBtn = document.getElementById('refresh-rooms-btn');
const tabBtns = document.querySelectorAll('.tab-btn');
const tabPanes = {
  create: document.getElementById('tab-create'),
  join: document.getElementById('tab-join'),
  public: document.getElementById('tab-public'),
};
const levelBadgeEl = document.getElementById('level-badge');
const statusBadgeEl = document.getElementById('status-badge');
const roleHintEl = document.getElementById('role-hint');
const narrationEl = document.getElementById('narration');
const bloodOverlay = document.getElementById('blood-overlay');
const heatOverlay = document.getElementById('heat-overlay');
const staminaWrap = document.getElementById('stamina-wrap');
const staminaBar = document.getElementById('stamina-bar');
const healthWrap = document.getElementById('health-wrap');
const healthBar = document.getElementById('health-bar');
const mobileControlsEl = document.getElementById('mobile-controls');
const touchLookZone = document.getElementById('touch-look-zone');
const joyBase = document.getElementById('joy-base');
const joyKnob = document.getElementById('joy-knob');
const mobPauseBtn = document.getElementById('mob-pause');
const mobFullBtn = document.getElementById('mob-full');
const mobActionBtn = document.getElementById('mob-action');
const mobJumpBtn = document.getElementById('mob-jump');
const mobSprintBtn = document.getElementById('mob-sprint');
const mobSlideBtn = document.getElementById('mob-slide');
const mobSkillBtn = document.getElementById('mob-skill');
const mobQBtn = document.getElementById('mob-q');
const mobTaskBtn = document.getElementById('mob-task');
const mobGrenadeBtn = document.getElementById('mob-grenade');
const mobCamBtn = document.getElementById('mob-cam');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const hitmarkerEl = document.getElementById('hitmarker');
const ammoBadgeEl = document.getElementById('ammo-badge');

const settingsToggle = document.getElementById('settings-toggle');
const settingsBody = document.getElementById('settings-body');
const optSens = document.getElementById('opt-sens');
const optSensVal = document.getElementById('opt-sens-val');
const optFov = document.getElementById('opt-fov');
const optFovVal = document.getElementById('opt-fov-val');
const optQuality = document.getElementById('opt-quality');
const optInvert = document.getElementById('opt-invert');

const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

// --- Player Options (persisted) ---
const DEFAULTS = { sensitivity: 1.0, fov: 82, quality: 'auto', invertY: false, hudScale: 1.0 };
function loadOptions() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('shadowash_options') || '{}') };
  } catch { return { ...DEFAULTS }; }
}
const options = loadOptions();
function saveOptions() {
  try { localStorage.setItem('shadowash_options', JSON.stringify(options)); } catch {}
}

const qualityTier = resolveQualityTier(options.quality, isTouchDevice);

// --- Renderer & Scene (Quality-Scaled Graphics + Bloom + Shadows) ---
const renderer = new THREE.WebGLRenderer({ canvas, antialias: qualityTier !== 'low', powerPreference: 'high-performance' });

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0e16);
scene.fog = new THREE.FogExp2(0x0a0e16, 0.030);

const camera = new THREE.PerspectiveCamera(options.fov, window.innerWidth / window.innerHeight, 0.1, 245);
camera.rotation.order = 'YXZ';

const hemiLight = new THREE.HemisphereLight(0x8ea4c2, 0x161a22, 0.62);
scene.add(hemiLight);

// Cold moonlit rim light for crisp tree & rock depth + shadows
const moonRim = new THREE.DirectionalLight(0xc8d8f2, 0.72);
moonRim.position.set(35, 60, -40);
scene.add(moonRim);

// Seeker Flashlight (SpotLight attached to camera)
const flashlight = new THREE.SpotLight(0xfff8ee, 44.0, 36.0, Math.PI / 6.0, 0.45, 1.25);
const flashTarget = new THREE.Object3D();
scene.add(flashlight);
scene.add(flashTarget);
flashlight.target = flashTarget;

const gfx = setupGraphics(renderer, scene, camera, moonRim, qualityTier, flashlight);

// Soft close-range night vision
const playerAura = new THREE.PointLight(0xbcc8dc, 2.2, 6.5, 1.5);
scene.add(playerAura);

// --- Combined Compact Arena, 3D Physics & Random Tasks ---
const arena = buildCombinedArena(scene, qualityTier);
const physics = createPhysicsWorld(scene, arena, qualityTier);
const taskMgr = createTaskManager(scene);

// --- Multiplayer State ---
let ws = null;
let myId = null;
let myName = localStorage.getItem('shadowash_name') || '';
if (loginUsernameInput && myName) loginUsernameInput.value = myName;
let myRole = 'seeker'; // 'shadow' | 'seeker'
let currentRoom = '-----';
let shadowHp = 100;
let shadowKills = 0;
let remainingSec = 300;
let blackoutTimer = 0;
let matchOver = false;

const remotePlayers = new Map(); // id -> { group, targetPos, targetYaw, role, flashlightSpot, flashTarget }
const sonarRings = []; // anti-camp visual rings

function createNameplateSprite(name) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(28, 12, 200, 38);
  ctx.fillStyle = '#f2f4f8';
  ctx.fillText(name || 'Player', 128, 39);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.6, 0.4, 1);
  sp.position.y = 2.35;
  return sp;
}

function createRemotePlayerMesh(role, name = '') {
  const group = new THREE.Group();
  const isShadow = role === 'shadow';
  const bodyMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x070709 : 0x262930,
    roughness: isShadow ? 0.9 : 0.72,
    transparent: isShadow,
    opacity: isShadow ? 0.88 : 1.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isShadow ? 0x18181c : 0xdbe0e8,
    roughness: 0.45,
    metalness: 0.2,
  });

  // Animated Legs
  const legGeo = new THREE.CylinderGeometry(0.09, 0.08, 0.75, 6);
  legGeo.translate(0, -0.37, 0);
  const leftLeg = new THREE.Mesh(legGeo, bodyMat);
  leftLeg.position.set(-0.14, 0.75, 0);
  const rightLeg = new THREE.Mesh(legGeo, bodyMat);
  rightLeg.position.set(0.14, 0.75, 0);
  group.add(leftLeg, rightLeg);

  if (isShadow) {
    // Granny / DbD Stalker: Tattered hunched shawl, dorsal spines, rusty blood-tipped cleaver, pale eyes & DbD Red Stain
    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.28, 7), bodyMat);
    torso.position.y = 1.22;
    torso.rotation.x = 0.22;
    const shawl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 0.55, 7), trimMat);
    shawl.position.set(0, 1.56, 0.02);
    shawl.rotation.x = 0.18;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.23, 0), bodyMat);
    head.position.set(0, 1.84, -0.1);

    // Jagged dorsal spines
    for (let s = 0; s < 3; s++) {
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.42, 5), trimMat);
      spine.position.set(0, 1.42 + s * 0.16, 0.24);
      spine.rotation.x = 0.8;
      group.add(spine);
    }

    // Left clawed arm + Right arm holding a rusty blood-stained Granny/Trapper cleaver
    const armGeo = new THREE.CylinderGeometry(0.055, 0.03, 0.88, 5);
    const armL = new THREE.Mesh(armGeo, bodyMat);
    armL.position.set(-0.36, 1.32, -0.18);
    armL.rotation.set(0.65, 0, 0.22);
    const armR = new THREE.Mesh(armGeo, bodyMat);
    armR.position.set(0.36, 1.32, -0.22);
    armR.rotation.set(0.85, 0, -0.15);

    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x6b6f75, roughness: 0.35, metalness: 0.8 });
    const cleaver = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.16), bladeMat);
    cleaver.position.set(0.4, 1.05, -0.56);
    cleaver.rotation.x = 0.45;
    const bloodTip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.14, 0.16), new THREE.MeshBasicMaterial({ color: 0x8a0808 }));
    bloodTip.position.set(0.4, 0.92, -0.62);
    bloodTip.rotation.x = 0.45;

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 6), eyeMat);
    eL.position.set(-0.075, 1.86, -0.29);
    const eR = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 6), eyeMat);
    eR.position.set(0.075, 1.86, -0.29);

    // Dead by Daylight Red Stain (projects crimson glow in front of the killer)
    const redStain = new THREE.PointLight(0xff1818, 3.2, 5.5, 1.6);
    redStain.position.set(0, 0.75, -1.2);
    group.add(torso, shawl, head, armL, armR, cleaver, bloodTip, eL, eR, redStain);
  } else {
    // DbD Survivor / Lantern Warden: Jacket, utility belt, backpack, hunter hat, brass flashlight
    const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.40, 1.02, 8), bodyMat);
    coat.position.y = 1.08;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.33, 0.11, 8), new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.7 }));
    belt.position.y = 0.96;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.2), new THREE.MeshStandardMaterial({ color: 0x333840, roughness: 0.85 }));
    pack.position.set(0, 1.24, 0.28);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 6, 10), trimMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.56;

    // Shoulder pauldrons
    const padGeo = new THREE.SphereGeometry(0.13, 6, 6);
    const padL = new THREE.Mesh(padGeo, trimMat);
    padL.position.set(-0.3, 1.48, 0);
    const padR = new THREE.Mesh(padGeo, trimMat);
    padR.position.set(0.3, 1.48, 0);

    // Head + Wide-brimmed Hunter Hat
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 8), trimMat);
    head.position.y = 1.76;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 10), bodyMat);
    brim.position.y = 1.88;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.26, 8), bodyMat);
    crown.position.y = 2.02;

    // Right Arm + Brass Flashlight Torch
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.55, 6), bodyMat);
    armR.position.set(0.28, 1.32, -0.22);
    armR.rotation.x = Math.PI / 2.2;
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.28, 6), trimMat);
    torch.position.set(0.28, 1.32, -0.5);
    torch.rotation.x = Math.PI / 2;
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff8dd }));
    lens.position.set(0.28, 1.32, -0.64);

    group.add(coat, belt, pack, scarf, padL, padR, head, brim, crown, armR, torch, lens);
  }

  // Never show floating username above the Shadow; only show Seekers' names
  if (name && !isShadow) {
    group.add(createNameplateSprite(name));
  }

  let spot = null;
  let target = null;
  if (!isShadow) {
    spot = new THREE.SpotLight(0xfff8ee, 24.0, 26.0, Math.PI / 6.5, 0.45, 1.3);
    target = new THREE.Object3D();
    scene.add(spot);
    scene.add(target);
    spot.target = target;
  }

  scene.add(group);
  return {
    group,
    role,
    bodyMat,
    leftLeg,
    rightLeg,
    flashlightSpot: spot,
    flashTarget: target,
    targetPos: new THREE.Vector3(),
    targetYaw: 0,
    flashlightOn: true,
    hp: 100,
  };
}

function spawnSonarRing(x, y, z) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.55, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, y + 0.15, z);
  scene.add(ring);
  sonarRings.push({ mesh: ring, life: 1.0 });
}

/**
 * Picks the spawn point farthest from the Shadow (or map center when unknown),
 * sampled on a ring so Seekers never respawn into the Shadow's face.
 */
function pickSafestSpawn(shadowPos) {
  const anchor = shadowPos || new THREE.Vector3(0, 0, 0);
  let best = { x: 0, z: 44, dist: -1 };
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const radius = 38 + (i % 3) * 8;
    const x = Math.max(-58, Math.min(58, anchor.x + Math.cos(angle) * radius));
    const z = Math.max(-58, Math.min(58, anchor.z + Math.sin(angle) * radius));
    const d = Math.hypot(x - anchor.x, z - anchor.z);
    if (d > best.dist) best = { x, z, dist: d };
  }
  return best;
}

// --- Player Physics State ---
const PLAYER_RADIUS = 0.4;
const STAND_HEIGHT = 1.8;
const DUCK_HEIGHT = 1.0;
const STAND_EYE = 1.6;
const DUCK_EYE = 0.85;

const player = {
  pos: new THREE.Vector3(0, 0.2, 22),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  grounded: true,
  coyoteTimer: 0,
  jumpBuffer: 0,
  ducking: false,
  sliding: false,
  slideTimer: 0,
  slideDir: new THREE.Vector3(),
  eyeHeight: STAND_EYE,
  stepTimer: 0,
  stamina: 100,
  exhausted: false,
  health: 100,
  bloodIntensity: 0,
  hitShake: 0,
  strafeRoll: 0,
  flashlightOn: true,
  battery: 100,
  dashCooldown: 0,
  blackoutCooldown: 0,
  strikeCooldown: 0,
  stillTimer: 0,
  burnSendTimer: 0,
};

let isPlaying = false;
let narrationTimer = null;
const keys = new Set();
const touchState = { joyX: 0, joyY: 0, sprint: false, slide: false };

function requestMobileFullscreen() {
  const el = document.documentElement;
  try {
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (!document.webkitFullscreenElement && el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
  } catch {}
}

function toggleMobileFullscreen() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else {
      requestMobileFullscreen();
    }
  } catch {}
}

function enterGamePlay() {
  if (isTouchDevice) {
    isPlaying = true;
    overlay.classList.add('hidden');
    hud.classList.remove('hidden');
    if (mobileControlsEl) mobileControlsEl.classList.remove('hidden');
    requestMobileFullscreen();
  } else {
    canvas.requestPointerLock();
  }
}

function exitToPause() {
  isPlaying = false;
  if (mobileControlsEl) mobileControlsEl.classList.add('hidden');
  if (!matchOver && myId) {
    overlayTitle.textContent = 'SHADOWASH';
    overlaySubtitle.textContent = `ROOM ID: ${currentRoom} · ${myRole.toUpperCase()} (${myName})`;
    startBtn.textContent = 'RESUME';
    startBtn.classList.remove('hidden');
    lobbyBox.classList.add('hidden');
    overlay.classList.remove('hidden');
  }
}

function showNarration(text, duration = 3400) {
  narrationEl.textContent = text;
  narrationEl.classList.remove('hidden');
  requestAnimationFrame(() => narrationEl.classList.add('visible'));
  clearTimeout(narrationTimer);
  narrationTimer = setTimeout(() => narrationEl.classList.remove('visible'), duration);
}

function formatClock(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateBadges() {
  if (levelBadgeEl) levelBadgeEl.textContent = `ROOM: ${currentRoom} · ${myRole.toUpperCase()}`;
  const nodes = taskMgr.getNodes();
  const doneCount = nodes.filter((n) => n.done).length;
  const totalCount = nodes.length || 8;
  if (statusBadgeEl) {
    statusBadgeEl.textContent = `${formatClock(remainingSec)} · TASKS: ${doneCount}/${totalCount} · SHADOW HP: ${Math.round(shadowHp)}% · KILLS: ${shadowKills}/4`;
  }
  if (ammoBadgeEl) {
    if (myRole === 'shadow') {
      ammoBadgeEl.textContent = `SHADOW CLAWS · [${player.tppMode ? 'TPP' : 'FPP'}] · [Q] BLACKOUT`;
    } else {
      ammoBadgeEl.textContent = `UV WARDS: ${player.wards}/${player.maxWards} · [${player.tppMode ? 'TPP' : 'FPP'}]`;
    }
  }
}

function applyTaskState(tasksArr) {
  taskMgr.syncTasks(tasksArr || []);
  updateBadges();
}

function resetLocalPlayer() {
  matchOver = false;
  blackoutTimer = 0;
  player.health = 100;
  player.stamina = 100;
  player.exhausted = false;
  player.bloodIntensity = 0;
  player.hitShake = 0;
  player.battery = 100;
  player.flashlightOn = myRole === 'seeker';
  player.dashCooldown = 0;
  player.blackoutCooldown = 10.0; // 10s initial delay before first Blackout
  player.strikeCooldown = 0;
  player.stillTimer = 0;
  player.wards = 2;
  player.maxWards = 2;
  player.wardRechargeTimer = 0;
  player.bashCooldown = 0;
  player.lastHitAt = 0;
  if (typeof player.tppMode !== 'boolean') player.tppMode = false;
  taskMgr.closeModal();
  bloodOverlay.style.opacity = '0';
  heatOverlay.style.opacity = '0';

  if (myRole === 'shadow') {
    // Shadow gets clear night-vision across the map (Killer Shack, Exit Gates, Hooks, Cave, Seekers)
    scene.fog.density = 0.019;
    hemiLight.intensity = 0.95;
    moonRim.intensity = 0.80;
    playerAura.intensity = 11.5;
    playerAura.distance = 28.0;
    player.pos.set(0, getArenaHeight(0, -76), -76);
    player.yaw = Math.PI;
    roleHintEl.textContent = '[Click] Strike · [E] Sabotage / Dash · [Q] Blackout · [V] TPP/FPP';
    if (mobActionBtn) mobActionBtn.querySelector('.ff-txt').textContent = 'STRIKE';
    if (mobSkillBtn) mobSkillBtn.querySelector('.ff-txt').textContent = 'DASH';
    if (mobTaskBtn) mobTaskBtn.classList.add('hidden');
    if (mobGrenadeBtn) mobGrenadeBtn.classList.add('hidden');
    if (mobQBtn) mobQBtn.classList.remove('hidden');
  } else {
    // Seekers rely on their Flashlight & UV Wards in the tense DbD/Granny fog
    scene.fog.density = 0.030;
    hemiLight.intensity = 0.50;
    moonRim.intensity = 0.65;
    playerAura.intensity = 1.5;
    playerAura.distance = 6.5;
    player.pos.set((Math.random() - 0.5) * 12, getArenaHeight(0, 76), 76);
    player.yaw = 0;
    roleHintEl.textContent = '[Click] Lantern Bash · [E] Task · [F] Flash · [G] UV Ward · [V] TPP/FPP';
    if (mobActionBtn) mobActionBtn.querySelector('.ff-txt').textContent = 'BASH';
    if (mobSkillBtn) mobSkillBtn.querySelector('.ff-txt').textContent = 'FLASH';
    if (mobTaskBtn) mobTaskBtn.classList.remove('hidden');
    if (mobGrenadeBtn) mobGrenadeBtn.classList.remove('hidden');
    if (mobQBtn) mobQBtn.classList.add('hidden');
  }
  player.vel.set(0, 0, 0);
  updateBadges();
}

// --- Lobby & WebSocket Connection ---
function showLobbyError(msg) {
  if (!lobbyError) return;
  lobbyError.textContent = msg;
  lobbyError.classList.remove('hidden');
}

function hideLobbyError() {
  if (lobbyError) lobbyError.classList.add('hidden');
}

function ensureSocket(onOpenAction) {
  if (ws && ws.readyState === 1) {
    onOpenAction();
    return;
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}`);
  ws.onopen = onOpenAction;
  setupSocketHandlers();
}

function setupSocketHandlers() {
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);

    if (msg.type === 'join_error') {
      showLobbyError(msg.message);
      return;
    }

    if (msg.type === 'init') {
      hideLobbyError();
      myId = msg.id;
      myName = msg.name;
      myRole = msg.role;
      currentRoom = msg.room;
      shadowHp = msg.shadowHp;
      shadowKills = msg.shadowKills || 0;
      remainingSec = typeof msg.remainingSec === 'number' ? msg.remainingSec : 300;
      applyTaskState(msg.tasks);
      resetLocalPlayer();

      lobbyBox.classList.add('hidden');
      startBtn.classList.remove('hidden');
      enterGamePlay();

      for (const p of msg.players) {
        if (p.id !== myId && !remotePlayers.has(p.id)) {
          const rp = createRemotePlayerMesh(p.role, p.name);
          rp.group.position.set(p.x, p.y, p.z);
          rp.targetPos.set(p.x, p.y, p.z);
          remotePlayers.set(p.id, rp);
        }
      }
      showNarration(
        myRole === 'shadow'
          ? `Room ${currentRoom} — You are the SHADOW. Hunt 4 Seekers or Sabotage Tasks [E]!`
          : `Room ${currentRoom} — You are a SEEKER. Complete 8 Random Tasks [E] or eliminate the Shadow!`,
        5500
      );
    } else if (msg.type === 'player_join') {
      const p = msg.player;
      if (p.id !== myId && !remotePlayers.has(p.id)) {
        const rp = createRemotePlayerMesh(p.role, p.name);
        rp.group.position.set(p.x, p.y, p.z);
        rp.targetPos.set(p.x, p.y, p.z);
        remotePlayers.set(p.id, rp);
        showNarration(`${p.name} joined as ${p.role.toUpperCase()}.`, 2500);
      }
    } else if (msg.type === 'player_leave') {
      const rp = remotePlayers.get(msg.id);
      if (rp) {
        scene.remove(rp.group);
        if (rp.flashlightSpot) scene.remove(rp.flashlightSpot);
        if (rp.flashTarget) scene.remove(rp.flashTarget);
        remotePlayers.delete(msg.id);
      }
    } else if (msg.type === 'state') {
      const rp = remotePlayers.get(msg.id);
      if (rp) {
        rp.targetPos.set(msg.x, msg.y, msg.z);
        rp.targetYaw = msg.yaw;
        rp.flashlightOn = msg.flashlight;
        rp.hp = msg.hp;
      }
    } else if (msg.type === 'task_update') {
      applyTaskState(msg.tasks);
      if (msg.done) {
        sfx.memory();
        showNarration(`${msg.by || 'Seeker'} completed ${msg.label || 'Task'}!`, 2400);
      } else {
        sfx.fall();
        showNarration(`The Shadow sabotaged ${msg.label || 'a Task'}!`, 2600);
      }
    } else if (msg.type === 'shadow_hp') {
      shadowHp = msg.hp;
      updateBadges();
      if (myRole === 'shadow' && !msg.regen) {
        heatOverlay.style.opacity = '0.82';
        sfx.burn(performance.now());
        showNarration(`BURNING IN THE LIGHT! (${Math.round(shadowHp)}/100 HP)`, 1600);
      }
    } else if (msg.type === 'seeker_hit') {
      if (typeof msg.shadowKills === 'number') {
        shadowKills = msg.shadowKills;
        updateBadges();
      }
      if (msg.attackerId === myId) {
        if (msg.hp <= 0) {
          showNarration(`Eliminated ${msg.targetName || 'Seeker'}!`, 2000);
        } else {
          showNarration(`Hit ${msg.targetName || 'Seeker'}! (${msg.hp}/100 HP left)`, 1800);
        }
      }
      if (msg.targetId === myId) {
        player.health = msg.hp;
        player.lastHitAt = performance.now();
        player.bloodIntensity = 0.9;
        player.hitShake = 0.16;
        sfx.impact();
        if (player.health <= 0) {
          showNarration('You fell! Respawning in 3 seconds...', 3000);
        } else {
          showNarration(`SHADOW HIT YOU! (${msg.hp}/100 HP)`, 2000);
        }
      }
    } else if (msg.type === 'seeker_respawn') {
      if (msg.targetId === myId && !matchOver) {
        player.health = 100;
        // Respawn at a safe spot away from the Shadow instead of a fixed corner.
        const shadowRp = [...remotePlayers.values()].find((rp) => rp.role === 'shadow');
        const spawnPos = pickSafestSpawn(shadowRp ? shadowRp.group.position : null);
        player.pos.set(spawnPos.x, getArenaHeight(spawnPos.x, spawnPos.z), spawnPos.z);
        player.vel.set(0, 0, 0);
        showNarration('Respawned! Find the Shadow or light the Beacons!', 2500);
      }
    } else if (msg.type === 'ability') {
      if (msg.name === 'blackout') {
        blackoutTimer = 5.0;
        sfx.fall();
        showNarration('BLACKOUT! Flashlights failing!', 2600);
      } else if (msg.name === 'pulse') {
        spawnSonarRing(msg.x, msg.y, msg.z);
        sfx.memory();
      }
    } else if (msg.type === 'timer') {
      remainingSec = msg.remainingSec;
      updateBadges();
    } else if (msg.type === 'gameover') {
      matchOver = true;
      isPlaying = false;
      document.exitPointerLock();
      sfx.ending();
      overlayTitle.textContent = msg.winner === 'seekers' ? 'SEEKERS WIN' : 'SHADOW WINS';
      overlaySubtitle.textContent = msg.reason;
      startBtn.textContent = 'PLAY AGAIN';
      startBtn.classList.remove('hidden');
      lobbyBox.classList.add('hidden');
      hud.classList.add('hidden');
      overlay.classList.remove('hidden');
    } else if (msg.type === 'restart') {
      remainingSec = msg.remainingSec || 300;
      shadowHp = typeof msg.shadowHp === 'number' ? msg.shadowHp : 100;
      shadowKills = msg.shadowKills || 0;
      if (Array.isArray(msg.players)) {
        // Update local & remote roles + rebuild remote character meshes for new Shadow!
        for (const p of msg.players) {
          if (p.id === myId) {
            myRole = p.role;
          } else {
            const oldRp = remotePlayers.get(p.id);
            if (oldRp) {
              scene.remove(oldRp.group);
              if (oldRp.flashlightSpot) scene.remove(oldRp.flashlightSpot);
              if (oldRp.flashTarget) scene.remove(oldRp.flashTarget);
              remotePlayers.delete(p.id);
            }
            const newRp = createRemotePlayerMesh(p.role, p.name);
            newRp.group.position.set(p.x, p.y, p.z);
            newRp.targetPos.set(p.x, p.y, p.z);
            remotePlayers.set(p.id, newRp);
          }
        }
      }
      applyTaskState(msg.tasks);
      resetLocalPlayer();
      if (!isPlaying) {
        overlayTitle.textContent = 'NEW ROUND';
        overlaySubtitle.textContent = `ROOM ID: ${currentRoom} · ${myRole.toUpperCase()} (${myName})`;
        startBtn.textContent = 'ENTER ROUND';
      }
      showNarration(
        myRole === 'shadow'
          ? 'NEW ROUND — YOU are the Shadow now!'
          : 'NEW ROUND — You are a Seeker! Find the new Shadow!',
        4000
      );
    }
  };
}

function submitLogin() {
  const val = (loginUsernameInput.value || '').trim().slice(0, 16);
  if (!val) {
    loginUsernameInput.focus();
    return;
  }
  myName = val;
  localStorage.setItem('shadowash_name', myName);
  if (displayUsernameEl) displayUsernameEl.textContent = myName;
  loginBox.classList.add('hidden');
  lobbyBox.classList.remove('hidden');
}

if (loginBtn) {
  loginBtn.addEventListener('click', () => {
    sfx.init();
    submitLogin();
  });
}
if (loginUsernameInput) {
  loginUsernameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      sfx.init();
      submitLogin();
    }
  });
}
if (switchUserBtn) {
  switchUserBtn.addEventListener('click', () => {
    lobbyBox.classList.add('hidden');
    loginBox.classList.remove('hidden');
    if (loginUsernameInput) loginUsernameInput.focus();
  });
}

async function refreshPublicRooms() {
  if (!publicListEl) return;
  publicListEl.textContent = 'Loading...';
  try {
    const res = await fetch('/api/rooms');
    const list = await res.json();
    if (!list.length) {
      publicListEl.textContent = 'No public rooms yet. Create one!';
      return;
    }
    publicListEl.innerHTML = '';
    for (const r of list) {
      const row = document.createElement('div');
      row.className = 'pub-room-row';
      row.innerHTML = `<span><strong>${r.code}</strong> · ${r.players}/${r.max} players</span>`;
      const btn = document.createElement('button');
      btn.textContent = 'JOIN';
      btn.addEventListener('click', () => {
        sfx.init();
        const name = myName || 'Hunter';
        ensureSocket(() => ws.send(JSON.stringify({ type: 'join_room', room: r.code, name, passcode: '' })));
      });
      row.appendChild(btn);
      publicListEl.appendChild(row);
    }
  } catch {
    publicListEl.textContent = 'Could not load rooms.';
  }
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
    Object.entries(tabPanes).forEach(([k, el]) => el.classList.toggle('hidden', k !== target));
    if (target === 'public') refreshPublicRooms();
  });
});

if (roomVisibilitySel) {
  roomVisibilitySel.addEventListener('change', () => {
    createPassRow.classList.toggle('hidden', roomVisibilitySel.value !== 'private');
  });
}

if (createBtn) {
  createBtn.addEventListener('click', () => {
    sfx.init();
    const name = myName || 'Hunter';
    const isPublic = roomVisibilitySel ? roomVisibilitySel.value !== 'private' : true;
    const passcode = isPublic ? '' : (createPassInput ? createPassInput.value : '');
    ensureSocket(() => ws.send(JSON.stringify({ type: 'create_room', name, isPublic, passcode })));
  });
}

// Auto-refresh Public Rooms every 2.5s while viewing the Public tab
setInterval(() => {
  if (tabPanes.public && !tabPanes.public.classList.contains('hidden') && !isPlaying) {
    refreshPublicRooms();
  }
}, 2500);

if (joinBtn) {
  joinBtn.addEventListener('click', () => {
    sfx.init();
    const name = myName || 'Hunter';
    const code = (joinCodeInput.value || '').trim().toUpperCase();
    if (!code) return showLobbyError('Enter a Room ID.');
    ensureSocket(() => ws.send(JSON.stringify({ type: 'join_room', room: code, name, passcode: joinPassInput.value })));
  });
}

if (refreshRoomsBtn) {
  refreshRoomsBtn.addEventListener('click', refreshPublicRooms);
}

// --- Settings UI wiring ---
if (settingsToggle && settingsBody) {
  settingsToggle.addEventListener('click', () => {
    const isHidden = settingsBody.classList.toggle('hidden');
    settingsToggle.textContent = isHidden ? '⚙ SETTINGS' : '✕ CLOSE SETTINGS';
  });
}
function syncSettingsUI() {
  if (optSens) {
    optSens.value = String(options.sensitivity);
    optSensVal.textContent = `${options.sensitivity.toFixed(1)}×`;
  }
  if (optFov) {
    optFov.value = String(options.fov);
    optFovVal.textContent = `${options.fov}°`;
  }
  if (optQuality) optQuality.value = options.quality;
  if (optInvert) optInvert.checked = !!options.invertY;
}
if (optSens) {
  optSens.addEventListener('input', () => {
    options.sensitivity = parseFloat(optSens.value) || 1.0;
    optSensVal.textContent = `${options.sensitivity.toFixed(1)}×`;
    saveOptions();
  });
}
if (optFov) {
  optFov.addEventListener('input', () => {
    options.fov = parseInt(optFov.value, 10) || 82;
    optFovVal.textContent = `${options.fov}°`;
    camera.fov = options.fov;
    camera.updateProjectionMatrix();
    saveOptions();
  });
}
if (optQuality) {
  optQuality.addEventListener('change', () => {
    options.quality = optQuality.value;
    saveOptions();
    showNarration('Graphics quality saved. Reload to apply.', 2600);
  });
}
if (optInvert) {
  optInvert.addEventListener('change', () => {
    options.invertY = optInvert.checked;
    saveOptions();
  });
}
syncSettingsUI();

// --- Collision & Movement ---
function getPlayerBox(pos, height) {
  return {
    minX: pos.x - PLAYER_RADIUS,
    maxX: pos.x + PLAYER_RADIUS,
    minY: pos.y,
    maxY: pos.y + height,
    minZ: pos.z - PLAYER_RADIUS,
    maxZ: pos.z + PLAYER_RADIUS, // was 'height': a real tunneling bug letting you clip into walls sideways
  };
}

function overlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function canStandUp() {
  const box = getPlayerBox(player.pos, STAND_HEIGHT);
  for (const c of arena.logColliders) {
    if (overlaps(box, c)) return false;
  }
  return true;
}

function stepPhysics(dt, now) {
  if (player.health <= 0) return;

  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let moveX = touchState.joyX;
  let moveZ = touchState.joyY;
  if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;

  const wishDir = new THREE.Vector3().addScaledVector(forward, moveZ).addScaledVector(right, moveX);
  const isMoving = wishDir.lengthSq() > 0.01;
  if (isMoving) wishDir.normalize();

  // Parkour Slide
  const wantsDuck = keys.has('KeyC') || keys.has('ControlLeft') || touchState.slide;
  const horizSpd = Math.hypot(player.vel.x, player.vel.z);
  if (wantsDuck && !player.ducking) {
    player.ducking = true;
    if (player.grounded && horizSpd > 5.5 && !player.exhausted) {
      player.sliding = true;
      player.slideTimer = 0.6;
      player.slideDir.set(player.vel.x, 0, player.vel.z).normalize();
      // Boost is capped below sprint speed: slide is for tight corners and low
      // stamina, not a strictly faster alternative to sprinting.
      const boost = Math.min(11.5, Math.max(8.5, horizSpd * 1.15));
      player.vel.x = player.slideDir.x * boost;
      player.vel.z = player.slideDir.z * boost;
      sfx.slide();
    }
  } else if (!wantsDuck && player.ducking && canStandUp()) {
    player.ducking = false;
    player.sliding = false;
  }

  if (player.sliding) {
    player.slideTimer -= dt;
    player.vel.x *= Math.max(0, 1 - 1.5 * dt);
    player.vel.z *= Math.max(0, 1 - 1.5 * dt);
    if (player.slideTimer <= 0) player.sliding = false;
  }

  // Stamina
  const wantsSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sprint) && isMoving && !player.ducking;
  if (wantsSprint && !player.exhausted) {
    player.stamina = Math.max(0, player.stamina - 20 * dt);
    if (player.stamina <= 0) player.exhausted = true;
  } else {
    player.stamina = Math.min(100, player.stamina + (isMoving ? 15 : 26) * dt);
    if (player.exhausted && player.stamina >= 28) player.exhausted = false;
  }

  staminaWrap.classList.toggle('visible', player.stamina < 99);
  staminaBar.style.transform = `scaleX(${(player.stamina / 100).toFixed(3)})`;
  healthWrap.classList.toggle('visible', player.health < 99.5);
  healthBar.style.transform = `scaleX(${(player.health / 100).toFixed(3)})`;

  const inRiver = player.pos.x < -12 && player.pos.y < arena.waterLevel + 0.14;
  const isShadow = myRole === 'shadow';
  const walkSpd = isShadow ? 7.0 : 5.8;
  const sprintSpd = isShadow ? 12.2 : 10.2;
  let maxSpeed = player.ducking ? 4.4 : (player.exhausted ? 3.8 : (wantsSprint ? sprintSpd : walkSpd));
  if (inRiver) maxSpeed *= 0.72;

  if (!player.sliding) {
    const targetVx = wishDir.x * maxSpeed;
    const targetVz = wishDir.z * maxSpeed;
    const accel = (player.grounded ? 55 : 18) * dt;
    const dx = targetVx - player.vel.x;
    const dz = targetVz - player.vel.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= accel) {
      player.vel.x = targetVx;
      player.vel.z = targetVz;
    } else if (dist > 0) {
      player.vel.x += (dx / dist) * accel;
      player.vel.z += (dz / dist) * accel;
    }
  }

  // Jump & Wall-Kick
  if (player.grounded) player.coyoteTimer = 0.14;
  else player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  if (player.jumpBuffer > 0) player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);

  if (player.jumpBuffer > 0) {
    if (player.coyoteTimer > 0 && (!player.ducking || player.sliding)) {
      // Preserve horizontal momentum on jump so slide-jump and run-jump feel fluid.
      const jumpVX = player.vel.x;
      const jumpVZ = player.vel.z;
      player.vel.y = 9.8;
      player.grounded = false;
      player.coyoteTimer = 0;
      player.jumpBuffer = 0;
      player.sliding = false;
      if (canStandUp()) player.ducking = false;
      player.vel.x = jumpVX;
      player.vel.z = jumpVZ;
      sfx.jump();
    } else if (!player.grounded) {
      // Wall-kick: works on trees AND vertical walls, always pushes AWAY from the surface.
      let kicked = false;
      for (const tr of arena.trunkColliders) {
        const d = Math.hypot(player.pos.x - tr.x, player.pos.z - tr.z);
        if (d < tr.radius + PLAYER_RADIUS + 0.55) {
          player.vel.y = 9.2;
          player.vel.x += ((player.pos.x - tr.x) / Math.max(0.01, d)) * 6.5;
          player.vel.z += ((player.pos.z - tr.z) / Math.max(0.01, d)) * 6.5;
          kicked = true;
          break;
        }
      }
      if (!kicked) {
        // Wall-kick off any collider that's tall enough to feel like a wall.
        const kickHeight = player.ducking ? DUCK_HEIGHT : STAND_HEIGHT;
        const kickBox = getPlayerBox(player.pos, kickHeight);
        for (const c of arena.logColliders) {
          const isWall = c.maxY - c.minY >= 1.4;
          if (isWall && overlaps(kickBox, c)) {
            // Find the closest face and push outward from it.
            const pushLeft = kickBox.maxX - c.minX;
            const pushRight = c.maxX - kickBox.minX;
            const pushFront = kickBox.maxZ - c.minZ;
            const pushBack = c.maxZ - kickBox.minZ;
            const minPush = Math.min(pushLeft, pushRight, pushFront, pushBack);
            let kx = 0, kz = 0;
            if (minPush === pushLeft) kx = -10;
            else if (minPush === pushRight) kx = 10;
            else if (minPush === pushFront) kz = -10;
            else kz = 10;
            player.vel.y = 9.4;
            player.vel.x += kx;
            player.vel.z += kz;
            kicked = true;
            break;
          }
        }
      }
      if (kicked) {
        player.jumpBuffer = 0;
        sfx.wallKick();
      }
    }
  }

  player.vel.y -= 25.0 * dt;
  const height = player.ducking ? DUCK_HEIGHT : STAND_HEIGHT;

  // Move X & Z, then resolve Trees/Pillars, then resolve Box Colliders via Minimum Translation Vector (zero teleport!)
  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;

  // Trees & Pillars (circular push-out)
  for (const tr of arena.trunkColliders) {
    const tdx = player.pos.x - tr.x;
    const tdz = player.pos.z - tr.z;
    const minDist = PLAYER_RADIUS + tr.radius;
    const dSq = tdx * tdx + tdz * tdz;
    if (dSq < minDist * minDist && dSq > 0.0001) {
      const d = Math.sqrt(dSq);
      player.pos.x = tr.x + (tdx / d) * minDist;
      player.pos.z = tr.z + (tdz / d) * minDist;
    }
  }

  // House/Castle walls, crates & logs: push out along SMALLEST overlap axis (never teleports to far side!)
  let box = getPlayerBox(player.pos, height);
  for (const c of arena.logColliders) {
    if (overlaps(box, c)) {
      const obsHeight = c.maxY - c.minY;
      // Land on top of low obstacles when falling.
      if (!player.grounded && obsHeight <= 1.2 && c.maxY - player.pos.y <= 0.5 && c.maxY - player.pos.y > 0) {
        player.pos.y = c.maxY;
      } else if (player.pos.y + height - c.minY < 0.22) {
        // Ceiling: head hits the underside of something, stop upward motion.
        player.pos.y = c.minY - height - 0.01;
        if (player.vel.y > 0) player.vel.y = 0;
      } else if (
        player.grounded && player.vel.y <= 0 &&
        c.maxY > player.pos.y && c.maxY - player.pos.y <= 0.42
      ) {
        // Step-up: walk smoothly over curbs, stones and low ledges instead of being
        // blocked by them. Keeps stairs and the bridge walkable while moving.
        player.pos.y = c.maxY;
      } else {
        const pushLeft = box.maxX - c.minX;
        const pushRight = c.maxX - box.minX;
        const pushFront = box.maxZ - c.minZ;
        const pushBack = c.maxZ - box.minZ;
        const minPush = Math.min(pushLeft, pushRight, pushFront, pushBack);

        if (minPush === pushLeft) {
          player.pos.x = c.minX - PLAYER_RADIUS;
          if (player.vel.x > 0) player.vel.x = 0;
        } else if (minPush === pushRight) {
          player.pos.x = c.maxX + PLAYER_RADIUS;
          if (player.vel.x < 0) player.vel.x = 0;
        } else if (minPush === pushFront) {
          player.pos.z = c.minZ - PLAYER_RADIUS;
          if (player.vel.z > 0) player.vel.z = 0;
        } else {
          player.pos.z = c.maxZ + PLAYER_RADIUS;
          if (player.vel.z < 0) player.vel.z = 0;
        }
      }
      box = getPlayerBox(player.pos, height);
    }
  }

  // Arena perimeter (±94m)
  player.pos.x = Math.max(-94, Math.min(94, player.pos.x));
  player.pos.z = Math.max(-94, Math.min(94, player.pos.z));

  // Y + Terrain
  player.grounded = false;
  player.pos.y += player.vel.y * dt;
  const groundY = getArenaHeight(player.pos.x, player.pos.z);
  if (player.pos.y <= groundY) {
    player.pos.y = groundY;
    player.vel.y = 0;
    player.grounded = true;
  }
  box = getPlayerBox(player.pos, height);
  for (const c of arena.logColliders) {
    if (overlaps(box, c) && player.vel.y <= 0 && player.pos.y >= c.maxY - 0.55) {
      player.pos.y = c.maxY;
      player.vel.y = 0;
      player.grounded = true;
    }
  }

  const speed = Math.hypot(player.vel.x, player.vel.z);
  if (player.grounded && speed > 1.5) {
    player.stepTimer -= dt * (speed / 7.5);
    if (player.stepTimer <= 0) {
      if (inRiver) sfx.splash();
      else sfx.step();
      player.stepTimer = 0.4;
    }
  }

  // Cooldowns & Role Abilities
  player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  player.blackoutCooldown = Math.max(0, player.blackoutCooldown - dt);
  player.strikeCooldown = Math.max(0, player.strikeCooldown - dt);

  if (mobQBtn && myRole === 'shadow') {
    const qTxt = mobQBtn.querySelector('.ff-txt');
    if (qTxt) {
      qTxt.textContent = player.blackoutCooldown > 0 ? `${Math.ceil(player.blackoutCooldown)}s` : 'DARK';
    }
    mobQBtn.style.opacity = player.blackoutCooldown > 0 ? '0.45' : '1';
  }

  // Shadow anti-camping pulse
  if (isShadow) {
    if (speed < 0.6) {
      player.stillTimer += dt;
      if (player.stillTimer >= 8.0) {
        player.stillTimer = 0;
        spawnSonarRing(player.pos.x, player.pos.y, player.pos.z);
        if (ws && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'ability', name: 'pulse', x: player.pos.x, y: player.pos.y, z: player.pos.z }));
        }
      }
    } else {
      player.stillTimer = 0;
    }
  }

// Simple segment-vs-AABB occlusion check so flashlight cannot burn through walls!
function hasLineOfSight(from, to) {
  const dir = to.clone().sub(from);
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = from.x + dir.x * t;
    const py = from.y + dir.y * t;
    const pz = from.z + dir.z * t;
    for (const c of arena.logColliders) {
      if (px >= c.minX && px <= c.maxX && py >= c.minY && py <= c.maxY && pz >= c.minZ && pz <= c.maxZ) {
        return false;
      }
    }
  }
  return true;
}

  // Seeker Flashlight Battery + Direct-Beam Burn Check (requires direct aim + clear line of sight!)
  if (!isShadow) {
    if (player.flashlightOn && blackoutTimer <= 0) {
      player.battery = Math.max(0, player.battery - 6.5 * dt);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        showNarration('Flashlight battery empty! Turn it off to recharge.', 2000);
      }
    } else {
      player.battery = Math.min(100, player.battery + 11.0 * dt);
    }
    roleHintEl.textContent = `[Click] Lantern Bash · [E] Task · [F] Flash (${Math.round(player.battery)}%) · [G] UV Ward · [V] TPP/FPP`;
    if (mobSkillBtn) {
      const sTxt = mobSkillBtn.querySelector('.ff-txt');
      if (sTxt) sTxt.textContent = `${Math.round(player.battery)}%`;
    }
    // Recharge UV Ward orbs (1 every 12s, max 2)
    if (player.wards < player.maxWards) {
      player.wardRechargeTimer += dt;
      if (player.wardRechargeTimer >= 12.0) {
        player.wardRechargeTimer = 0;
        player.wards++;
        updateBadges();
      }
    }
    // Seeker out-of-combat health regen (+1.5 HP/s after 7s)
    if (player.health > 0 && player.health < 100 && now - player.lastHitAt >= 7000) {
      player.health = Math.min(100, player.health + 1.5 * dt);
    }
  }
  if (player.bashCooldown > 0) player.bashCooldown = Math.max(0, player.bashCooldown - dt);

  if (!isShadow && player.flashlightOn && player.battery > 0 && blackoutTimer <= 0) {
    player.burnSendTimer += dt;
    if (player.burnSendTimer >= 0.3) {
      player.burnSendTimer = 0;
      const lookDir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).normalize();
      for (const [, rp] of remotePlayers) {
        if (rp.role === 'shadow') {
          const shadowCenter = rp.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
          const toShadow = shadowCenter.clone().sub(camera.position);
          const dist = toShadow.length();
          // Strict ~20° direct cone (dot > 0.94) + clear line of sight (no burning through walls!)
          if (dist < 18 && lookDir.dot(toShadow.normalize()) > 0.94 && hasLineOfSight(camera.position, shadowCenter)) {
            if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'burn', amount: 2 }));
          }
        }
      }
    }
  }

  // Blackout flicker & Flashlight placement
  if (blackoutTimer > 0) blackoutTimer = Math.max(0, blackoutTimer - dt);
  const flashActive = !isShadow && player.flashlightOn && player.battery > 0 && (blackoutTimer <= 0 || Math.random() > 0.65);
  flashlight.intensity = flashActive ? 44.0 : 0.0;
  playerAura.intensity = isShadow ? 11.5 : 1.5;

  // Dead by Daylight Terror Radius Heartbeat pulse when Shadow is near a Seeker
  let terrorPulse = 0;
  if (!isShadow) {
    let minShadowDist = 999;
    for (const [, rp] of remotePlayers) {
      if (rp.role === 'shadow') {
        minShadowDist = Math.min(minShadowDist, rp.group.position.distanceTo(player.pos));
      }
    }
    if (minShadowDist < 15) {
      const proximity = 1 - minShadowDist / 15;
      const freq = 0.006 + proximity * 0.012;
      terrorPulse = Math.max(0, Math.sin(now * freq)) * proximity * 0.34;
      sfx.heartbeat(now);
    }
  }

  // Fade overlays
  if (player.bloodIntensity > 0) {
    player.bloodIntensity = Math.max(0, player.bloodIntensity - dt * 0.45);
  }
  bloodOverlay.style.opacity = String(Math.max(player.bloodIntensity, terrorPulse).toFixed(2));
  const hOp = parseFloat(heatOverlay.style.opacity || '0');
  if (hOp > 0) heatOverlay.style.opacity = String(Math.max(0, hOp - dt * 1.6).toFixed(2));
  if (player.hitShake > 0) player.hitShake = Math.max(0, player.hitShake - dt * 0.9);

  // Camera
  const targetEye = player.ducking ? DUCK_EYE : STAND_EYE;
  player.eyeHeight += (targetEye - player.eyeHeight) * Math.min(1, 14 * dt);
  const bob = player.grounded && speed > 1.5 ? Math.sin(now * 0.013) * 0.04 : 0;
  player.strafeRoll += (-moveX * 0.025 - player.strafeRoll) * Math.min(1, 10 * dt);

  const camOffsetBack = player.tppMode ? 3.2 : 0.0;
  const camOffsetRight = player.tppMode ? 0.65 : 0.0;
  const camFwdX = -Math.sin(player.yaw);
  const camFwdZ = -Math.cos(player.yaw);
  const camRightX = Math.cos(player.yaw);
  const camRightZ = -Math.sin(player.yaw);

  const camX = THREE.MathUtils.clamp(
    player.pos.x - camFwdX * camOffsetBack + camRightX * camOffsetRight + (Math.random() - 0.5) * player.hitShake,
    -92,
    92
  );
  const camZ = THREE.MathUtils.clamp(
    player.pos.z - camFwdZ * camOffsetBack + camRightZ * camOffsetRight,
    -92,
    92
  );
  const rawCamY = player.pos.y + player.eyeHeight + (player.tppMode ? 0.35 : 0) + bob + (Math.random() - 0.5) * player.hitShake;
  const camY = player.tppMode ? Math.max(getArenaHeight(camX, camZ) + 0.35, rawCamY) : rawCamY;
  camera.position.set(camX, camY, camZ);
  camera.rotation.set(player.pitch, player.yaw, player.strafeRoll);
  playerAura.position.copy(camera.position);

  const lookFwd = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
  flashlight.position.copy(camera.position);
  flashTarget.position.copy(camera.position).addScaledVector(lookFwd, 8);
  gfx.updateFlashlightBeam(flashActive, camera.position, lookFwd);
}

// --- Input & Tactical Actions ---
function showHitmarker() {
  if (!hitmarkerEl) return;
  hitmarkerEl.classList.remove('hidden');
  clearTimeout(showHitmarker._t);
  showHitmarker._t = setTimeout(() => hitmarkerEl.classList.add('hidden'), 140);
}

function throwUvWard() {
  if (!isPlaying || myRole !== 'seeker' || player.wards <= 0) return;
  player.wards--;
  updateBadges();
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).normalize();
  const origin = camera.position.clone().addScaledVector(dir, 0.8);
  physics.spawnGrenade(origin, dir, (expPos) => {
    sfx.memory();
    spawnSonarRing(expPos.x, expPos.y, expPos.z);
    for (const [, rp] of remotePlayers) {
      if (rp.role === 'shadow' && rp.group.position.distanceTo(expPos) < 7.5) {
        showHitmarker();
        if (ws && ws.readyState === 1) {
          ws.send(JSON.stringify({
            type: 'ward_hit',
            amount: 15,
            x: +expPos.x.toFixed(2),
            y: +expPos.y.toFixed(2),
            z: +expPos.z.toFixed(2),
          }));
        }
      }
    }
  });
}

function interactNearestTask() {
  if (!isPlaying || taskMgr.isModalOpen()) return false;
  const nodes = taskMgr.getNodes();
  if (myRole === 'seeker') {
    for (const n of nodes) {
      if (!n.done && player.pos.distanceTo(n.pos) < 3.8) {
        taskMgr.openTaskModal(n, (idx) => {
          if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'task_complete', index: idx }));
        });
        return true;
      }
    }
  } else if (myRole === 'shadow') {
    for (const n of nodes) {
      if (n.done && player.pos.distanceTo(n.pos) < 3.8) {
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'task_sabotage', index: n.index }));
        return true;
      }
    }
  }
  return false;
}

function toggleCameraMode() {
  player.tppMode = !player.tppMode;
  if (mobCamBtn) mobCamBtn.textContent = player.tppMode ? 'FPP' : 'TPP';
  updateBadges();
}

function performPrimaryAction() {
  if (!isPlaying || taskMgr.isModalOpen()) return;
  if (myRole === 'seeker') {
    if (player.bashCooldown > 0) return;
    player.bashCooldown = 1.1;
    sfx.wallKick();
    const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    physics.pushNearbyProps(player.pos, fwd.clone().multiplyScalar(10));
    for (const [, rp] of remotePlayers) {
      if (rp.role === 'shadow' && rp.group.position.distanceTo(player.pos) < 3.0) {
        showHitmarker();
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'bash_hit', amount: 6 }));
        break;
      }
    }
  } else if (myRole === 'shadow') {
    let struck = false;
    if (player.strikeCooldown <= 0) {
      for (const [id, rp] of remotePlayers) {
        if (rp.role === 'seeker' && rp.hp > 0 && rp.group.position.distanceTo(player.pos) < 3.6) {
          player.strikeCooldown = 0.65;
          sfx.jump();
          showHitmarker();
          if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'strike', targetId: id, amount: 34 }));
          struck = true;
          break;
        }
      }
    }
    if (!struck && !interactNearestTask() && player.strikeCooldown <= 0) {
      player.strikeCooldown = 0.65;
      sfx.jump();
    }
  }
}

startBtn.addEventListener('click', () => {
  sfx.init();
  if (matchOver && ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'restart' }));
  }
  enterGamePlay();
});

document.addEventListener('pointerlockchange', () => {
  if (isTouchDevice) return;
  if (document.pointerLockElement === canvas) {
    isPlaying = true;
    overlay.classList.add('hidden');
    hud.classList.remove('hidden');
  } else {
    exitToPause();
  }
});

// Mobile Virtual Joystick & Touch Look
if (joyBase && joyKnob) {
  let joyTouchId = null;
  const maxR = 38;
  const updateJoy = (t) => {
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchState.joyX = dx / maxR;
    touchState.joyY = -dy / maxR;
  };
  joyBase.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    joyTouchId = t.identifier;
    updateJoy(t);
  }, { passive: false });
  joyBase.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) updateJoy(t);
    }
  }, { passive: false });
  const endJoy = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) {
        joyTouchId = null;
        touchState.joyX = 0;
        touchState.joyY = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
    }
  };
  joyBase.addEventListener('touchend', endJoy);
  joyBase.addEventListener('touchcancel', endJoy);
}

if (touchLookZone) {
  let lookId = null;
  let lastX = 0;
  let lastY = 0;
  touchLookZone.addEventListener('touchstart', (e) => {
    if (!isPlaying) return;
    const t = e.changedTouches[0];
    lookId = t.identifier;
    lastX = t.clientX;
    lastY = t.clientY;
  }, { passive: true });
  touchLookZone.addEventListener('touchmove', (e) => {
    if (!isPlaying) return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) {
        const dx = t.clientX - lastX;
        const dy = t.clientY - lastY;
        lastX = t.clientX;
        lastY = t.clientY;
        player.yaw -= dx * 0.0045 * options.sensitivity;
        player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch - dy * 0.0045 * options.sensitivity * (options.invertY ? -1 : 1)));
      }
    }
  }, { passive: false });
  touchLookZone.addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) lookId = null;
    }
  });
}

if (mobPauseBtn) mobPauseBtn.addEventListener('touchstart', (e) => { e.preventDefault(); exitToPause(); }, { passive: false });
if (mobFullBtn) mobFullBtn.addEventListener('touchstart', (e) => { e.preventDefault(); toggleMobileFullscreen(); }, { passive: false });
if (mobCamBtn) mobCamBtn.addEventListener('touchstart', (e) => { e.preventDefault(); toggleCameraMode(); }, { passive: false });
if (mobActionBtn) mobActionBtn.addEventListener('touchstart', (e) => { e.preventDefault(); performPrimaryAction(); }, { passive: false });
if (mobTaskBtn) mobTaskBtn.addEventListener('touchstart', (e) => { e.preventDefault(); interactNearestTask(); }, { passive: false });
if (mobGrenadeBtn) mobGrenadeBtn.addEventListener('touchstart', (e) => { e.preventDefault(); throwUvWard(); }, { passive: false });
if (mobJumpBtn) mobJumpBtn.addEventListener('touchstart', (e) => { e.preventDefault(); player.jumpBuffer = 0.14; }, { passive: false });
if (mobSprintBtn) {
  mobSprintBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    touchState.sprint = !touchState.sprint;
    mobSprintBtn.classList.toggle('active', touchState.sprint);
  }, { passive: false });
}
if (mobSlideBtn) {
  mobSlideBtn.addEventListener('touchstart', (e) => { e.preventDefault(); touchState.slide = true; }, { passive: false });
  mobSlideBtn.addEventListener('touchend', () => { touchState.slide = false; });
  mobSlideBtn.addEventListener('touchcancel', () => { touchState.slide = false; });
}
if (mobSkillBtn) {
  mobSkillBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (myRole === 'seeker') {
      player.flashlightOn = !player.flashlightOn;
      mobSkillBtn.classList.toggle('active', player.flashlightOn);
    } else if (myRole === 'shadow' && player.dashCooldown <= 0) {
      player.dashCooldown = 3.0;
      const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      player.vel.x = fwd.x * 18.0;
      player.vel.z = fwd.z * 18.0;
      sfx.wallKick();
    }
  }, { passive: false });
}
if (mobQBtn) {
  mobQBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (myRole === 'shadow') {
      if (player.blackoutCooldown <= 0) {
        player.blackoutCooldown = 25.0;
        if (ws && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'ability', name: 'blackout', x: player.pos.x, y: player.pos.y, z: player.pos.z }));
        }
        showNarration('BLACKOUT TRIGGERED!', 2000);
      } else {
        showNarration(`Blackout ready in ${Math.ceil(player.blackoutCooldown)}s`, 1200);
      }
    }
  }, { passive: false });
}

document.addEventListener('mousemove', (e) => {
  if (!isPlaying) return;
  player.yaw -= e.movementX * 0.002 * options.sensitivity;
  const pitchDelta = e.movementY * 0.002 * options.sensitivity * (options.invertY ? -1 : 1);
  player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch - pitchDelta));
});

window.addEventListener('mousedown', (e) => {
  if (e.button === 0 && !isTouchDevice) performPrimaryAction();
});

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') {
    player.jumpBuffer = 0.14;
    if (isPlaying) e.preventDefault();
  }
  if (!isPlaying) return;

  if (e.code === 'KeyF' && myRole === 'seeker') {
    player.flashlightOn = !player.flashlightOn;
  }

  if (e.code === 'KeyG' && myRole === 'seeker') {
    throwUvWard();
  }

  if (e.code === 'KeyV') {
    toggleCameraMode();
  }

  if (e.code === 'KeyE') {
    const handledTask = interactNearestTask();
    if (!handledTask && myRole === 'shadow' && player.dashCooldown <= 0) {
      player.dashCooldown = 3.0;
      const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      player.vel.x = fwd.x * 18.0;
      player.vel.z = fwd.z * 18.0;
      sfx.wallKick();
    }
  }

  if (e.code === 'KeyQ' && myRole === 'shadow') {
    if (player.blackoutCooldown <= 0) {
      player.blackoutCooldown = 25.0;
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'ability', name: 'blackout', x: player.pos.x, y: player.pos.y, z: player.pos.z }));
      }
      showNarration('BLACKOUT TRIGGERED!', 2000);
    } else {
      showNarration(`Blackout ready in ${Math.ceil(player.blackoutCooldown)}s`, 1200);
    }
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  gfx.resize(window.innerWidth, window.innerHeight);
});

function drawMinimap() {
  if (!minimapCtx || !minimapCanvas) return;
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const scale = 0.68; // fits ±94m realm cleanly inside radar

  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.save();
  minimapCtx.beginPath();
  minimapCtx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
  minimapCtx.clip();

  // Radar rings
  minimapCtx.strokeStyle = 'rgba(255,255,255,0.12)';
  minimapCtx.lineWidth = 1;
  minimapCtx.beginPath();
  minimapCtx.arc(cx, cy, 32, 0, Math.PI * 2);
  minimapCtx.arc(cx, cy, 60, 0, Math.PI * 2);
  minimapCtx.stroke();

  // Tasks relative to player
  for (const n of taskMgr.getNodes()) {
    const dx = (n.pos.x - player.pos.x) * scale;
    const dz = (n.pos.z - player.pos.z) * scale;
    const cos = Math.cos(player.yaw);
    const sin = Math.sin(player.yaw);
    const rx = dx * cos - dz * sin;
    const rz = dx * sin + dz * cos;
    minimapCtx.fillStyle = n.done ? '#22ee88' : '#ffaa22';
    minimapCtx.beginPath();
    minimapCtx.arc(cx + rx, cy + rz, 3.5, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // Player heading cone
  minimapCtx.fillStyle = 'rgba(0, 229, 255, 0.25)';
  minimapCtx.beginPath();
  minimapCtx.moveTo(cx, cy);
  minimapCtx.arc(cx, cy, 24, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
  minimapCtx.closePath();
  minimapCtx.fill();

  // Player dot
  minimapCtx.fillStyle = '#00e5ff';
  minimapCtx.beginPath();
  minimapCtx.arc(cx, cy, 4, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.restore();
}

// --- 20Hz Network Sync ---
setInterval(() => {
  if (ws && ws.readyState === 1 && myId && isPlaying) {
    ws.send(
      JSON.stringify({
        type: 'state',
        x: +player.pos.x.toFixed(2),
        y: +player.pos.y.toFixed(2),
        z: +player.pos.z.toFixed(2),
        yaw: +player.yaw.toFixed(3),
        ducking: player.ducking,
        flashlight: player.flashlightOn && blackoutTimer <= 0,
      })
    );
  }
}, 50);

// --- Main Loop ---
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (arena.grassUniforms) {
    arena.grassUniforms.uTime.value = now * 0.001;
    arena.grassUniforms.uPlayerPos.value.copy(player.pos);
  }
  if (arena.mistUniforms) {
    arena.mistUniforms.uTime.value = now * 0.001;
  }
  if (arena.mistSprites) {
    for (const m of arena.mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(now * 0.0004 * m.speed + m.phase) * 3.0;
    }
  }

  // Animate 3D Task Terminals, Water Ripples & Particle Atmosphere
  taskMgr.update(dt);
  gfx.update(dt, now * 0.001);
  if (arena.waterNormalMap) {
    arena.waterNormalMap.offset.y += dt * 0.06;
    arena.waterNormalMap.offset.x += dt * 0.02;
  }

  // Windmill blades turn slowly in the wind
  if (arena.windmillBlades) {
    arena.windmillBlades.rotation.z += dt * 0.45;
  }

  // Interpolate remote players + walking leg swing
  for (const [, rp] of remotePlayers) {
    const moveDist = rp.group.position.distanceTo(rp.targetPos);
    rp.group.position.lerp(rp.targetPos, Math.min(1, 14 * dt));
    rp.group.rotation.y = rp.targetYaw;
    if (rp.leftLeg && rp.rightLeg) {
      const swing = moveDist > 0.03 ? Math.sin(now * 0.015) * 0.55 : 0;
      rp.leftLeg.rotation.x = swing;
      rp.rightLeg.rotation.x = -swing;
    }
    if (rp.flashlightSpot && rp.flashTarget) {
      rp.flashlightSpot.intensity = rp.flashlightOn ? 24.0 : 0.0;
      const fwd = new THREE.Vector3(-Math.sin(rp.targetYaw), 0, -Math.cos(rp.targetYaw));
      rp.flashlightSpot.position.copy(rp.group.position).add(new THREE.Vector3(0, 1.4, 0));
      rp.flashTarget.position.copy(rp.flashlightSpot.position).addScaledVector(fwd, 8);
    }
  }

  // Animate sonar rings
  for (let i = sonarRings.length - 1; i >= 0; i--) {
    const r = sonarRings[i];
    r.life -= dt * 0.85;
    r.mesh.scale.addScalar(dt * 8.0);
    r.mesh.material.opacity = Math.max(0, r.life * 0.85);
    if (r.life <= 0) {
      scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
      sonarRings.splice(i, 1);
    }
  }

  if (isPlaying) {
    // 2 sub-steps to prevent collision tunneling or teleport glitches
    const safeDt = Math.min(0.033, dt);
    stepPhysics(safeDt * 0.5, now);
    stepPhysics(safeDt * 0.5, now);
    physics.pushNearbyProps(player.pos, player.vel);
    physics.step(safeDt);
    drawMinimap();
  }

  gfx.render();
}

requestAnimationFrame(animate);
