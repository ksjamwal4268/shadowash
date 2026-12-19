import * as THREE from 'three';
import { getArenaHeight } from './arena.js';

/**
 * Manages 3D Task Terminals in the world and the interactive
 * Among Us–style Task Mini-Game modal for PC & Mobile.
 */
export function createTaskManager(scene) {
  const group = new THREE.Group();
  scene.add(group);

  let taskNodes = []; // { index, type, label, location, pos, done, meshGroup, coreMat, ringMat, light }
  let activeModalCleanup = null;

  const modalEl = document.getElementById('task-modal');
  const titleEl = document.getElementById('task-title');
  const locEl = document.getElementById('task-location');
  const bodyEl = document.getElementById('task-body');
  const closeBtn = document.getElementById('task-close');

  function clearNodes() {
    for (const n of taskNodes) {
      group.remove(n.meshGroup);
      n.meshGroup.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    }
    taskNodes = [];
  }

  function syncTasks(tasksArr = []) {
    if (taskNodes.length !== tasksArr.length || tasksArr.some((t, i) => taskNodes[i]?.type !== t.type || taskNodes[i]?.location !== t.location)) {
      clearNodes();
      const pedMat = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.5, metalness: 0.6 });
      for (const t of tasksArr) {
        const y = getArenaHeight(t.x, t.z);
        const mg = new THREE.Group();
        mg.position.set(t.x, y, t.z);

        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, 0.7, 8), pedMat);
        base.position.y = 0.35;
        base.castShadow = true;
        base.receiveShadow = true;

        const coreMat = new THREE.MeshStandardMaterial({
          color: t.done ? 0x22ee88 : 0xffaa22,
          emissive: t.done ? 0x11aa55 : 0xff7700,
          emissiveIntensity: 1.5,
          roughness: 0.25,
        });
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
        core.position.y = 1.45;

        const ringMat = new THREE.MeshBasicMaterial({
          color: t.done ? 0x33ff99 : 0x00d8ff,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.15, 24), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.08;

        const light = new THREE.PointLight(t.done ? 0x22ff88 : 0xff9933, t.done ? 14 : 6, 18, 1.5);
        light.position.y = 2.0;

        mg.add(base, core, ring, light);
        group.add(mg);
        taskNodes.push({
          ...t,
          pos: new THREE.Vector3(t.x, y, t.z),
          meshGroup: mg,
          core,
          coreMat,
          ringMat,
          light,
        });
      }
    } else {
      tasksArr.forEach((t, i) => {
        const node = taskNodes[i];
        if (!node) return;
        node.done = !!t.done;
        node.coreMat.color.setHex(node.done ? 0x22ee88 : 0xffaa22);
        node.coreMat.emissive.setHex(node.done ? 0x11aa55 : 0xff7700);
        node.ringMat.color.setHex(node.done ? 0x33ff99 : 0x00d8ff);
        node.light.color.setHex(node.done ? 0x22ff88 : 0xff9933);
        node.light.intensity = node.done ? 14 : 6;
      });
    }
  }

  function closeModal() {
    if (activeModalCleanup) {
      activeModalCleanup();
      activeModalCleanup = null;
    }
    if (modalEl) modalEl.classList.add('hidden');
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', closeModal);
  }

  function openTaskModal(task, onComplete) {
    if (!modalEl || !bodyEl) return;
    closeModal();

    if (document.pointerLockElement) {
      document.exitPointerLock();
    }

    titleEl.textContent = task.label.toUpperCase();
    locEl.textContent = `SECTOR: ${task.location.toUpperCase()}`;
    bodyEl.innerHTML = '';
    modalEl.classList.remove('hidden');

    const finish = () => {
      closeModal();
      if (onComplete) onComplete(task.index);
    };

    if (task.type === 'calibrate') {
      bodyEl.innerHTML = `
        <p class="task-desc">Click <strong>LOCK</strong> when the indicator enters the green zone.</p>
        <div class="cal-track"><div class="cal-zone"></div><div id="cal-needle" class="cal-needle"></div></div>
        <button id="cal-btn" class="primary-btn">LOCK CALIBRATION</button>
      `;
      const needle = document.getElementById('cal-needle');
      let pos = 0;
      let dir = 1;
      let raf = 0;
      let lastT = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, (now - lastT) / 1000);
        lastT = now;
        pos += dir * 125 * dt;
        if (pos >= 100) { pos = 100; dir = -1; }
        if (pos <= 0) { pos = 0; dir = 1; }
        needle.style.left = `${pos}%`;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      document.getElementById('cal-btn').addEventListener('click', () => {
        if (pos >= 38 && pos <= 62) {
          finish();
        } else {
          needle.style.background = '#ff4444';
          setTimeout(() => { if (needle) needle.style.background = '#00e5ff'; }, 220);
        }
      });
      activeModalCleanup = () => cancelAnimationFrame(raf);
    } else if (task.type === 'align') {
      const target = 25 + Math.floor(Math.random() * 55);
      bodyEl.innerHTML = `
        <p class="task-desc">Match Signal Frequency to <strong>${target} MHz</strong>.</p>
        <div class="align-readout">CURRENT: <span id="align-val">10</span> MHz</div>
        <input id="align-slider" type="range" min="0" max="100" value="10" style="width:100%" />
      `;
      const slider = document.getElementById('align-slider');
      const valEl = document.getElementById('align-val');
      slider.addEventListener('input', () => {
        const v = Number(slider.value);
        valEl.textContent = v;
        if (Math.abs(v - target) <= 2) {
          finish();
        }
      });
    } else if (task.type === 'purge') {
      bodyEl.innerHTML = `
        <p class="task-desc">Hold <strong>PURGE VALVE</strong> until tank reaches 100%.</p>
        <div class="purge-bar-wrap"><div id="purge-fill" class="purge-fill"></div></div>
        <button id="purge-btn" class="primary-btn">HOLD TO PURGE</button>
      `;
      const fill = document.getElementById('purge-fill');
      const btn = document.getElementById('purge-btn');
      let pct = 0;
      let holding = false;
      const iv = setInterval(() => {
        if (holding) pct = Math.min(100, pct + 4);
        else pct = Math.max(0, pct - 1);
        fill.style.width = `${pct}%`;
        if (pct >= 100) finish();
      }, 45);
      const startHold = (e) => { e.preventDefault(); holding = true; };
      const endHold = () => { holding = false; };
      btn.addEventListener('mousedown', startHold);
      btn.addEventListener('touchstart', startHold, { passive: false });
      window.addEventListener('mouseup', endHold);
      window.addEventListener('touchend', endHold);
      activeModalCleanup = () => {
        clearInterval(iv);
        window.removeEventListener('mouseup', endHold);
        window.removeEventListener('touchend', endHold);
      };
    } else if (task.type === 'decrypt') {
      const nums = [1, 2, 3, 4].sort(() => Math.random() - 0.5);
      let nextExpected = 1;
      bodyEl.innerHTML = `<p class="task-desc">Tap security nodes in order: <strong>1 → 2 → 3 → 4</strong>.</p><div id="dec-grid" class="dec-grid"></div>`;
      const grid = document.getElementById('dec-grid');
      nums.forEach((n) => {
        const b = document.createElement('button');
        b.className = 'secondary-btn';
        b.textContent = String(n);
        b.addEventListener('click', () => {
          if (n === nextExpected) {
            b.disabled = true;
            b.style.borderColor = '#22ee88';
            b.style.color = '#22ee88';
            nextExpected++;
            if (nextExpected > 4) finish();
          } else {
            nextExpected = 1;
            grid.querySelectorAll('button').forEach((btn) => {
              btn.disabled = false;
              btn.style.borderColor = '';
              btn.style.color = '';
            });
          }
        });
        grid.appendChild(b);
      });
    } else if (task.type === 'wires') {
      let remaining = 3;
      bodyEl.innerHTML = `<p class="task-desc">Flip all 3 backup circuit breakers <strong>ONLINE</strong>.</p><div id="wire-grid" class="dec-grid"></div>`;
      const grid = document.getElementById('wire-grid');
      ['RELAY A', 'RELAY B', 'RELAY C'].forEach((label) => {
        const b = document.createElement('button');
        b.className = 'secondary-btn';
        b.textContent = `${label}: OFF`;
        b.addEventListener('click', () => {
          if (b.disabled) return;
          b.disabled = true;
          b.textContent = `${label}: ON`;
          b.style.borderColor = '#22ee88';
          b.style.color = '#22ee88';
          remaining--;
          if (remaining <= 0) finish();
        });
        grid.appendChild(b);
      });
    } else {
      // upload
      bodyEl.innerHTML = `
        <p class="task-desc">Transmit encrypted telemetry packet to Extraction Orbit.</p>
        <div class="purge-bar-wrap"><div id="up-fill" class="purge-fill"></div></div>
        <button id="up-btn" class="primary-btn">START UPLOAD</button>
      `;
      const fill = document.getElementById('up-fill');
      const btn = document.getElementById('up-btn');
      let iv = 0;
      btn.addEventListener('click', () => {
        btn.disabled = true;
        btn.textContent = 'UPLOADING...';
        let pct = 0;
        iv = setInterval(() => {
          pct += 4;
          fill.style.width = `${pct}%`;
          if (pct >= 100) finish();
        }, 70);
      });
      activeModalCleanup = () => clearInterval(iv);
    }
  }

  return {
    getNodes: () => taskNodes,
    syncTasks,
    openTaskModal,
    closeModal,
    isModalOpen: () => modalEl && !modalEl.classList.contains('hidden'),
    update(dt) {
      for (const n of taskNodes) {
        n.core.rotation.y += dt * (n.done ? 2.4 : 1.3);
        n.core.position.y = 1.45 + Math.sin(performance.now() * 0.003 + n.index) * 0.1;
      }
    },
  };
}
