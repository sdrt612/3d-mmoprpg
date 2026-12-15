import type { ClassId } from './types';

export const MAX_PLAYERS_PER_ROOM = 4;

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

export interface CoopEntityState {
  syncKey: string;
  hp: number;
  maxHp: number;
  killed: boolean;
  isBoss: boolean;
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
      isBoss: boolean;
      isCrit: boolean;
      x: number;
      z: number;
      abyssZoneOrder?: number;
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
    }
  | {
      type: 'player:updated';
      player: CoopPlayerState;
    }
  | {
      type: 'player:left';
      playerId: string;
      hostId: string;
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
      type: 'scene:changed';
      scene: CoopSceneState;
      byPlayerName: string;
    }
  | {
      type: 'chat:msg';
      message: CoopChatMessage;
    };
