import type { ClassId, EnemyArchetypeId } from './types';

export const MAX_PLAYERS_PER_ROOM = 4;

/**
 * Dynamic co-op difficulty multiplier applied on top of existing monster/boss HP & ATK:
 * 1 player -> 1.0x | 2 players -> 1.5x | 3 players -> 2.0x | 4 players -> 3.0x
 */
export function getPartyScalingMultiplier(playerCount: number): number {
  const count = Math.max(1, Math.min(MAX_PLAYERS_PER_ROOM, Math.floor(playerCount || 1)));
  if (count >= 4) return 3.0;
  if (count === 3) return 2.0;
  if (count === 2) return 1.5;
  return 1.0;
}

export type CoopSceneMode = 'campaign' | 'dungeon' | 'boss_arena' | 'dark_abyss';

export interface CoopSceneState {
  mode: CoopSceneMode;
  actIndex: number;
  dungeonTier: number;
  abyssZoneOrder: number;
  pinnacleBossId: string;
}

export interface CoopPlayerState {
  id: string;
  name: string;
  classId: ClassId;
  level: number;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  anim: 'idle' | 'run' | 'attack' | 'dodge';
  zoneName: string;
  colorHex: string;
  isHost: boolean;
  alive: boolean;
}

export type CoopEnemyAnimState =
  | 'idle'
  | 'walk'
  | 'windup'
  | 'cast'
  | 'charge'
  | 'leap'
  | 'breath'
  | 'stunned';

export interface CoopEntityState {
  syncKey: string;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  killed: boolean;
  isBoss: boolean;
  isElite?: boolean;
  archetype?: EnemyArchetypeId;
  bossId?: string;
  abyssZoneOrder?: number;
  x?: number;
  z?: number;
  yaw?: number;
  arcY?: number;
  animState?: CoopEnemyAnimState;
  stunned?: boolean;
}

export interface CoopEnemySyncInput {
  syncKey: string;
  x: number;
  z: number;
  yaw: number;
  arcY?: number;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  killed: boolean;
  isBoss: boolean;
  isElite?: boolean;
  archetype?: EnemyArchetypeId;
  bossId?: string;
  abyssZoneOrder?: number;
  animState: CoopEnemyAnimState;
  stunned: boolean;
}

export interface CoopEnemyActionPayload {
  syncKey: string;
  action: 'windup' | 'resolve' | 'ranged' | 'melee' | 'stage_boss';
  windupKind?: string;
  duration?: number;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  targetX: number;
  targetZ: number;
  damage: number;
  bossId?: string;
  abyssZoneOrder?: number;
}

export interface CoopChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  system?: boolean;
  ts: number;
}

export interface CoopRoomSummary {
  roomId: string;
  playerCount: number;
  maxPlayers: number;
  partyScale: number;
  hostName: string;
  scene: CoopSceneState;
}

export interface CoopSkillCastPayload {
  playerId: string;
  playerName: string;
  skillId: string;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  accentColor: string;
  radius: number;
  kind: string;
}

export interface CoopDamageBroadcast {
  syncKey: string;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  killed: boolean;
  damage: number;
  isCrit: boolean;
  isBoss: boolean;
  x: number;
  z: number;
  byPlayerId: string;
  byPlayerName: string;
  abyssZoneOrder?: number;
}

export type ClientToServerMsg =
  | {
      type: 'room:join';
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
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'player:state';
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
  | {
      type: 'player:skill';
      skillId: string;
      x: number;
      z: number;
      targetX: number;
      targetZ: number;
      accentColor: string;
      radius: number;
      kind: string;
    }
  | {
      type: 'combat:damage';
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
  | {
      type: 'world:sync';
      stageKills?: number;
      bossSpawned?: boolean;
      entities: CoopEnemySyncInput[];
    }
  | {
      type: 'enemy:action';
      payload: CoopEnemyActionPayload;
    }
  | {
      type: 'scene:change';
      scene: CoopSceneState;
    }
  | {
      type: 'chat:send';
      text: string;
    };

export type ServerToClientMsg =
  | {
      type: 'room:init';
      roomId: string;
      selfId: string;
      hostId: string;
      maxPlayers: number;
      partyScale: number;
      stageKills: number;
      bossSpawned: boolean;
      scene: CoopSceneState;
      players: CoopPlayerState[];
      entities: CoopEntityState[];
      chat: CoopChatMessage[];
    }
  | {
      type: 'room:error';
      code: 'ROOM_FULL' | 'NOT_IN_ROOM' | 'BAD_MESSAGE';
      message: string;
    }
  | {
      type: 'player:joined';
      player: CoopPlayerState;
      partyScale: number;
      entities: CoopEntityState[];
    }
  | {
      type: 'player:updated';
      player: CoopPlayerState;
    }
  | {
      type: 'player:left';
      playerId: string;
      hostId: string;
      partyScale: number;
      entities: CoopEntityState[];
    }
  | {
      type: 'player:skill';
      cast: CoopSkillCastPayload;
    }
  | {
      type: 'entity:hp';
      update: CoopDamageBroadcast;
    }
  | {
      type: 'world:state';
      partyScale: number;
      stageKills: number;
      bossSpawned: boolean;
      entities: CoopEntityState[];
    }
  | {
      type: 'enemy:action';
      payload: CoopEnemyActionPayload;
    }
  | {
      type: 'scene:changed';
      scene: CoopSceneState;
      byPlayerName: string;
      partyScale: number;
    }
  | {
      type: 'chat:msg';
      message: CoopChatMessage;
    };
