import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const HorrorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.035 },
    uAberration: { value: 0.0014 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uAberration;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vUv - 0.5;
      float dist = length(center);
      vec2 offset = center * dist * uAberration * 2.0;

      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Cold desaturated horror grade + gentle contrast
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(luma * 0.94, luma * 0.99, luma * 1.07), 0.18);
      col = smoothstep(0.002, 0.995, col);

      // Film grain
      float noise = (rand(vUv + fract(uTime)) - 0.5) * uGrain;
      col += noise;

      // Soft atmospheric vignette (DbD / Granny horror mood)
      float vig = smoothstep(0.96, 0.28, dist);
      col *= mix(0.55, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export const QUALITY_PRESETS = {
  ultra: { dpr: 1.75, shadows: true, shadowSize: 2048, bloom: true, bloomStrength: 0.55, particles: 260 },
  high:  { dpr: 1.25, shadows: true, shadowSize: 1024, bloom: true, bloomStrength: 0.42, particles: 160 },
  medium:{ dpr: 1.0,  shadows: true, shadowSize: 512,  bloom: false, bloomStrength: 0,   particles: 90 },
  low:   { dpr: 0.75, shadows: false, shadowSize: 512, bloom: false, bloomStrength: 0,   particles: 40 },
};

export function resolveQualityTier(setting, isTouchDevice) {
  if (setting && setting !== 'auto' && QUALITY_PRESETS[setting]) return setting;
  const mem = navigator.deviceMemory || 4;
  if (isTouchDevice || mem <= 2) return 'medium';
  return 'high';
}

/**
 * Configures renderer shadows, optional UnrealBloom post-processing,
 * atmospheric night sky dome, moon, and drifting ash/ember particles.
 */
export function setupGraphics(renderer, scene, camera, moonRim, tier, flashlight = null) {
  const cfg = QUALITY_PRESETS[tier] || QUALITY_PRESETS.high;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.dpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.20;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  renderer.shadowMap.enabled = cfg.shadows;
  renderer.shadowMap.type = tier === 'low' || tier === 'medium' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;

  if (moonRim && cfg.shadows) {
    moonRim.castShadow = true;
    moonRim.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
    moonRim.shadow.camera.near = 5;
    moonRim.shadow.camera.far = 220;
    const d = 105;
    moonRim.shadow.camera.left = -d;
    moonRim.shadow.camera.right = d;
    moonRim.shadow.camera.top = d;
    moonRim.shadow.camera.bottom = -d;
    moonRim.shadow.bias = -0.0006;
  }

  // Atmospheric Sky Dome + Moon + Stars
  const skyGeo = new THREE.SphereGeometry(220, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x050811) },
      uHorizonColor: { value: new THREE.Color(0x161c28) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.55));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xeaf2ff })
  );
  moon.position.set(55, 88, -68);
  scene.add(moon);

  if (flashlight && tier === 'ultra') {
    flashlight.castShadow = true;
    flashlight.shadow.mapSize.set(1024, 1024);
    flashlight.shadow.camera.near = 0.5;
    flashlight.shadow.camera.far = 32;
    flashlight.shadow.bias = -0.0005;
  }

  // Volumetric Flashlight Cone (dust-lit horror beam)
  const beamGeo = new THREE.ConeGeometry(4.2, 18.0, 24, 1, true);
  beamGeo.translate(0, -9.0, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xdbe8ff) },
      uOpacity: { value: tier === 'low' ? 0.0 : 0.075 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vDist = clamp(position.z / 18.0, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        float fade = pow(1.0 - vDist, 1.8) * smoothstep(0.0, 0.12, vDist);
        gl_FragColor = vec4(uColor, fade * uOpacity);
      }
    `,
  });
  const volBeam = new THREE.Mesh(beamGeo, beamMat);
  volBeam.visible = false;
  scene.add(volBeam);

  // Post-processing composer (for high / ultra)
  let composer = null;
  let bloomPass = null;
  let horrorPass = null;
  let fxaaPass = null;
  if (cfg.bloom) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      cfg.bloomStrength,
      0.55,
      0.82
    );
    composer.addPass(bloomPass);

    horrorPass = new ShaderPass(HorrorGradeShader);
    composer.addPass(horrorPass);

    fxaaPass = new ShaderPass(FXAAShader);
    const pr = Math.min(window.devicePixelRatio || 1, cfg.dpr);
    fxaaPass.material.uniforms.resolution.value.set(1 / (window.innerWidth * pr), 1 / (window.innerHeight * pr));
    composer.addPass(fxaaPass);

    composer.addPass(new OutputPass());
  }

  return {
    cfg,
    update(dt, nowSec) {
      if (horrorPass) horrorPass.uniforms.uTime.value = nowSec;
    },
    updateFlashlightBeam(active, origin, lookFwd) {
      volBeam.visible = active && tier !== 'low';
      if (volBeam.visible) {
        volBeam.position.copy(origin).add(new THREE.Vector3(0, -0.14, 0));
        volBeam.lookAt(origin.clone().add(lookFwd));
      }
    },
    resize(w, h) {
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
      if (fxaaPass) {
        const pr = Math.min(window.devicePixelRatio || 1, cfg.dpr);
        fxaaPass.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
      }
    },
    render() {
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    },
  };
}
