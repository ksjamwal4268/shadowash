# SLUDGE SPEC: 50-Level Procedural Progression & Checkpoints

## Phase 1–3: Seeded 50-Level Architecture (Zero Asset Bloat)
- **Deterministic PRNG (`mulberry32`)** per level (`1..50`) generates unique, reproducible layouts across 5 escalating chapters:
  - **Lv 1–10:** *The Ash Forest* (`proctree.js` branched trees, ferns, boulders, fallen logs)
  - **Lv 11–20:** *The Bat Caverns* (jagged cave tunnel, stalactites, puddles, diving bats)
  - **Lv 21–30:** *The Flooded Mines* (timber arches, black floodwater slowdown, sinking planks)
  - **Lv 31–40:** *The Ruined Sanctuary* (stone pillars, lintels, light-frozen Shadow Stalker)
  - **Lv 41–50:** *The Memory Void* (surreal floating fragments, Dual-Orb Deception + Stalker)

## Phase 4–7: Gap Hunter & Hardener Guardrails
1. **Checkpoints (Mid-Level + Persistent Save):**
   - Each level places 2–3 glowing stone checkpoint cairns along the path. Dying/falling respawns at the last activated checkpoint instead of restarting the level.
   - Highest unlocked level (`1..50`) is saved in `localStorage`.
2. **Smooth Difficulty Curve (`t = (level - 1) / 49`):**
   - Path length: `115m → 210m`
   - Base orb speed: `5.0 m/s → 7.4 m/s` (still elastic when player approaches)
   - Obstacle & threat density: smoothly scales logs, tree corridors, bat swarm size (`6 → 22`), and Stalker speed (`3.4 → 5.6 m/s`).
3. **Low-RAM Guarantee:**
   - Every level transition calls `disposeWorld()`, keeping GPU memory flat under 90 MB across all 50 levels.
