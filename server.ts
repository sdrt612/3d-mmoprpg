import http from 'node:http';
import crypto from 'node:crypto';
import next from 'next';
import { WebSocket, WebSocketServer } from 'ws';
import { CoopRoomManager } from './lib/game/coopRooms.ts';
import type { ClientToServerMsg, ServerToClientMsg } from './lib/game/coopProtocol.ts';
import { MAX_PLAYERS_PER_ROOM } from './lib/game/coopProtocol.ts';

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = Number(process.env.PORT || 3000);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

const roomManager = new CoopRoomManager();
const socketsByPlayerId = new Map<string, WebSocket>();
const playerIdBySocket = new WeakMap<WebSocket, string>();

function sendMsg(ws: WebSocket | undefined, msg: ServerToClientMsg) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Ignore transient closed-socket write races
  }
}

function broadcastToRoom(roomId: string, msg: ServerToClientMsg, excludePlayerId?: string) {
  const room = roomManager.getRoom(roomId);
  if (!room) return;
  const payload = JSON.stringify(msg);
  for (const pid of room.players.keys()) {
    if (excludePlayerId && pid === excludePlayerId) continue;
    const sock = socketsByPlayerId.get(pid);
    if (sock && sock.readyState === WebSocket.OPEN) {
      try {
        sock.send(payload);
      } catch {
        // Ignore transient write errors
      }
    }
  }
}

