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

function getPublicRoomsList() {
  const list = [];
  for (const [code, r] of rooms) {
    if (r.isPublic) {
      list.push({ code, players: r.players.size, max: 5 });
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
  const filePath = path.join(__dirname, reqPath);

  if (!filePath.startsWith(__dirname)) {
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

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === 'create_room') {
      const code = makeRoomCode();
      const isPublic = !!msg.isPublic;
      const passcode = isPublic ? '' : String(msg.passcode || '').trim().slice(0, 16);
      rooms.set(code, {
        isPublic,
        passcode,
        players: new Map(),
        beacons: Array(10).fill(false),
        shadowHp: 100,
        shadowKills: 0,
        roundEndAt: Date.now() + 300000,
        gameOver: false,
      });
      joinRoom(code, msg.name, '');
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.room || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        ws.send(JSON.stringify({ type: 'join_error', message: `Room "${code}" not found.` }));
        return;
      }
      if (!room.isPublic && room.passcode && room.passcode !== String(msg.passcode || '').trim()) {
        ws.send(JSON.stringify({ type: 'join_error', message: 'Wrong passcode for private room.' }));
        return;
      }
      if (room.players.size >= 5) {
        ws.send(JSON.stringify({ type: 'join_error', message: 'Room is full (5/5).' }));
        return;
      }
      joinRoom(code, msg.name, msg.passcode);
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
          beacons: room.beacons,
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
      me.x = msg.x;
      me.y = msg.y;
      me.z = msg.z;
      me.yaw = msg.yaw;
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
    } else if (msg.type === 'beacon_on' && !room.gameOver && me.role === 'seeker') {
      const idx = msg.index;
      if (idx >= 0 && idx < 10 && !room.beacons[idx]) {
        room.beacons[idx] = true;
        broadcast(room, { type: 'beacon', index: idx, lit: true, by: me.name, beacons: room.beacons });
        if (room.beacons.every(Boolean)) {
          room.gameOver = true;
          broadcast(room, {
            type: 'gameover',
            winner: 'seekers',
            reason: 'All 10 Light Beacons were lit!',
          });
        }
      }
    } else if (msg.type === 'beacon_off' && !room.gameOver && me.role === 'shadow') {
      const idx = msg.index;
      if (idx >= 0 && idx < 10 && room.beacons[idx]) {
        room.beacons[idx] = false;
        broadcast(room, { type: 'beacon', index: idx, lit: false, by: me.name, beacons: room.beacons });
      }
    } else if (msg.type === 'burn' && !room.gameOver) {
      room.shadowHp = Math.max(0, room.shadowHp - (msg.amount || 6));
      broadcast(room, { type: 'shadow_hp', hp: room.shadowHp });
      if (room.shadowHp <= 0) {
        room.gameOver = true;
        broadcast(room, {
          type: 'gameover',
          winner: 'seekers',
          reason: 'The Shadow was burned away by the light!',
        });
      }
    } else if (msg.type === 'strike' && !room.gameOver && me.role === 'shadow') {
      const target = room.players.get(msg.targetId);
      if (target && target.role === 'seeker' && target.hp > 0) {
        // 4 hits to kill a Seeker (25 dmg per hit)
        target.hp = Math.max(0, target.hp - 25);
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
      room.beacons = Array(10).fill(false);
      room.shadowHp = 100;
      room.shadowKills = 0;
      room.roundEndAt = Date.now() + 300000;
      room.gameOver = false;

      // Pick a NEW Shadow on restart (prefer someone who wasn't Shadow last round)
      const allPlayers = Array.from(room.players.values());
      const nonShadows = allPlayers.filter((p) => p.role !== 'shadow');
      const pool = nonShadows.length > 0 ? nonShadows : allPlayers;
      const newShadow = pool[Math.floor(Math.random() * pool.length)];

      for (const p of allPlayers) {
        p.hp = 100;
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
        beacons: room.beacons,
        shadowHp: room.shadowHp,
        shadowKills: 0,
        remainingSec: 300,
        players: rolesPayload,
      });
    }
  });

  ws.on('close', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.players.delete(id);
    broadcast(room, { type: 'player_leave', id });
    if (room.players.size === 0) rooms.delete(currentRoomCode);
  });
});

// 1Hz Round Timer Check (5 minutes per round; Seekers win if they survive!)
setInterval(() => {
  const now = Date.now();
  for (const [, room] of rooms) {
    if (room.gameOver || room.players.size === 0) continue;
    const rem = Math.max(0, Math.ceil((room.roundEndAt - now) / 1000));
    broadcast(room, { type: 'timer', remainingSec: rem });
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
