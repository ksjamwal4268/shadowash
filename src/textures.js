import * as THREE from 'three';

// Procedural diffuse + normal maps generated in-memory (low VRAM, crisp surface detail)

function heightCanvasToNormalMap(heightCanvas, strength = 2.4, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d');
  const dst = outCtx.createImageData(w, h);

  const sample = (x, y) => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);

  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

export function createBarkTextures() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#4a4642';
  ctx.fillRect(0, 0, S, S);

  // Organic wavy bark ridges & crevices
  for (let i = 0; i < 160; i++) {
    let x = Math.random() * S;
    const w = 2 + Math.random() * 6;
    const shade = 28 + Math.floor(Math.random() * 78);
    ctx.strokeStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 32; y <= S; y += 32) {
      x += (Math.random() - 0.5) * 8;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Deep horizontal bark cracks & knots
  for (let i = 0; i < 95; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const w = 8 + Math.random() * 24;
    ctx.fillStyle = 'rgba(12,12,14,0.55)';
    ctx.fillRect(x, y, w, 2 + Math.random() * 2);
  }

  // Subtle pale lichen patches
  for (let i = 0; i < 35; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 4 + Math.random() * 10;
    ctx.fillStyle = 'rgba(130,140,132,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalMap(c, 3.6, 2, 4);
  return { map, normalMap };
}

export function createGroundTextures() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#383d42';
  ctx.fillRect(0, 0, S, S);

  // Soft soil & moss patches
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 12 + Math.random() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const v = 36 + Math.floor(Math.random() * 44);
    g.addColorStop(0, `rgba(${v},${v + 4},${v + 2},0.34)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine pebbles & forest floor grit
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 1 + Math.random() * 2.5;
    const s = 32 + Math.floor(Math.random() * 92);
    ctx.fillStyle = `rgba(${s},${s + 2},${s + 4},0.48)`;
    ctx.fillRect(x, y, r, r);
  }

  // Subtle fallen needle / grass strokes
  ctx.lineWidth = 1;
  for (let i = 0; i < 450; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const ang = Math.random() * Math.PI * 2;
    const len = 4 + Math.random() * 7;
    const v = 50 + Math.floor(Math.random() * 55);
    ctx.strokeStyle = `rgba(${v},${v + 6},${v},0.32)`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(18, 40);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalMap(c, 2.6, 18, 40);
  return { map, normalMap };
}

export function createStoneTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#5c6168';
  ctx.fillRect(0, 0, S, S);

  // Masonry stone courses + mortar seams
  const rows = 8;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = (r % 2) * 32;
    const cols = 4;
    const colW = S / cols;
    for (let col = -1; col <= cols; col++) {
      const x = col * colW + offset;
      const shade = 78 + Math.floor(Math.random() * 44);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      // Subtle highlight bevel on top/left of each stone
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x + 2, y + 2, colW - 4, 3);
    }
    ctx.fillStyle = 'rgba(18,20,24,0.72)';
    ctx.fillRect(0, y, S, 3);
  }

  // Mineral grain & weathering speckles
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const s = 48 + Math.floor(Math.random() * 96);
    ctx.fillStyle = `rgba(${s},${s},${s + 4},0.28)`;
    ctx.fillRect(x, y, 2.5, 2.5);
  }

  // Hairline stone fractures
  ctx.strokeStyle = 'rgba(18,20,24,0.52)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    let x = Math.random() * S;
    let y = Math.random() * S;
    ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (Math.random() - 0.5) * 48;
      y += (Math.random() - 0.5) * 48;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalMap(c, 3.0, 2, 2);
  return { map, normalMap };
}

export function createGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(240,240,240,0.75)');
  grad.addColorStop(0.6, 'rgba(200,200,200,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodPlankTextures() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#5a524a';
  ctx.fillRect(0, 0, S, S);

  // Staggered planks, grain lines, and iron nail heads
  const plankH = 64;
  for (let row = 0; row < S / plankH; row++) {
    const y = row * plankH;
    const baseShade = 68 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${baseShade + 6},${baseShade},${baseShade - 6})`;
    ctx.fillRect(0, y + 3, S, plankH - 3);

    // Horizontal seam
    ctx.fillStyle = '#1b1917';
    ctx.fillRect(0, y, S, 3);

    // Staggered vertical plank joint
    const jointX = ((row * 173 + 80) % (S - 40)) + 20;
    ctx.fillRect(jointX, y, 3, plankH);

    // Nail dots near joints
    ctx.fillStyle = '#141416';
    for (const nx of [jointX - 10, jointX + 12]) {
      ctx.beginPath();
      ctx.arc(nx, y + 16, 2.5, 0, Math.PI * 2);
      ctx.arc(nx, y + plankH - 14, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine wood grain
    for (let g = 0; g < 44; g++) {
      const shade = 44 + Math.floor(Math.random() * 58);
      ctx.fillStyle = `rgba(${shade + 6},${shade},${shade - 5},0.55)`;
      ctx.fillRect(0, y + 4 + Math.random() * (plankH - 6), S, 1.5);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const normalMap = heightCanvasToNormalMap(c, 3.0, 1, 1);
  return { map, normalMap };
}