app.prepare().then(() => {
  const nextUpgradeHandler = app.getUpgradeHandler();
  const wss = new WebSocketServer({ noServer: true });

  const server = http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    if (req.method === 'GET' && reqUrl.startsWith('/api/rooms')) {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(
        JSON.stringify({
          maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
          rooms: roomManager.listRooms(),
        })
      );
      return;
    }
    handle(req, res);
  });

  server.on('upgrade', (req, socket, head) => {
    const urlStr = req.url || '/';
    const pathname = urlStr.split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }
    nextUpgradeHandler(req, socket, head);
  });

  wss.on('connection', (ws) => {
    const playerId = `p_${crypto.randomBytes(5).toString('hex')}`;
    socketsByPlayerId.set(playerId, ws);
    playerIdBySocket.set(ws, playerId);

    const handleDisconnect = () => {
      const pid = playerIdBySocket.get(ws);
      if (!pid) return;
      socketsByPlayerId.delete(pid);
      const left = roomManager.leaveRoom(pid);
      if (left && left.remainingPlayerIds.length > 0) {
        broadcastToRoom(left.roomId, {
          type: 'player:left',
          playerId: pid,
          hostId: left.hostId,
          partyScale: left.partyScale,
          entities: left.entities,
        });
        if (left.leaveChat) {
          broadcastToRoom(left.roomId, {
            type: 'chat:msg',
            message: left.leaveChat,
          });
        }
      }
    };

    ws.on('close', handleDisconnect);
    ws.on('error', handleDisconnect);

    ws.on('message', (raw) => {
      let msg: ClientToServerMsg;
      try {
        msg = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8')) as ClientToServerMsg;
      } catch {
        sendMsg(ws, { type: 'room:error', code: 'BAD_MESSAGE', message: '无效的联机数据包' });
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'room:join') {
        const res = roomManager.joinRoom({
          playerId,
          roomId: msg.roomId,
          playerName: msg.playerName,
          classId: msg.classId,
          level: msg.level,
          hp: msg.hp,
          maxHp: msg.maxHp,
          x: msg.x,
          z: msg.z,
          yaw: msg.yaw,
          zoneName: msg.zoneName,
          scene: msg.scene,
        });

        if (!res.ok) {
          sendMsg(ws, { type: 'room:error', code: res.code, message: res.message });
          return;
        }

        const allEntities = Array.from(res.room.entities.values());
        sendMsg(ws, {
          type: 'room:init',
          roomId: res.room.roomId,
          selfId: playerId,
          hostId: res.room.hostId,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
          partyScale: res.room.partyScale,
          stageKills: res.room.stageKills,
          bossSpawned: res.room.bossSpawned,
          scene: { ...res.room.scene },
          players: Array.from(res.room.players.values()),
          entities: allEntities,
          chat: res.room.chat.slice(),
        });

        broadcastToRoom(
          res.room.roomId,
          {
            type: 'player:joined',
            player: res.player,
            partyScale: res.room.partyScale,
            entities: allEntities,
          },
          playerId
        );
        broadcastToRoom(
          res.room.roomId,
          { type: 'chat:msg', message: res.joinChat },
          playerId
        );
      } else if (msg.type === 'player:state') {
        const updated = roomManager.updatePlayerState(playerId, msg);
        if (updated) {
          broadcastToRoom(
            updated.roomId,
            { type: 'player:updated', player: updated.player },
            playerId
          );
        }
      } else if (msg.type === 'player:skill') {
        const castRes = roomManager.recordSkillCast(playerId, {
          skillId: msg.skillId,
          x: msg.x,
          z: msg.z,
          targetX: msg.targetX,
          targetZ: msg.targetZ,
          accentColor: msg.accentColor,
          radius: msg.radius,
          kind: msg.kind,
        });
        if (castRes) {
          broadcastToRoom(
            castRes.roomId,
            { type: 'player:skill', cast: castRes.cast },
            playerId
          );
        }
      } else if (msg.type === 'world:sync') {
        const syncRes = roomManager.syncWorldEntities(playerId, {
          stageKills: msg.stageKills,
          bossSpawned: msg.bossSpawned,
          entities: msg.entities,
        });
        if (syncRes) {
          broadcastToRoom(
            syncRes.roomId,
            {
              type: 'world:state',
              partyScale: syncRes.partyScale,
              stageKills: syncRes.stageKills,
              bossSpawned: syncRes.bossSpawned,
              entities: syncRes.entities,
            },
            playerId
          );
        }
      } else if (msg.type === 'enemy:action') {
        const actRes = roomManager.recordEnemyAction(playerId, msg.payload);
        if (actRes) {
          broadcastToRoom(
            actRes.roomId,
            {
              type: 'enemy:action',
              payload: actRes.payload,
            },
            playerId
          );
        }
      } else if (msg.type === 'combat:damage') {
        const dmgRes = roomManager.applyEntityDamage(playerId, msg);
        if (dmgRes) {
          broadcastToRoom(dmgRes.roomId, {
            type: 'entity:hp',
            update: dmgRes.update,
          });
          if (dmgRes.killChat) {
            broadcastToRoom(dmgRes.roomId, {
              type: 'chat:msg',
              message: dmgRes.killChat,
            });
          }
        }
      } else if (msg.type === 'scene:change') {
        const ch = roomManager.changeScene(playerId, msg.scene);
        if (ch) {
          broadcastToRoom(
            ch.roomId,
            {
              type: 'scene:changed',
              scene: ch.scene,
              byPlayerName: ch.byPlayerName,
              partyScale: ch.partyScale,
            },
            playerId
          );
          broadcastToRoom(ch.roomId, {
            type: 'chat:msg',
            message: ch.sysChat,
          });
        }
      } else if (msg.type === 'chat:send') {
        const chatRes = roomManager.sendChat(playerId, msg.text);
        if (chatRes) {
          broadcastToRoom(chatRes.roomId, {
            type: 'chat:msg',
            message: chatRes.message,
          });
        }
      } else if (msg.type === 'room:leave') {
        const left = roomManager.leaveRoom(playerId);
        if (left && left.remainingPlayerIds.length > 0) {
          broadcastToRoom(left.roomId, {
            type: 'player:left',
            playerId,
            hostId: left.hostId,
            partyScale: left.partyScale,
            entities: left.entities,
          });
          if (left.leaveChat) {
            broadcastToRoom(left.roomId, {
              type: 'chat:msg',
              message: left.leaveChat,
            });
          }
        }
      }
    });
  });

  server.listen(port, hostname, () => {
    console.log(
      `> Ready on http://${hostname}:${port} (WebSocket /ws co-op active, max ${MAX_PLAYERS_PER_ROOM} players/room)`
    );
  });
});
