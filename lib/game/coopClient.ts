'use client';

import type {
  ClientToServerMsg,
  CoopChatMessage,
  CoopDamageBroadcast,
  CoopEnemyActionPayload,
  CoopEnemySyncInput,
  CoopEntityState,
  CoopPlayerState,
  CoopSceneState,
  CoopSkillCastPayload,
  ServerToClientMsg,
} from './coopProtocol';
import { getPartyScalingMultiplier, MAX_PLAYERS_PER_ROOM } from './coopProtocol';
import type { ClassId } from './types';

export interface CoopRoomSnapshot {
  connected: boolean;
  reconnecting: boolean;
  roomId: string | null;
  selfId: string | null;
  hostId: string | null;
  maxPlayers: number;
  partyScale: number;
  scene: CoopSceneState | null;
  players: CoopPlayerState[];
  chat: CoopChatMessage[];
  error: string | null;
}

export interface CoopClientCallbacks {
  onSnapshot: (snap: CoopRoomSnapshot) => void;
  onPlayersChanged: (
    players: CoopPlayerState[],
    selfId: string | null,
    hostId: string | null,
    partyScale: number
  ) => void;
  onRemoteSkillCast: (cast: CoopSkillCastPayload) => void;
  onEntityHpSync: (update: CoopDamageBroadcast) => void;
  onInitialEntitiesSync: (
    entities: CoopEntityState[],
    stageKills: number,
    bossSpawned: boolean,
    partyScale: number
  ) => void;
  onWorldStateSync: (
    entities: CoopEntityState[],
    stageKills: number,
    bossSpawned: boolean,
    partyScale: number
  ) => void;
  onEnemyAction: (payload: CoopEnemyActionPayload) => void;
  onSceneChanged: (scene: CoopSceneState, byPlayerName: string) => void;
  onToast: (msg: string) => void;
}

export class CoopClient {
  private ws: WebSocket | null = null;
  private callbacks: CoopClientCallbacks;
  private state: CoopRoomSnapshot = {
    connected: false,
    reconnecting: false,
    roomId: null,
    selfId: null,
    hostId: null,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    partyScale: 1.0,
    scene: null,
    players: [],
    chat: [],
    error: null,
  };
  private desiredJoin: Extract<ClientToServerMsg, { type: 'room:join' }> | null = null;
  private manualDisconnect = false;
  private reconnectTimer: number | null = null;
  private lastStateSentMs = 0;

  constructor(callbacks: CoopClientCallbacks) {
    this.callbacks = callbacks;
  }

  public getSnapshot(): CoopRoomSnapshot {
    return this.state;
  }

  public isConnected(): boolean {
    return this.state.connected && Boolean(this.state.roomId);
  }

  public isHost(): boolean {
    return this.isConnected() && Boolean(this.state.selfId) && this.state.selfId === this.state.hostId;
  }

