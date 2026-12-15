import type {
  CoopChatMessage,
  CoopDamageBroadcast,
  CoopEntityState,
  CoopPlayerState,
  CoopRoomSummary,
  CoopSceneState,
  CoopSkillCastPayload,
} from './coopProtocol.ts';
import { MAX_PLAYERS_PER_ROOM } from './coopProtocol.ts';
import type { ClassId } from './types.ts';

const PLAYER_COLORS = ['#47e89b', '#5cb8ff', '#ffbe4d', '#e57dff'];

export interface CoopRoom {
  roomId: string;
  hostId: string;
  scene: CoopSceneState;
  players: Map<string, CoopPlayerState>;
  entities: Map<string, CoopEntityState>;
  chat: CoopChatMessage[];
  createdAt: number;
}

export function sanitizeRoomId(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 16);
  return cleaned || 'ABYSS-1';
}

export function sanitizePlayerName(raw: string, fallbackIndex: number): string {
  const cleaned = raw.trim().replace(/[<>]/g, '').slice(0, 18);
  return cleaned || `勇者${fallbackIndex}`;
}

export function sanitizeChatText(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 160);
}

/**
 * Pure, decoupled server-authoritative Room Manager for up to 4 concurrent co-op players per room.
 * Handles room capacity enforcement, host failover, shared mob/boss HP reconciliation, and party chat.
 */
export class CoopRoomManager {
  private rooms = new Map<string, CoopRoom>();
  private playerToRoom = new Map<string, string>();
  private nextChatSeq = 1;

