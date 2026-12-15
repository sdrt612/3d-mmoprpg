import type {
  CoopChatMessage,
  CoopDamageBroadcast,
  CoopEnemyActionPayload,
  CoopEnemySyncInput,
  CoopEntityState,
  CoopPlayerState,
  CoopRoomSummary,
  CoopSceneState,
  CoopSkillCastPayload,
} from './coopProtocol.ts';
import { getPartyScalingMultiplier, MAX_PLAYERS_PER_ROOM } from './coopProtocol.ts';
import type { ClassId } from './types.ts';

const PLAYER_COLORS = ['#47e89b', '#5cb8ff', '#ffbe4d', '#e57dff'];

export interface CoopRoom {
  roomId: string;
  hostId: string;
  scene: CoopSceneState;
  partyScale: number;
  stageKills: number;
  bossSpawned: boolean;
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
 * Handles:
 * - Room capacity enforcement (max 4) & host failover
 * - Dynamic party-size difficulty scaling (1p: 1x, 2p: 1.5x, 3p: 2x, 4p: 3x HP & ATK)
 * - Shared authoritative world entity state (positions, yaw, anims, HP, kills, stage bosses)
 * - Host-relayed enemy telegraphs/attacks & party chat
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
        partyScale: room.partyScale,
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

  /**
   * Proportionally rescales every tracked alive entity in the room when party size changes,
   * preserving exact remaining HP percentage (e.g. a 50% HP Boss stays 50% HP at the new scale).
   */
  private rescaleRoomEntities(room: CoopRoom): number {
    const prevScale = room.partyScale || 1;
    const nextScale = getPartyScalingMultiplier(room.players.size);
    room.partyScale = nextScale;

    if (prevScale === nextScale) return nextScale;

    for (const ent of room.entities.values()) {
      const baseMax =
        ent.baseMaxHp > 0
          ? ent.baseMaxHp
          : Math.max(1, Math.round(ent.maxHp / Math.max(0.5, prevScale)));
      ent.baseMaxHp = baseMax;
      const prevMax = Math.max(1, ent.maxHp);
      const nextMax = Math.max(1, Math.round(baseMax * nextScale));
      if (ent.killed || ent.hp <= 0) {
        ent.maxHp = nextMax;
        ent.hp = 0;
      } else {
        const ratio = Math.max(0, Math.min(1, ent.hp / prevMax));
        ent.maxHp = nextMax;
        ent.hp = Math.max(1, Math.min(nextMax, Math.round(nextMax * ratio)));
      }
    }
    return nextScale;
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
        partyScale: 1.0,
        stageKills: 0,
        bossSpawned: false,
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

    const newScale = this.rescaleRoomEntities(room);
    const scaleTag = newScale > 1 ? ` · 怪物血攻 ×${newScale.toFixed(1)}` : '';

    const joinChat = this.pushChat(
      room,
      'system',
      '系统',
      `${player.name} 加入了协作小队（${room.players.size}/${MAX_PLAYERS_PER_ROOM}${scaleTag}）`,
      true
    );

    return { ok: true, room, player, joinChat };
  }

  public leaveRoom(playerId: string): {
    roomId: string;
    hostId: string;
    partyScale: number;
    entities: CoopEntityState[];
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
      return {
        roomId,
        hostId: '',
        partyScale: 1.0,
        entities: [],
        remainingPlayerIds: [],
      };
    }