  public joinRoom(payload: Omit<Extract<ClientToServerMsg, { type: 'room:join' }>, 'type'>): void {
    this.manualDisconnect = false;
    this.clearReconnectTimer();
    this.desiredJoin = { type: 'room:join', ...payload };
    this.state = {
      ...this.state,
      error: null,
      reconnecting: false,
    };
    this.emitSnapshot();

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw(this.desiredJoin);
      return;
    }
    this.openSocket();
  }

  public leaveRoom(): void {
    this.manualDisconnect = true;
    this.desiredJoin = null;
    this.clearReconnectTimer();

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'room:leave' });
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close error
      }
      this.ws = null;
    }

    this.state = {
      connected: false,
      reconnecting: false,
      roomId: null,
      selfId: null,
      hostId: null,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      partyScale: 1.0,
      scene: null,
      players: [],
      chat: [],
      error: null,
    };
    this.callbacks.onPlayersChanged([], null, null, 1.0);
    this.emitSnapshot();
  }

  public sendPlayerState(state: {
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
  }): void {
    if (!this.isConnected() || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastStateSentMs < 55) return;
    this.lastStateSentMs = now;
    this.sendRaw({ type: 'player:state', ...state });
  }

  public sendSkillCast(payload: Omit<Extract<ClientToServerMsg, { type: 'player:skill' }>, 'type'>): void {
    if (!this.isConnected()) return;
    this.sendRaw({ type: 'player:skill', ...payload });
  }

  public sendCombatDamage(
    payload: Omit<Extract<ClientToServerMsg, { type: 'combat:damage' }>, 'type'>
  ): void {
    if (!this.isConnected()) return;
    this.sendRaw({ type: 'combat:damage', ...payload });
  }

  public sendWorldSync(payload: {
    stageKills: number;
    bossSpawned: boolean;
    entities: CoopEnemySyncInput[];
  }): void {
    if (!this.isHost()) return;
    this.sendRaw({ type: 'world:sync', ...payload });
  }

  public sendEnemyAction(payload: CoopEnemyActionPayload): void {
    if (!this.isHost()) return;
    this.sendRaw({ type: 'enemy:action', payload });
  }

  public sendSceneChange(scene: CoopSceneState): void {
    if (!this.isConnected()) return;
    this.state = { ...this.state, scene: { ...scene } };
    this.emitSnapshot();
    this.sendRaw({ type: 'scene:change', scene });
  }

  public sendChat(text: string): void {
    if (!this.isConnected() || !text.trim()) return;
    this.sendRaw({ type: 'chat:send', text });
  }

  public dispose(): void {
    this.leaveRoom();
  }

  private openSocket(): void {
    if (typeof window === 'undefined') return;
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.state = { ...this.state, error: '无法建立联机 WebSocket 连接' };
      this.emitSnapshot();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.state = { ...this.state, reconnecting: false, error: null };
      if (this.desiredJoin) {
        this.sendRaw(this.desiredJoin);
      }
    };

    ws.onmessage = (evt) => {
      if (this.ws !== ws) return;
      let msg: ServerToClientMsg;
      try {
        msg = JSON.parse(String(evt.data)) as ServerToClientMsg;
      } catch {
        return;
      }
      this.handleMessage(msg);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.manualDisconnect || !this.desiredJoin) {
        this.state = { ...this.state, connected: false, reconnecting: false, partyScale: 1.0 };
        this.emitSnapshot();
        return;
      }
      this.state = { ...this.state, connected: false, reconnecting: true };
      this.emitSnapshot();
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  private handleMessage(msg: ServerToClientMsg): void {
    switch (msg.type) {
      case 'room:init': {
        const partyScale =
          typeof msg.partyScale === 'number'
            ? msg.partyScale
            : getPartyScalingMultiplier(msg.players.length);
        this.state = {
          connected: true,
          reconnecting: false,
          roomId: msg.roomId,
          selfId: msg.selfId,
          hostId: msg.hostId,
          maxPlayers: msg.maxPlayers,
          partyScale,
          scene: msg.scene,
          players: msg.players,
          chat: msg.chat,
          error: null,
        };
        this.emitSnapshot();
        this.callbacks.onPlayersChanged(msg.players, msg.selfId, msg.hostId, partyScale);
        if (msg.players.length > 1 && msg.hostId !== msg.selfId) {
          this.callbacks.onSceneChanged(msg.scene, '房主');
        }
        this.callbacks.onInitialEntitiesSync(
          msg.entities,
          msg.stageKills ?? 0,
          Boolean(msg.bossSpawned),
          partyScale
        );
        const scaleNote = partyScale > 1 ? ` · 怪物血攻 ×${partyScale.toFixed(1)}` : '';
        this.callbacks.onToast(
          `已加入联机房间「${msg.roomId}」（${msg.players.length}/${msg.maxPlayers} 人在线${scaleNote}）`
        );
        break;
      }
      case 'room:error': {
        this.state = { ...this.state, error: msg.message };
        if (msg.code === 'ROOM_FULL') {
          this.desiredJoin = null;
          this.manualDisconnect = true;
          this.state = { ...this.state, connected: false, reconnecting: false, partyScale: 1.0 };
        }
        this.emitSnapshot();
        this.callbacks.onToast(msg.message);
        break;
      }
      case 'player:joined': {
        const players = [
          ...this.state.players.filter((p) => p.id !== msg.player.id),
          msg.player,
        ];
        const partyScale =
          typeof msg.partyScale === 'number'
            ? msg.partyScale
            : getPartyScalingMultiplier(players.length);
        this.state = { ...this.state, players, partyScale };
        this.emitSnapshot();
        this.callbacks.onPlayersChanged(players, this.state.selfId, this.state.hostId, partyScale);
        if (msg.entities && msg.entities.length > 0 && !this.isHost()) {
          this.callbacks.onWorldStateSync(msg.entities, 0, false, partyScale);
        }
        this.callbacks.onToast(
          `${msg.player.name} 加入了战场（${players.length}/${this.state.maxPlayers} · 怪物血攻 ×${partyScale.toFixed(1)}）`
        );
        break;
      }
      case 'player:updated': {
        let found = false;
        const players = this.state.players.map((p) => {
          if (p.id === msg.player.id) {
            found = true;
            return msg.player;
          }
          return p;
        });
        if (!found) players.push(msg.player);
        this.state = { ...this.state, players };
        this.emitSnapshot();
        this.callbacks.onPlayersChanged(
          players,
          this.state.selfId,
          this.state.hostId,
          this.state.partyScale
        );
        break;
      }
      case 'player:left': {
        const players = this.state.players
          .filter((p) => p.id !== msg.playerId)
          .map((p) => ({ ...p, isHost: p.id === msg.hostId }));
        const partyScale =
          typeof msg.partyScale === 'number'
            ? msg.partyScale
            : getPartyScalingMultiplier(players.length);
        this.state = { ...this.state, hostId: msg.hostId, players, partyScale };
        this.emitSnapshot();
        this.callbacks.onPlayersChanged(players, this.state.selfId, msg.hostId, partyScale);
        break;
      }
      case 'player:skill': {
        this.callbacks.onRemoteSkillCast(msg.cast);
        break;
      }
      case 'entity:hp': {
        this.callbacks.onEntityHpSync(msg.update);
        break;
      }
      case 'world:state': {
        const partyScale =
          typeof msg.partyScale === 'number' ? msg.partyScale : this.state.partyScale;
        if (partyScale !== this.state.partyScale) {
          this.state = { ...this.state, partyScale };
          this.emitSnapshot();
        }
        this.callbacks.onWorldStateSync(
          msg.entities,
          msg.stageKills ?? 0,
          Boolean(msg.bossSpawned),
          partyScale
        );
        break;
      }
      case 'enemy:action': {
        this.callbacks.onEnemyAction(msg.payload);
        break;
      }
      case 'scene:changed': {
        const partyScale =
          typeof msg.partyScale === 'number' ? msg.partyScale : this.state.partyScale;
        this.state = { ...this.state, scene: msg.scene, partyScale };
        this.emitSnapshot();
        this.callbacks.onSceneChanged(msg.scene, msg.byPlayerName);
        break;
      }
      case 'chat:msg': {
        const chat = [...this.state.chat, msg.message].slice(-40);
        this.state = { ...this.state, chat };
        this.emitSnapshot();
        break;
      }
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.manualDisconnect && this.desiredJoin) {
        this.openSocket();
      }
    }, 1800);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private sendRaw(msg: ClientToServerMsg): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // ignore transient send errors
    }
  }

  private emitSnapshot(): void {
    this.callbacks.onSnapshot({
      ...this.state,
      players: this.state.players.slice(),
      chat: this.state.chat.slice(),
    });
  }
}
