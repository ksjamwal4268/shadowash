import * as THREE from 'three';

// Procedural grayscale diffuse + normal maps generated in-memory (<4MB VRAM total)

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

  // Linear color space for normal maps (per threejs-materials-lighting)
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function createBarkTextures() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#3c3c3c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 220; i++) {
    const x = Math.random() * 256;
    const w = 1 + Math.random() * 4;
    const shade = 18 + Math.floor(Math.random() * 75);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, 0, w, 256);
  }

  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 4 + Math.random() * 14;
    ctx.fillStyle = 'rgba(8,8,8,0.5)';
    ctx.fillRect(x, y, w, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);

  const normalMap = heightCanvasToNormalMap(c, 3.2, 2, 4);
  return { map, normalMap };
}

export function createGroundTextures() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 2.8;
    const s = 18 + Math.floor(Math.random() * 82);
    ctx.fillStyle = `rgba(${s},${s},${s},0.6)`;
    ctx.fillRect(x, y, r, r);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(18, 40);

  const normalMap = heightCanvasToNormalMap(c, 2.2, 18, 40);
  return { map, normalMap };
}

export function createStoneTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 40 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgba(${s},${s},${s},0.35)`;
    ctx.fillRect(x, y, 3, 3);
  }

  ctx.strokeStyle = 'rgba(15,15,15,0.6)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    let x = Math.random() * 256;
    let y = Math.random() * 256;
    ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += (Math.random() - 0.5) * 40;
      y += (Math.random() - 0.5) * 40;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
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
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#47433f';
  ctx.fillRect(0, 0, 256, 256);

  // Plank seams & wood grain
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = '#181716';
    ctx.fillRect(0, y, 256, 3);
    for (let g = 0; g < 30; g++) {
      const shade = 38 + Math.floor(Math.random() * 48);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 4})`;
      ctx.fillRect(0, y + 4 + Math.random() * 58, 256, 1.5);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const normalMap = heightCanvasToNormalMap(c, 2.6, 1, 1);
  return { map, normalMap };
}
