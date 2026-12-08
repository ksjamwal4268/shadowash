# WINNING ROADMAP: Best Graphics Repos for ASH & LIGHT (Low-RAM Stack)

## Track A: Lean / Low-RAM Prototype (<90 MB VRAM, 60 FPS on Integrated GPU)
Use these exact open-source repos to upgrade **ASH & LIGHT** to realistic night-forest graphics without lagging your PC:

1. **Realistic Branched Trees (Zero-Asset, 2 Files):**
   - **Repo:** [`supereggbert/proctree.js`](https://github.com/supereggbert/proctree.js)
   - **Why:** Pure JS procedural trunk + crooked branches + twigs in just 2 files. Generate 4–5 unique tree geometries at startup and render the whole forest with `THREE.InstancedMesh` in **5 draw calls**.
2. **Ultra-Realistic Trees (Preset Export):**
   - **Repo:** [`dgreenheck/ez-tree`](https://github.com/dgreenheck/ez-tree) (MIT, 1,813★)
   - **Why:** Use its Pine, Oak, and Ash presets to export 4 low-poly `.glb` models (with bark textures downscaled to 512px) and instance them across the forest.
3. **Real Wind-Swaying Grass (1 Draw Call):**
   - **Repo:** [`achrefelouafi/GrassSystemThreeJS`](https://github.com/achrefelouafi/GrassSystemThreeJS) (MIT) or [`James-Smyth/three-grass-demo`](https://github.com/James-Smyth/three-grass-demo)
   - **Why:** Renders thousands of curved grass blades in **1 draw call** with vertex-shader wind gusts and player-foot parting.

## Track B: High-End GPU Upgrade (Optional Toggle)
- **`pmndrs/postprocessing`** (`UnsignedByteType` Bloom + Vignette) + **`Ameobea/three-volumetric-pass`** (half-resolution volumetric light shafts for the flying orb).
