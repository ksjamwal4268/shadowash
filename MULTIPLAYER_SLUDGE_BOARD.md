# SLUDGE BOARD: Asymmetric 3D Multiplayer ("SHADOW vs SEEKERS")

## 📊 Phase 1: Harvester — Networking & Asymmetric Stack Matrix

| Component | Option A (PeerJS / WebRTC P2P) | Option B (Node.js + `ws` / Socket.io) | Verdict for Low-RAM PC |
| :--- | :--- | :--- | :--- |
| **Setup & Cost** | Zero server needed for gameplay (uses free PeerJS cloud signaling or 20-line local WS) | Requires running Node.js server (`ws` / `Socket.io`) | **Option B (`ws` / `Socket.io` locally)** for LAN/friends, or **PeerJS** for zero-server internet play |
| **Latency** | Direct P2P (<20ms) | Sub-40ms via localhost/VPS | Both fast; `ws` is easiest to debug |
| **RAM Footprint** | <45 MB browser tab | ~25 MB Node server + <45 MB tab | **Both <100 MB total** |
| **Max Players** | 2–6 players (`O(N^2)`) | 10–30+ players (`O(N)`) | **2–6 players** ideal for Shadow vs Seekers |

---

## 🕵️ Phase 2: Gap Hunter Critique (Why Most Hide-and-Seek Games Fail)
1. **The Camping Stalemate:** If the Shadow just hides in a dark corner and never moves, Seekers wander around bored for 5 minutes.
2. **Instant-Death Frustration:** If Seekers instantly win the second they spot the Shadow (or Shadow 1-shots Seekers), matches end in 15 seconds.
3. **Host/Client Desync on Low-RAM PCs:** Sending full 3D matrices at 60Hz chokes weak CPUs and causes rubber-banding.

---

## 💡 Phase 3: Radical Innovator Proposals (5 Original Mechanics)
1. **Light Burns the Shadow (No Instant Tag!):**
   - Seekers carry **Flashlights** (`SpotLight`). Shining your beam directly on the Shadow **burns & slows them** (and drains Shadow HP over 3 seconds of sustained beam), forcing the Shadow to **dodge, parkour-dash, or break line-of-sight** instead of instant-dying!
2. **Shadow's "Blackout" & "Shadow-Step" Abilities:**
   - The Shadow is **fast & near-invisible in dark areas**, can **Shadow-Dash (`E`)** through gaps/trees, and can **trigger a 5-second Blackout (`Q`)** that flickers Seekers' flashlights so the Shadow can relocate or ambush!
3. **Anti-Camping "Heartbeat Pulse":**
   - Every 15 seconds, if the Shadow stays still too long, they emit a faint **white sonar ripple** in the 3D world — Seekers see the direction, forcing the Shadow to keep moving!
4. **Seekers' Objective (Light the 3 Beacons OR Purge the Shadow):**
   - Seekers win if they **burn the Shadow's HP to 0** with flashlights *OR* activate **3 Light Beacons** around the monochrome arena. The Shadow wins if they **tag/eliminate all Seekers** before time runs out!
5. **20Hz Snapshot + Client Interpolation:**
   - Network syncs only `{ x, y, z, yaw, state }` at 20Hz (~1.5 KB/s per player) with smooth `lerp` interpolation on client meshes — **zero lag even on a weak PC**.

---

## 🛡️ Phase 7 & ⚖️ Phase 8: Reliability Arbiter Verdict
- **Networking:** `[PASS]` — **Node.js + `ws` (WebSocket)** for instant local/LAN/ngrok multiplayer with room codes (`Room #4821`), OR **PeerJS** for serverless P2P room codes.
- **Core Loop:** `[PASS]` — **1 Shadow** (stealth, fast parkour, Blackout `Q`, Dash `E`, ambush) vs **1–4 Seekers** (flashlights that burn the Shadow, 3 Light Beacons to power, teamwork).
