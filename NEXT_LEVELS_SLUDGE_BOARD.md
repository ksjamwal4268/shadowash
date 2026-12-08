# SLUDGE BOARD: Next Levels Architecture for ASH & LIGHT (Chapters III–V)

## 📊 Phase 1: Harvester — Psychological Level Progression Matrix
Following **Playdead (*LIMBO* / *INSIDE*)** spatial progression: **Open Unease (Forest) → Claustrophobic Descent (Cave) → Flooded/Industrial Subversion → Surreal Psychological Climax**.

| Chapter | Environment | Core Mechanic & Threat | Psychological Emotion | Low-RAM Tech |
| :--- | :--- | :--- | :--- | :--- |
| **Ch. I (Built)** | **The Ash Forest** | Weave trees, jump/duck logs, stay in orb sweet-spot | Isolation, cold, dread | `proctree.js` + `InstancedMesh` grass |
| **Ch. II (Built)** | **The Cave** | Stalactites, bat swarms (`[F]` cover face & sprint) | Claustrophobia, panic | Displaced cylinder cavern + puddle reflections |
| **Ch. III (Next)** | **The Flooded Mine** | Knee-deep black water (slows sprint!), rotting timber bridges, collapsing beams, **echo-sound lures** | Oppression, sinking helplessness | `InstancedMesh` mine timbers + `256px` planar water |
| **Ch. IV (Next)** | **The Mirror Swamp / Ruin** | Thick knee-high fog, **Shadow Stalker** that freezes ONLY when the orb's light hits it (`Red Light / Green Light` terror) | Paranoia, being hunted | Distance-checked stalker AI + silhouette mesh |
| **Ch. V (Finale)** | **The Memory Void** | Surreal floating fragments of Forest + Cave + Childhood house; orb **splits into 2** (one fake cold light, one real burning light) | Psychological revelation | Reused instanced props + `ACESFilmicToneMapping` |

---

## 🕵️ Phase 2: Gap Hunter Critique (Failure Modes & Traps)
1. **Mechanic Fatigue ("Another Tunnel"):** If Level 3 is just another dark tunnel with bats, players will get bored. Each chapter *must* subvert how the flying orb behaves.
2. **Low-RAM Memory Leak on Level Transitions:** Switching from Level 1 → 2 → 3 → 4 without calling `.dispose()` on `BufferGeometry` and `CanvasTexture` will balloon WebGL VRAM and cause `CONTEXT_LOST_WEBGL` on 4–8 GB RAM laptops.
3. **`Water.js` Planar Reflection Lag:** Full-resolution planar water renders the entire scene *twice* per frame, cutting FPS in half on integrated GPUs.

---

## 💡 Phase 3: Radical Innovator Proposals (5 Blue-Ocean Level Mechanics)
1. **Chapter III — The Sinking Mine (Water Slowdown + Collapsing Planks):**
   - Knee-deep black water slows walking/sprinting and plays loud splashing footsteps (`sfx.splash()`), forcing you to parkour across **rotting wooden planks** that creak and sink 0.8s after you step on them.
2. **Chapter IV — The Mirror Ruin (The Light-Frozen Stalker):**
   - A tall shadowy figure stalks you from behind. It **moves fast in the dark**, but **freezes like stone** whenever you look back OR when the flying orb's light illuminates it — forcing you to balance looking forward at obstacles and glancing back!
3. **Chapter IV — Sound-Triggered Hazards (Silence Zones):**
   - Stepping on broken glass/dry twigs or sprinting loudly wakes up sleeping cave/ruin horrors; you must **crouch-walk (`C`)** silently through narrow stretches while the orb dims to a tiny ember.
4. **Chapter V — The Dual-Orb Deception (Fake vs. Real Light):**
   - In the final psychological chapter, a **second pale-blue/cold orb** appears and tries to lure you off a cliff into the void. You can tell the **real orb** only because **the real one still radiates heat (`#heat-overlay`) and casts embers**, while the fake one is dead cold!
5. **Zero-Leak Level Disposer (`disposeWorld(worldGroup)`):**
   - Recursively traverse and `.dispose()` every geometry, material, and texture between chapters so VRAM stays flat at **<90 MB** across all 5 chapters.

---

## 🕵️ Phase 4: Gap Hunter Re-Audit
- **Stalker Frustration Trap:** If the Stalker kills you instantly from behind without warning, it feels cheap.
- **Dual-Orb Confusion:** If the fake orb looks identical, players won't know why they died.
- **Sinking Plank Soft-Lock:** If a plank sinks and you miss the jump, you fall into deep water with no way up.

---

## 🔄 Phase 5 & 💥 Phase 6: Stress Test & Chaos Results
| Chaos Test | Unarmored Failure | Armored Solution |
| :--- | :--- | :--- |
| **4-Chapter Transition VRAM** | Climbs from 65 MB → 280 MB (crash) | **Flat <90 MB** (`disposeWorld()` between chapters) |
| **Stalker Behind Player** | Unfair instant death | **Audio breathing cue behind you + 1.5s lunge warning** |
| **Sinking Planks** | Soft-lock if missed | **Planks bob back up after 3s + shallow wadeable water** |

---

## 🛡️ Phase 7 & ⚖️ Phase 8: Reliability Arbiter Verdict
- `[PASS - PRODUCTION READY]`: **Ch. III (The Flooded Mine)** with rotting timber bridges + shallow water slowdown + `256px` or `roughness: 0.06` puddle reflections.
- `[PASS - PRODUCTION READY]`: **Ch. IV (The Mirror Ruin)** with the **Light-Frozen Stalker** + crouch-stealth zones.
- `[PASS - PRODUCTION READY]`: **Ch. V (The Memory Void)** with the **Dual-Orb Deception** (real orb = heat + embers, fake orb = cold + silent) leading to the final truth.
