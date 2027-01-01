const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8181;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
};

const rooms = new Map();
let nextId = 1;

const TASK_LOCATIONS = [
  { name: 'North Exit Gate', x: 0, z: -82 },
  { name: 'South Exit Gate', x: 0, z: 82 },
  { name: 'NW Granny House', x: -58, z: -56 },
  { name: 'NE Granny Manor', x: 58, z: -58 },
  { name: 'SW Killer Shack', x: -56, z: 56 },
  { name: 'SE Killer Shack', x: 58, z: 56 },
  { name: 'West Cave North', x: -76, z: -30 },
  { name: 'West Cave South', x: -76, z: 20 },
  { name: 'East Castle Keep', x: 76, z: 0 },
  { name: 'North River Bridge', x: -44, z: -22 },
  { name: 'South River Bridge', x: -44, z: 24 },
  { name: 'Central Graveyard', x: 0, z: 0 },
  { name: 'SW Watchtower', x: -26, z: 68 },
  { name: 'NE Watchtower', x: 28, z: -68 },
  { name: 'Windmill Ridge', x: 72, z: -44 },
  { name: 'Old Ritual Well', x: -18, z: -36 },
];

const TASK_TYPES = [
  { type: 'calibrate', label: 'Power Calibration' },
  { type: 'align', label: 'Signal Alignment' },
  { type: 'purge', label: 'Coolant Purge' },
  { type: 'decrypt', label: 'Data Decryption' },
  { type: 'wires', label: 'Circuit Reroute' },
  { type: 'upload', label: 'Emergency Upload' },
];

const MAX_PLAYERS = 5;
const ARENA_LIMIT = 94;
const WARD_RECHARGE_MS = 11800; // client recharges one ward every 12s (200ms grace for latency)

// Server-side validation so a modified client cannot land hits from anywhere
const STRIKE_RANGE = 5.5;
const STRIKE_COOLDOWN_MS = 600;
const BURN_RANGE = 22;
const BURN_INTERVAL_MS = 250;
const BASH_RANGE = 5.0;
const BASH_COOLDOWN_MS = 1000;
const WARD_BLAST_RADIUS = 9.0;
const WARD_MAX_THROW_DIST = 34.0;
const TASK_REACH = 6.5;

function getShadow(room) {
  for (const p of room.players.values()) {
    if (p.role === 'shadow') return p;
  }
  return null;
}