  public listRooms(): CoopRoomSummary[] {
    const out: CoopRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.players.size === 0) continue;
      const host = room.players.get(room.hostId);
      out.push({
        roomId: room.roomId,
        playerCount: room.players.size,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
        hostName: host?.name ?? '未知队长',
        scene: { ...room.scene },
      });
    }
    return out.sort((a, b) => b.playerCount - a.playerCount || a.roomId.localeCompare(b.roomId));
  }

  public getRoom(roomId: string): CoopRoom | undefined {
    return this.rooms.get(sanitizeRoomId(roomId));
  }

  public getRoomIdForPlayer(playerId: string): string | undefined {
    return this.playerToRoom.get(playerId);
  }

  public joinRoom(params: {
    playerId: string;
    roomId: string;
    playerName: string;
    classId: ClassId;
    level: number;
    hp: number;
    maxHp: number;
    x: number;
    z: number;
    yaw: number;
    zoneName: string;
    scene: CoopSceneState;
  }):
    | { ok: false; code: 'ROOM_FULL'; message: string }
    | {
        ok: true;
        room: CoopRoom;
        player: CoopPlayerState;
        joinChat: CoopChatMessage;
      } {
    const cleanRoomId = sanitizeRoomId(params.roomId);

    if (this.playerToRoom.has(params.playerId)) {
      this.leaveRoom(params.playerId);
    }

    let room = this.rooms.get(cleanRoomId);
    if (!room) {
      room = {
        roomId: cleanRoomId,
        hostId: params.playerId,
        scene: { ...params.scene },
        players: new Map(),
        entities: new Map(),
        chat: [],
        createdAt: Date.now(),
      };
      this.rooms.set(cleanRoomId, room);
    }

    if (room.players.size >= MAX_PLAYERS_PER_ROOM && !room.players.has(params.playerId)) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        message: `房间「${cleanRoomId}」已满（最多 ${MAX_PLAYERS_PER_ROOM} 人同时在线）`,
      };
    }

    const usedColors = new Set(Array.from(room.players.values()).map((p) => p.colorHex));
    const colorHex =
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.players.size % PLAYER_COLORS.length];

    const isHost = room.players.size === 0 || room.hostId === params.playerId;
    if (isHost) room.hostId = params.playerId;

    const player: CoopPlayerState = {
      id: params.playerId,
      name: sanitizePlayerName(params.playerName, room.players.size + 1),
      classId: params.classId,
      level: Math.max(1, Math.min(99, Math.floor(params.level || 1))),
      x: Number.isFinite(params.x) ? params.x : 0,
      z: Number.isFinite(params.z) ? params.z : 0,
      yaw: Number.isFinite(params.yaw) ? params.yaw : 0,
      hp: Math.max(0, Math.round(params.hp || 100)),
      maxHp: Math.max(1, Math.round(params.maxHp || 100)),
      anim: 'idle',
      zoneName: (params.zoneName || '庇护之地').slice(0, 32),
      colorHex,
      isHost,
      alive: (params.hp ?? 1) > 0,
    };

    room.players.set(params.playerId, player);
    this.playerToRoom.set(params.playerId, cleanRoomId);

    const joinChat = this.pushChat(
      room,
      'system',
      '系统',
      `${player.name} 加入了协作小队（${room.players.size}/${MAX_PLAYERS_PER_ROOM}）`,
      true
    );

    return { ok: true, room, player, joinChat };
  }

  public leaveRoom(playerId: string): {
    roomId: string;
    hostId: string;
    remainingPlayerIds: string[];
    leaveChat?: CoopChatMessage;
  } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    this.playerToRoom.delete(playerId);

    const room = this.rooms.get(roomId);
    if (!room) return null;

    const leaving = room.players.get(playerId);
    room.players.delete(playerId);

    if (room.players.size === 0) {
      this.rooms.delete(roomId);
      return { roomId, hostId: '', remainingPlayerIds: [] };
    }

    if (room.hostId === playerId) {
      const nextHost = room.players.values().next().value as CoopPlayerState | undefined;
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.isHost = true;
      }
    }

    const leaveChat = leaving
      ? this.pushChat(
          room,
          'system',
          '系统',
          `${leaving.name} 离开了小队（剩余 ${room.players.size}/${MAX_PLAYERS_PER_ROOM}）`,
          true
        )
      : undefined;

    return {
      roomId,
      hostId: room.hostId,
      remainingPlayerIds: Array.from(room.players.keys()),
      leaveChat,
    };
  }

  public updatePlayerState(
    playerId: string,
    patch: {
      x: number;
      z: number;
      yaw: number;
      hp: number;
      maxHp: number;
      level: number;
      classId: ClassId;
      anim: CoopPlayerState['anim'];
      zoneName: string;
      alive: boolean;
    }
  ): { roomId: string; player: CoopPlayerState } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    const player = room?.players.get(playerId);
    if (!room || !player) return null;

    if (Number.isFinite(patch.x)) player.x = patch.x;
    if (Number.isFinite(patch.z)) player.z = patch.z;
    if (Number.isFinite(patch.yaw)) player.yaw = patch.yaw;
    player.hp = Math.max(0, Math.round(patch.hp));
    player.maxHp = Math.max(1, Math.round(patch.maxHp));
    player.level = Math.max(1, Math.min(99, Math.floor(patch.level)));
    player.classId = patch.classId;
    player.anim = patch.anim;
    player.zoneName = (patch.zoneName || player.zoneName).slice(0, 32);
    player.alive = Boolean(patch.alive);

    return { roomId, player };
  }

  public recordSkillCast(
    playerId: string,
    payload: Omit<CoopSkillCastPayload, 'playerId' | 'playerName'>
  ): { roomId: string; cast: CoopSkillCastPayload } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    const player = room?.players.get(playerId);
    if (!room || !player) return null;

    return {
      roomId,
      cast: {
        ...payload,
        playerId,
        playerName: player.name,
      },
    };
  }

  public applyEntityDamage(
    playerId: string,
    input: {
      syncKey: string;
      damage: number;
      maxHp: number;
      isBoss: boolean;
      isCrit: boolean;
      x: number;
      z: number;
      abyssZoneOrder?: number;
    }
  ): { roomId: string; update: CoopDamageBroadcast; killChat?: CoopChatMessage } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    const player = room?.players.get(playerId);
    if (!room || !player) return null;

    const cleanKey = input.syncKey.trim().slice(0, 80);
    if (!cleanKey) return null;

    const safeMaxHp = Math.max(1, Math.min(10_000_000, Math.round(input.maxHp)));
    const safeDmg = Math.max(1, Math.min(safeMaxHp, Math.round(input.damage)));

    let entity = room.entities.get(cleanKey);
    if (!entity) {
      entity = {
        syncKey: cleanKey,
        hp: safeMaxHp,
        maxHp: safeMaxHp,
        killed: false,
        isBoss: Boolean(input.isBoss),
        abyssZoneOrder: input.abyssZoneOrder,
      };
      room.entities.set(cleanKey, entity);
    }

    if (entity.killed) {
      return null;
    }

    entity.hp = Math.max(0, entity.hp - safeDmg);
    const justKilled = entity.hp <= 0;
    if (justKilled) {
      entity.killed = true;
    }

    let killChat: CoopChatMessage | undefined;
    if (justKilled && entity.isBoss) {
      killChat = this.pushChat(
        room,
        'system',
        '战报',
        `${player.name} 协同小队终结了强敌首领！全队共享首杀荣耀`,
        true
      );
    }

    return {
      roomId,
      update: {
        syncKey: cleanKey,
        hp: entity.hp,
        maxHp: entity.maxHp,
        killed: entity.killed,
        damage: safeDmg,
        isCrit: Boolean(input.isCrit),
        isBoss: entity.isBoss,
        x: Number.isFinite(input.x) ? input.x : 0,
        z: Number.isFinite(input.z) ? input.z : 0,
        byPlayerId: playerId,
        byPlayerName: player.name,
        abyssZoneOrder: entity.abyssZoneOrder,
      },
      killChat,
    };
  }

  public changeScene(
    playerId: string,
    scene: CoopSceneState
  ): { roomId: string; scene: CoopSceneState; byPlayerName: string; sysChat: CoopChatMessage } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    const player = room?.players.get(playerId);
    if (!room || !player) return null;

    const sceneChanged =
      room.scene.mode !== scene.mode ||
      room.scene.actIndex !== scene.actIndex ||
      room.scene.dungeonTier !== scene.dungeonTier ||
      room.scene.pinnacleBossId !== scene.pinnacleBossId;

    room.scene = { ...scene };
    if (sceneChanged) {
      room.entities.clear();
    }

    const modeLabel =
      scene.mode === 'dark_abyss'
        ? `黑暗深渊 · 第 ${scene.abyssZoneOrder || 1} 狱`
        : scene.mode === 'boss_arena'
          ? '巅峰魔神试炼'
          : scene.mode === 'dungeon'
            ? `第 ${scene.dungeonTier} 层秘境地下城`
            : `第 ${scene.actIndex + 1} 幕主线战场`;

    const sysChat = this.pushChat(
      room,
      'system',
      '集结',
      `${player.name} 开启了传送门：全队集结前往「${modeLabel}」`,
      true
    );

    return { roomId, scene: room.scene, byPlayerName: player.name, sysChat };
  }

  public sendChat(
    playerId: string,
    rawText: string
  ): { roomId: string; message: CoopChatMessage } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    const player = room?.players.get(playerId);
    if (!room || !player) return null;

    const text = sanitizeChatText(rawText);
    if (!text) return null;

    const message = this.pushChat(room, player.id, player.name, text, false);
    return { roomId, message };
  }

  private pushChat(
    room: CoopRoom,
    senderId: string,
    senderName: string,
    text: string,
    system: boolean
  ): CoopChatMessage {
    const msg: CoopChatMessage = {
      id: `c_${Date.now()}_${this.nextChatSeq++}`,
      senderId,
      senderName,
      text,
      system,
      ts: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 40) {
      room.chat.shift();
    }
    return msg;
  }
}