    if (room.hostId === playerId) {
      const nextHost = room.players.values().next().value as CoopPlayerState | undefined;
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.isHost = true;
      }
    }

    const newScale = this.rescaleRoomEntities(room);
    const scaleTag = ` · 怪物血攻 ×${newScale.toFixed(1)}`;

    const leaveChat = leaving
      ? this.pushChat(
          room,
          'system',
          '系统',
          `${leaving.name} 离开了小队（剩余 ${room.players.size}/${MAX_PLAYERS_PER_ROOM}${scaleTag}）`,
          true
        )
      : undefined;

    return {
      roomId,
      hostId: room.hostId,
      partyScale: room.partyScale,
      entities: Array.from(room.entities.values()),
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

  /**
   * Host-authoritative world entity position/yaw/anim/meta sync.
   * Only the current room host may submit world:sync.
   * HP and killed state remain strictly server-authoritative so concurrent combat:damage hits never rubber-band.
   */
  public syncWorldEntities(
    playerId: string,
    input: {
      stageKills?: number;
      bossSpawned?: boolean;
      entities: CoopEnemySyncInput[];
    }
  ): {
    roomId: string;
    partyScale: number;
    stageKills: number;
    bossSpawned: boolean;
    entities: CoopEntityState[];
  } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room || room.hostId !== playerId) return null;

    if (typeof input.stageKills === 'number' && Number.isFinite(input.stageKills)) {
      room.stageKills = Math.max(room.stageKills, Math.floor(input.stageKills));
    }
    if (input.bossSpawned) {
      room.bossSpawned = true;
    }

    const syncedBatch: CoopEntityState[] = [];
    const safeList = Array.isArray(input.entities) ? input.entities.slice(0, 140) : [];

    for (const item of safeList) {
      if (!item || typeof item.syncKey !== 'string') continue;
      const cleanKey = item.syncKey.trim().slice(0, 80);
      if (!cleanKey) continue;

      const scale = room.partyScale || 1;
      const baseMax = Math.max(
        1,
        Math.min(
          10_000_000,
          Math.round(
            Number.isFinite(item.baseMaxHp) && item.baseMaxHp > 0
              ? item.baseMaxHp
              : Math.max(1, (item.maxHp || 100) / scale)
          )
        )
      );
      const scaledMax = Math.max(1, Math.round(baseMax * scale));

      let existing = room.entities.get(cleanKey);
      if (!existing) {
        const initHp = item.killed
          ? 0
          : Math.max(0, Math.min(scaledMax, Math.round(item.hp ?? scaledMax)));
        existing = {
          syncKey: cleanKey,
          hp: initHp,
          maxHp: scaledMax,
          baseMaxHp: baseMax,
          killed: Boolean(item.killed || initHp <= 0),
          isBoss: Boolean(item.isBoss),
          isElite: Boolean(item.isElite),
          archetype: item.archetype,
          bossId: item.bossId,
          abyssZoneOrder: item.abyssZoneOrder,
          x: Number.isFinite(item.x) ? Number(item.x.toFixed(2)) : 0,
          z: Number.isFinite(item.z) ? Number(item.z.toFixed(2)) : 0,
          yaw: Number.isFinite(item.yaw) ? Number(item.yaw.toFixed(3)) : 0,
          arcY: Number.isFinite(item.arcY) ? Number((item.arcY ?? 0).toFixed(2)) : 0,
          animState: item.animState ?? 'idle',
          stunned: Boolean(item.stunned),
        };
        room.entities.set(cleanKey, existing);
      } else {
        existing.baseMaxHp = baseMax;
        existing.maxHp = scaledMax;
        if (existing.hp > scaledMax) existing.hp = scaledMax;
        if (Number.isFinite(item.x)) existing.x = Number(item.x.toFixed(2));
        if (Number.isFinite(item.z)) existing.z = Number(item.z.toFixed(2));
        if (Number.isFinite(item.yaw)) existing.yaw = Number(item.yaw.toFixed(3));
        if (Number.isFinite(item.arcY)) existing.arcY = Number((item.arcY ?? 0).toFixed(2));
        existing.animState = item.animState ?? existing.animState ?? 'idle';
        existing.stunned = Boolean(item.stunned);
        if (item.archetype) existing.archetype = item.archetype;
        if (item.bossId) existing.bossId = item.bossId;
        if (item.isElite !== undefined) existing.isElite = Boolean(item.isElite);
        if (item.abyssZoneOrder !== undefined) existing.abyssZoneOrder = item.abyssZoneOrder;
        // Never allow stale world:sync to resurrect a killed entity or raise HP above server-tracked HP
        if (item.killed) {
          existing.killed = true;
          existing.hp = 0;
        }
      }

      syncedBatch.push({ ...existing });
    }

    return {
      roomId,
      partyScale: room.partyScale,
      stageKills: room.stageKills,
      bossSpawned: room.bossSpawned,
      entities: syncedBatch,
    };
  }

  /**
   * Host-authoritative enemy telegraph/attack/projectile event relay.
   */
  public recordEnemyAction(
    playerId: string,
    payload: CoopEnemyActionPayload
  ): { roomId: string; payload: CoopEnemyActionPayload } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room || room.hostId !== playerId) return null;
    if (!payload || typeof payload.syncKey !== 'string') return null;

    if (payload.action === 'stage_boss') {
      room.bossSpawned = true;
    }

    return {
      roomId,
      payload: {
        ...payload,
        syncKey: payload.syncKey.trim().slice(0, 80),
        x: Number.isFinite(payload.x) ? Number(payload.x.toFixed(2)) : 0,
        z: Number.isFinite(payload.z) ? Number(payload.z.toFixed(2)) : 0,
        dirX: Number.isFinite(payload.dirX) ? Number(payload.dirX.toFixed(3)) : 0,
        dirZ: Number.isFinite(payload.dirZ) ? Number(payload.dirZ.toFixed(3)) : 1,
        targetX: Number.isFinite(payload.targetX) ? Number(payload.targetX.toFixed(2)) : 0,
        targetZ: Number.isFinite(payload.targetZ) ? Number(payload.targetZ.toFixed(2)) : 0,
        damage: Math.max(1, Math.round(payload.damage || 1)),
      },
    };
  }

  public applyEntityDamage(
    playerId: string,
    input: {
      syncKey: string;
      damage: number;
      maxHp: number;
      baseMaxHp?: number;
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

    const scale = room.partyScale || 1;
    const baseMax = Math.max(
      1,
      Math.min(
        10_000_000,
        Math.round(
          input.baseMaxHp && Number.isFinite(input.baseMaxHp) && input.baseMaxHp > 0
            ? input.baseMaxHp
            : Math.max(1, input.maxHp / scale)
        )
      )
    );
    const safeMaxHp = Math.max(1, Math.min(30_000_000, Math.round(baseMax * scale)));
    const safeDmg = Math.max(1, Math.min(safeMaxHp, Math.round(input.damage)));

    let entity = room.entities.get(cleanKey);
    if (!entity) {
      entity = {
        syncKey: cleanKey,
        hp: safeMaxHp,
        maxHp: safeMaxHp,
        baseMaxHp: baseMax,
        killed: false,
        isBoss: Boolean(input.isBoss),
        abyssZoneOrder: input.abyssZoneOrder,
        x: Number.isFinite(input.x) ? Number(input.x.toFixed(2)) : undefined,
        z: Number.isFinite(input.z) ? Number(input.z.toFixed(2)) : undefined,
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
      if (!entity.isBoss && room.scene.mode !== 'dark_abyss') {
        room.stageKills += 1;
      }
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
        baseMaxHp: entity.baseMaxHp,
        killed: entity.killed,
        damage: safeDmg,
        isCrit: Boolean(input.isCrit),
        isBoss: entity.isBoss,
        x: Number.isFinite(input.x) ? input.x : (entity.x ?? 0),
        z: Number.isFinite(input.z) ? input.z : (entity.z ?? 0),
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
  ): {
    roomId: string;
    scene: CoopSceneState;
    partyScale: number;
    byPlayerName: string;
    sysChat: CoopChatMessage;
  } | null {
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
      room.stageKills = 0;
      room.bossSpawned = false;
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

    return {
      roomId,
      scene: room.scene,
      partyScale: room.partyScale,
      byPlayerName: player.name,
      sysChat,
    };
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