function dist2D(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

function refreshWards(player, now) {
  if (player.wards >= 2) {
    player.wardRechargeAt = 0;
    return;
  }
  if (!player.wardRechargeAt) {
    player.wardRechargeAt = now + WARD_RECHARGE_MS;
    return;
  }
  while (player.wards < 2 && now >= player.wardRechargeAt) {
    player.wards++;
    player.wardRechargeAt = player.wards < 2 ? player.wardRechargeAt + WARD_RECHARGE_MS : 0;
  }
}

function generateRandomTasks(count = 8) {
  const locs = [...TASK_LOCATIONS].sort(() => Math.random() - 0.5).slice(0, count);
  return locs.map((loc, idx) => {
    const t = TASK_TYPES[Math.floor(Math.random() * TASK_TYPES.length)];
    return {
      index: idx,
      type: t.type,
      label: t.label,
      location: loc.name,
      x: loc.x,
      z: loc.z,
      done: false,
    };
  });
}

function getPublicRoomsList() {
  const list = [];
  for (const [code, r] of rooms) {
    if (r.isPublic && !r.gameOver) {
      list.push({ code, players: r.players.size, max: MAX_PLAYERS });
    }
  }
  return list;
}

const server = http.createServer((req, res) => {
  let reqPath = req.url.split('?')[0];

  if (reqPath === '/api/rooms') {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    return res.end(JSON.stringify(getPublicRoomsList()));
  }

  if (reqPath === '/') reqPath = '/index.html';
  const rootDir = path.resolve(__dirname);
  const filePath = path.resolve(rootDir, `.${reqPath}`);

  if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function broadcast(room, msg, excludeId = null) {
  const raw = JSON.stringify(msg);
  for (const [id, p] of room.players) {
    if (id !== excludeId && p.ws.readyState === 1) {
      p.ws.send(raw);
    }
  }
}

wss.on('connection', (ws) => {
  const id = String(nextId++);
  let currentRoomCode = null;

  function leaveCurrentRoom() {
    if (!currentRoomCode) return;
    const code = currentRoomCode;
    currentRoomCode = null;
    const room = rooms.get(code);
    if (!room) return;
    room.players.delete(id);
    broadcast(room, { type: 'player_leave', id });
    if (room.players.size === 0) rooms.delete(code);
  }

  function handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'create_room') {
      leaveCurrentRoom();
      const code = makeRoomCode();
      const isPublic = !!msg.isPublic;
      const passcode = isPublic ? '' : String(msg.passcode || '').trim().slice(0, 16);
      rooms.set(code, {
        isPublic,
        passcode,
        players: new Map(),
        tasks: generateRandomTasks(8),
        shadowHp: 100,
        shadowLastBurnAt: 0,
        shadowSabotageAt: 0,
        shadowKills: 0,
        lastStrikeAt: 0,
        roundEndAt: Date.now() + 300000,
        gameOver: false,
      });
      joinRoom(code, msg.name);
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.room || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        ws.send(JSON.stringify({ type: 'join_error', message: `Room "${code}" not found.` }));
        return;
      }
      if (room.gameOver) {
        ws.send(JSON.stringify({ type: 'join_error', message: 'That round has ended. Create a new room to play again.' }));
        return;
      }
      if (!room.isPublic && room.passcode && room.passcode !== String(msg.passcode || '').trim()) {
        ws.send(JSON.stringify({ type: 'join_error', message: 'Wrong passcode for private room.' }));
        return;
      }
      if (room.players.size >= MAX_PLAYERS) {
        ws.send(JSON.stringify({ type: 'join_error', message: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS}).` }));
        return;
      }
      leaveCurrentRoom();
      joinRoom(code, msg.name);
      return;
    }

    function joinRoom(code, rawName) {
      currentRoomCode = code;
      const room = rooms.get(code);
      const name = String(rawName || `Player_${id}`).trim().slice(0, 16) || `Player_${id}`;

      const hasShadow = Array.from(room.players.values()).some((p) => p.role === 'shadow');
      const role = hasShadow ? 'seeker' : 'shadow';
      const spawn = role === 'shadow' ? { x: 0, y: 0.2, z: -42 } : { x: 0, y: 0.2, z: 44 };

      const playerObj = {
        id,
        name,
        ws,
        role,
        x: spawn.x,
        y: spawn.y,
        z: spawn.z,
        yaw: 0,
        ducking: false,
        flashlight: role === 'seeker',
        hp: 100,
        wards: 2,
        wardRechargeAt: 0,
        lastBurnAt: 0,
        lastBashAt: 0,
      };
      room.players.set(id, playerObj);

      ws.send(
        JSON.stringify({
          type: 'init',
          id,
          name,
          role,
          room: code,
          isPublic: room.isPublic,
          tasks: room.tasks,
          shadowHp: room.shadowHp,
          shadowKills: room.shadowKills,
          remainingSec: Math.max(0, Math.ceil((room.roundEndAt - Date.now()) / 1000)),
          players: Array.from(room.players.values()).map(({ ws: _w, ...rest }) => rest),
        })
      );

      broadcast(room, { type: 'player_join', player: { ...playerObj, ws: undefined } }, id);
    }

    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const me = room.players.get(id);
    if (!me) return;

    if (msg.type === 'state') {
      const nx = Number(msg.x);
      const ny = Number(msg.y);
      const nz = Number(msg.z);
      const nyaw = Number(msg.yaw);
      if (Number.isFinite(nx)) me.x = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, nx));
      if (Number.isFinite(ny)) me.y = Math.max(-10, Math.min(30, ny));
      if (Number.isFinite(nz)) me.z = Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, nz));
      if (Number.isFinite(nyaw)) me.yaw = nyaw;
      me.ducking = !!msg.ducking;
      me.flashlight = !!msg.flashlight;
      broadcast(
        room,
        {
          type: 'state',
          id,
          x: me.x,
          y: me.y,
          z: me.z,
          yaw: me.yaw,
          ducking: me.ducking,
          flashlight: me.flashlight,
          hp: me.hp,
        },
        id
      );
    } else if (msg.type === 'task_complete' && !room.gameOver && me.role === 'seeker') {
      const idx = Number(msg.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= room.tasks.length) return;
      const task = room.tasks[idx];
      if (task && !task.done) {
        if (dist2D(me.x, me.z, task.x, task.z) > TASK_REACH) return;
        task.done = true;
        broadcast(room, { type: 'task_update', index: idx, done: true, by: me.name, label: task.label, tasks: room.tasks });
        if (room.tasks.every((t) => t.done)) {
          room.gameOver = true;
          broadcast(room, {
            type: 'gameover',
            winner: 'seekers',
            reason: 'All 8 Tactical Tasks were completed!',
          });
        }
      }
    } else if (msg.type === 'task_sabotage' && !room.gameOver && me.role === 'shadow') {
      const now = Date.now();
      if (now - room.shadowSabotageAt < 5000) return;
      const idx = Number(msg.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= room.tasks.length) return;
      const task = room.tasks[idx];
      if (task && task.done) {
        if (dist2D(me.x, me.z, task.x, task.z) > TASK_REACH) return;
        room.shadowSabotageAt = now;
        task.done = false;
        broadcast(room, { type: 'task_update', index: idx, done: false, by: me.name, label: task.label, tasks: room.tasks });
      }
    } else if ((msg.type === 'burn' || msg.type === 'ward_hit' || msg.type === 'bash_hit') && !room.gameOver && me.role === 'seeker' && me.hp > 0) {
      const now = Date.now();
      const shadow = getShadow(room);
      if (!shadow) return;
      let cap = 4;
      if (msg.type === 'ward_hit') {
        refreshWards(me, now);
        if (me.wards <= 0) return;
        const ex = Number(msg.x);
        const ez = Number(msg.z);
        const hasExplosion = Number.isFinite(ex) && Number.isFinite(ez);
        if (hasExplosion && dist2D(me.x, me.z, ex, ez) > WARD_MAX_THROW_DIST) return;
        const blastX = hasExplosion ? ex : me.x;
        const blastZ = hasExplosion ? ez : me.z;
        if (dist2D(shadow.x, shadow.z, blastX, blastZ) > WARD_BLAST_RADIUS) return;
        me.wards--;
        if (me.wards < 2 && !me.wardRechargeAt) me.wardRechargeAt = now + WARD_RECHARGE_MS;
        cap = 16;
      } else if (msg.type === 'bash_hit') {
        if (now - (me.lastBashAt || 0) < BASH_COOLDOWN_MS) return;
        if (dist2D(me.x, me.z, shadow.x, shadow.z) > BASH_RANGE) return;
        me.lastBashAt = now;
        cap = 8;
      } else {
        if (now - (me.lastBurnAt || 0) < BURN_INTERVAL_MS) return;
        if (dist2D(me.x, me.z, shadow.x, shadow.z) > BURN_RANGE) return;
        me.lastBurnAt = now;
        cap = 4;
      }
      const dmg = Math.min(cap, Math.max(1, Number(msg.amount) || 2));
      room.shadowHp = Math.max(0, room.shadowHp - dmg);
      room.shadowLastBurnAt = now;
      broadcast(room, { type: 'shadow_hp', hp: room.shadowHp });
      if (room.shadowHp <= 0) {
        room.gameOver = true;
        broadcast(room, {
          type: 'gameover',
          winner: 'seekers',
          reason: msg.type === 'ward_hit'
            ? 'The Shadow was banished by a UV Ward!'
            : 'The Shadow was burned away by the light!',
        });
      }
    } else if (msg.type === 'strike' && !room.gameOver && me.role === 'shadow') {
      const now = Date.now();
      if (now - (room.lastStrikeAt || 0) < STRIKE_COOLDOWN_MS) return;
      const target = room.players.get(msg.targetId);
      if (target && target.role === 'seeker' && target.hp > 0) {
        if (dist2D(me.x, me.z, target.x, target.z) > STRIKE_RANGE) return;
        room.lastStrikeAt = now;
        // 3 hits to kill a Seeker (34 dmg per hit)
        target.hp = Math.max(0, target.hp - 34);
        if (target.hp <= 0) {
          room.shadowKills += 1;
        }
        broadcast(room, {
          type: 'seeker_hit',
          attackerId: id,
          targetId: target.id,
          targetName: target.name,
          hp: target.hp,
          shadowKills: room.shadowKills,
        });
        if (room.shadowKills >= 4) {
          room.gameOver = true;
          broadcast(room, {
            type: 'gameover',
            winner: 'shadow',
            reason: 'The Shadow killed 4 Seekers in the dark!',
          });
        } else if (target.hp <= 0) {
          setTimeout(() => {
            if (!room.gameOver && room.players.has(target.id)) {
              target.hp = 100;
              broadcast(room, { type: 'seeker_respawn', targetId: target.id, hp: 100 });
            }
          }, 3000);
        }
      }
    } else if (msg.type === 'ability') {
      broadcast(room, { type: 'ability', id, name: msg.name, x: msg.x, y: msg.y, z: msg.z }, id);
    } else if (msg.type === 'restart') {
      if (!room.gameOver) return;
      room.tasks = generateRandomTasks(8);
      room.shadowHp = 100;
      room.shadowLastBurnAt = 0;
      room.shadowSabotageAt = 0;
      room.shadowKills = 0;
      room.lastStrikeAt = 0;
      room.roundEndAt = Date.now() + 300000;
      room.gameOver = false;

      // Pick a NEW Shadow on restart (prefer someone who wasn't Shadow last round)
      const allPlayers = Array.from(room.players.values());
      const nonShadows = allPlayers.filter((p) => p.role !== 'shadow');
      const pool = nonShadows.length > 0 ? nonShadows : allPlayers;
      const newShadow = pool[Math.floor(Math.random() * pool.length)];

      for (const p of allPlayers) {
        p.hp = 100;
        p.wards = 2;
        p.wardRechargeAt = 0;
        p.lastBurnAt = 0;
        p.lastBashAt = 0;
        p.role = newShadow && p.id === newShadow.id ? 'shadow' : 'seeker';
        p.flashlight = p.role === 'seeker';
        const sp = p.role === 'shadow' ? { x: 0, y: 0.2, z: -42 } : { x: 0, y: 0.2, z: 44 };
        p.x = sp.x;
        p.y = sp.y;
        p.z = sp.z;
      }

      const rolesPayload = allPlayers.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        x: p.x,
        y: p.y,
        z: p.z,
      }));

      broadcast(room, {
        type: 'restart',
        tasks: room.tasks,
        shadowHp: room.shadowHp,
        shadowKills: 0,
        remainingSec: 300,
        players: rolesPayload,
      });
    }
  }

  ws.on('message', (raw) => {
    try {
      handleMessage(raw);
    } catch (err) {
      console.error('Message handler error:', err);
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom();
  });
});

// 1Hz Round Timer Check (5 minutes per round; Seekers win if they survive!)
setInterval(() => {
  const now = Date.now();
  for (const [, room] of rooms) {
    if (room.gameOver || room.players.size === 0) continue;
    const rem = Math.max(0, Math.ceil((room.roundEndAt - now) / 1000));
    broadcast(room, { type: 'timer', remainingSec: rem });
    // Shadow Dark Regeneration: +2 HP/sec when out of light for 5s
    if (room.shadowHp > 0 && room.shadowHp < 100 && now - room.shadowLastBurnAt >= 5000) {
      room.shadowHp = Math.min(100, room.shadowHp + 2);
      broadcast(room, { type: 'shadow_hp', hp: room.shadowHp, regen: true });
    }
    if (rem <= 0) {
      room.gameOver = true;
      broadcast(room, {
        type: 'gameover',
        winner: 'seekers',
        reason: '5 minutes survived! The Shadow ran out of time.',
      });
    }
  }
}, 1000);

server.listen(PORT, () => {
  console.log(`SHADOWASH server running at http://localhost:${PORT}`);
});
