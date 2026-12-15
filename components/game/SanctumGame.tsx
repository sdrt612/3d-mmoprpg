'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACTS,
  createInitialCampTradeOffers,
  createInitialMarketListings,
  createStarterEquipment,
  PINNACLE_BOSSES,
  SET_ITEMS,
  SKILLS,
} from '@/lib/game/data';
import {
  allocateSkill,
  applyExperience,
  computeHeroStats,
  createPlayerMarketListing,
  executeCampDirectTrade,
  executeMarketPurchase,
  toggleSupportGem,
  xpRequiredForLevel,
} from '@/lib/game/rules';
import { SanctumArpgEngine } from '@/lib/game/engine';
import { CoopClient, type CoopRoomSnapshot } from '@/lib/game/coopClient';
import { MAX_PLAYERS_PER_ROOM, type CoopPlayerState } from '@/lib/game/coopProtocol';
import type {
  ActivePanel,
  ClassId,
  DamageNumberEvent,
  EquipmentItem,
  EquipSlot,
  GameScreenState,
  HeroSaveState,
  RuntimeHudSnapshot,
  SupportGemId,
} from '@/lib/game/types';
import { TitleScreen } from './TitleScreen';
import { GameHud } from './GameHud';
import { GamePanels, StatusModal } from './GamePanels';

const SAVE_STORAGE_KEY = 'sanctum_of_ash_save_v2';
const COOP_NAME_KEY = 'sanctum_coop_name_v1';

const INITIAL_COOP_SNAPSHOT: CoopRoomSnapshot = {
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

const STARTER_GEM_BY_CLASS: Record<ClassId, SupportGemId> = {
  barbarian: 'ignite',
  sorceress: 'multishot',
  necromancer: 'multishot',
  paladin: 'aoe',
};

function createFreshSave(classId: ClassId): HeroSaveState {
  const starterSkills: Record<string, number> = {};
  const starterGems: Record<string, SupportGemId[]> = {};
  for (const sk of SKILLS) {
    if (sk.classId === classId && sk.tier === 0 && !sk.isPassive) {
      starterSkills[sk.id] = 1;
      if (sk.hotbarSlot === 0) {
        starterGems[sk.id] = [STARTER_GEM_BY_CLASS[classId]];
      }
    }
  }
  // Seed 1 starter class set piece in backpack so players can feel set progression early
  const starterSetGift = SET_ITEMS.find((i) => i.classReq === classId);

  return {
    classId,
    level: 1,
    xp: 0,
    gold: 680,
    skillPoints: 5,
    skillRanks: starterSkills,
    skillGems: starterGems,
    equipped: createStarterEquipment(classId),
    inventory: starterSetGift
      ? [{ ...starterSetGift, id: `${starterSetGift.id}_gift` }]
      : [],
    hpPotions: 5,
    manaPotions: 5,
    highestUnlockedAct: 0,
    completedActs: [],
    highestDungeonTier: 1,
    killsTotal: 0,
    bossesSlain: [],
    marketListings: createInitialMarketListings(),
    tradeOffers: createInitialCampTradeOffers(),
  };
}

function createInitialHud(save: HeroSaveState): RuntimeHudSnapshot {
  const stats = computeHeroStats(
    save.classId,
    save.level,
    save.equipped,
    save.skillRanks
  );
  const act = ACTS[0];
  return {
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    mana: stats.maxMana,
    maxMana: stats.maxMana,
    level: save.level,
    xp: save.xp,
    xpNeeded: xpRequiredForLevel(save.level),
    gold: save.gold,
    hpPotions: save.hpPotions,
    manaPotions: save.manaPotions,
    dodgeCooldown: 0,
    dodgeCooldownTotal: 1.35,
    isDodging: false,
    activeBuffText: null,
    mode: 'campaign',
    actIndex: 0,
    dungeonTier: 1,
    zoneName: `${act.roman} · ${act.name}`,
    zoneSubtitle: act.subtitle,
    objectiveText: `净化区域恶魔，逼迫${act.boss.name}现身`,
    objectiveProgress: 0,
    objectiveTarget: act.killObjective,
    bossActive: false,
    bossName: '',
    bossTitle: '',
    bossHp: 0,
    bossMaxHp: 1,
    bossStagger: 0,
    bossMaxStagger: 160,
    bossStunned: false,
    bossAilments: [],
    skills: [],
    comboCount: 0,
    groundLootCount: 0,
    nearbyLootName: null,
    minimapEntities: [],
    worldRadius: 56,
    runOutcome: null,
    toastMessage: null,
    coopPartyScale: 1.0,
  };
}

export function SanctumGame() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SanctumArpgEngine | null>(null);
  const coopRef = useRef<CoopClient | null>(null);

  const [saveState, setSaveState] = useState<HeroSaveState>(() =>
    createFreshSave('barbarian')
  );
  const [hasSavedProgress, setHasSavedProgress] = useState(false);
  const [screenState, setScreenState] = useState<GameScreenState>('title');
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<RuntimeHudSnapshot>(() =>
    createInitialHud(createFreshSave('barbarian'))
  );
  const [damageNumbers, setDamageNumbers] = useState<DamageNumberEvent[]>([]);
  const [coopSnap, setCoopSnap] = useState<CoopRoomSnapshot>(INITIAL_COOP_SNAPSHOT);
  const [playerName, setPlayerName] = useState<string>('深渊远征者');

  // Refs so Three.js engine callbacks stay stable without re-mounting WebGL
  const saveRef = useRef(saveState);
  const screenRef = useRef(screenState);
  const panelRef = useRef(activePanel);
  const playerNameRef = useRef(playerName);

  useEffect(() => {
    saveRef.current = saveState;
  }, [saveState]);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    screenRef.current = screenState;
  }, [screenState]);

  useEffect(() => {
    panelRef.current = activePanel;
  }, [activePanel]);

  const stats = useMemo(
    () =>
      computeHeroStats(
        saveState.classId,
        saveState.level,
        saveState.equipped,
        saveState.skillRanks
      ),
    [saveState.classId, saveState.level, saveState.equipped, saveState.skillRanks]
  );

  const persistSave = useCallback((next: HeroSaveState) => {
    setSaveState(next);
    saveRef.current = next;
    engineRef.current?.syncSaveState(next);
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(next));
      setHasSavedProgress(true);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  // Load saved progress from localStorage once on client mount & check ?autostart=1 / ?abyss / ?room
  useEffect(() => {
    document.body.dataset.state = 'title';
    const params = new URLSearchParams(window.location.search);
    const classParam = params.get('class');
    const validClassParam: ClassId | null =
      classParam === 'barbarian' ||
      classParam === 'sorceress' ||
      classParam === 'necromancer' ||
      classParam === 'paladin'
        ? classParam
        : null;

    let initialName = params.get('name')?.trim().slice(0, 16) || '';
    if (!initialName) {
      try {
        initialName = localStorage.getItem(COOP_NAME_KEY)?.trim() || '';
      } catch {
        // ignore storage errors
      }
    }
    if (!initialName) {
      initialName = `勇者${Math.floor(100 + Math.random() * 899)}`;
    }
    playerNameRef.current = initialName;
    queueMicrotask(() => setPlayerName(initialName));

    let loadedSave: HeroSaveState | null = null;
    if (validClassParam) {
      loadedSave = createFreshSave(validClassParam);
      saveRef.current = loadedSave;
      queueMicrotask(() => setSaveState(loadedSave!));
    } else {
      try {
        const raw = localStorage.getItem(SAVE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as HeroSaveState;
          if (parsed && parsed.classId && parsed.equipped) {
            const normalized: HeroSaveState = {
              ...parsed,
              skillGems: parsed.skillGems ?? {},
            };
            loadedSave = normalized;
            saveRef.current = normalized;
            queueMicrotask(() => {
              setSaveState(normalized);
              setHasSavedProgress(true);
            });
          }
        }
      } catch {
        // ignore corrupted save
      }
    }

    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialForEngine = loadedSave ?? saveRef.current;

    const coopClient = new CoopClient({
      onSnapshot: (snap) => setCoopSnap(snap),
      onPlayersChanged: (players, selfId, hostId, partyScale) => {
        engineRef.current?.syncRemotePlayers(players, selfId);
        engineRef.current?.setCoopAuthority(
          Boolean(selfId),
          Boolean(selfId && hostId && selfId === hostId),
          partyScale
        );
      },
      onRemoteSkillCast: (cast) => {
        engineRef.current?.playRemoteSkillVfx(cast);
      },
      onEntityHpSync: (update) => {
        engineRef.current?.applyRemoteEntityHp(update);
      },
      onInitialEntitiesSync: (entities, stageKills, bossSpawned, partyScale) => {
        engineRef.current?.applyInitialEntitiesSync(
          entities,
          stageKills,
          bossSpawned,
          partyScale
        );
      },
      onWorldStateSync: (entities, stageKills, bossSpawned, partyScale) => {
        engineRef.current?.applyWorldStateSync(entities, stageKills, bossSpawned, partyScale);
      },
      onEnemyAction: (payload) => {
        engineRef.current?.applyRemoteEnemyAction(payload);
      },
      onSceneChanged: (scene, byPlayerName) => {
        engineRef.current?.applyCoopScene(scene, byPlayerName);
      },
      onToast: (msg) => {
        engineRef.current?.showToast(msg);
      },
    });
    coopRef.current = coopClient;

    const engine = new SanctumArpgEngine(mount, initialForEngine, {
      onHudUpdate: (snap) => setHud(snap),
      onDamageNumber: (evt) => {
        setDamageNumbers((prev) => [...prev.slice(-14), evt]);
        window.setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((item) => item.id !== evt.id));
        }, 720);
      },
      onLootPickedUp: (item) => {
        const cur = saveRef.current;
        if (cur.inventory.length >= 24) {
          engineRef.current?.showToast('行囊已满，自动出售换取金币');
          const next = { ...cur, gold: cur.gold + Math.round(item.valueGold * 0.6) };
          persistSave(next);
          return;
        }
        const next = { ...cur, inventory: [item, ...cur.inventory] };
        persistSave(next);
      },
      onGoldGained: (amount) => {
        const cur = saveRef.current;
        persistSave({ ...cur, gold: cur.gold + amount, killsTotal: cur.killsTotal + 1 });
      },
      onXpGained: (amount) => {
        const cur = saveRef.current;
        const res = applyExperience(cur.level, cur.xp, cur.skillPoints, amount);
        const next = {
          ...cur,
          level: res.level,
          xp: res.xp,
          skillPoints: res.skillPoints,
        };
        persistSave(next);
        if (res.leveledUp) {
          engineRef.current?.audio.playLevelUp();
          engineRef.current?.showToast(`等级提升至 Lv.${res.level}！获得 +2 技能点（按 K 分配）`);
        }
      },
      onPotionUsed: (kind) => {
        const cur = saveRef.current;
        persistSave({
          ...cur,
          hpPotions: kind === 'hp' ? Math.max(0, cur.hpPotions - 1) : cur.hpPotions,
          manaPotions: kind === 'mana' ? Math.max(0, cur.manaPotions - 1) : cur.manaPotions,
        });
      },
      onActBossDefeated: (actIdx, bossId) => {
        const cur = saveRef.current;
        const completed = cur.completedActs.includes(actIdx)
          ? cur.completedActs
          : [...cur.completedActs, actIdx];
        const bosses = cur.bossesSlain.includes(bossId)
          ? cur.bossesSlain
          : [...cur.bossesSlain, bossId];
        persistSave({
          ...cur,
          completedActs: completed,
          bossesSlain: bosses,
          highestUnlockedAct: Math.min(ACTS.length - 1, Math.max(cur.highestUnlockedAct, actIdx + 1)),
        });
      },
      onDungeonCleared: (tier) => {
        const cur = saveRef.current;
        persistSave({
          ...cur,
          highestDungeonTier: Math.max(cur.highestDungeonTier, tier),
        });
      },
      onGameStateChange: (nextState) => {
        setScreenState(nextState);
        screenRef.current = nextState;
      },
      onLocalPlayerState: (st) => {
        coopRef.current?.sendPlayerState(st);
      },
      onLocalSkillCast: (cast) => {
        coopRef.current?.sendSkillCast(cast);
      },
      onLocalEntityDamage: (dmg) => {
        coopRef.current?.sendCombatDamage(dmg);
      },
      onLocalWorldSync: (payload) => {
        coopRef.current?.sendWorldSync(payload);
      },
      onLocalEnemyAction: (payload) => {
        coopRef.current?.sendEnemyAction(payload);
      },
    });

    engineRef.current = engine;

    const abyssParam = params.get('abyss');
    const bossParam = params.get('boss');
    const roomParam = params.get('room')?.trim();

    if (abyssParam) {
      if (abyssParam === 'map') {
        engine.enterDarkAbyss(1);
        engine.setScreenState('playing');
        queueMicrotask(() => setActivePanel('abyss'));
      } else if (abyssParam === 'all' || abyssParam === '0') {
        engine.enterDarkAbyss();
        engine.setScreenState('playing');
      } else {
        const orderNum = Number(abyssParam);
        engine.enterDarkAbyss(Number.isFinite(orderNum) && orderNum >= 1 && orderNum <= 8 ? orderNum : 1);
        engine.setScreenState('playing');
      }
    } else if (bossParam === 'demonfire' || bossParam === 'boss_demonfire') {
      engine.enterBossArena('boss_demonfire');
      engine.setScreenState('playing');
    } else if (bossParam === 'crab' || bossParam === 'boss_abyssal_crab') {
      engine.enterBossArena('boss_abyssal_crab');
      engine.setScreenState('playing');
    } else if (params.get('autostart') === '1' || roomParam) {
      engine.setScreenState('playing');
    }

    if (roomParam) {
      const localSync = engine.getLocalPlayerSyncState();
      coopClient.joinRoom({
        roomId: roomParam,
        playerName: initialName,
        ...localSync,
        scene: engine.getCoopSceneState(),
      });
    }

    return () => {
      coopClient.dispose();
      coopRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, [persistSave]);

  // Global keyboard shortcuts for drawers, mute, and pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (screenRef.current === 'playing') {
        if (e.code === 'Escape') {
          e.preventDefault();
          if (panelRef.current) {
            setActivePanel(null);
          } else {
            engineRef.current?.setScreenState('paused');
          }
        } else if (e.code === 'KeyP') {
          e.preventDefault();
          setActivePanel(null);
          engineRef.current?.setScreenState('paused');
        } else if (e.code === 'KeyI') {
          setActivePanel((p) => (p === 'inventory' ? null : 'inventory'));
        } else if (e.code === 'KeyK') {
          setActivePanel((p) => (p === 'skills' ? null : 'skills'));
        } else if (e.code === 'KeyM') {
          setActivePanel((p) => (p === 'acts' ? null : 'acts'));
        } else if (e.code === 'KeyG') {
          setActivePanel((p) => (p === 'dungeon' ? null : 'dungeon'));
        } else if (e.code === 'KeyN') {
          setActivePanel((p) => (p === 'abyss' ? null : 'abyss'));
        } else if (e.code === 'KeyB') {
          setActivePanel((p) => (p === 'bosses' ? null : 'bosses'));
        } else if (e.code === 'KeyU') {
          setActivePanel((p) => (p === 'coop' ? null : 'coop'));
        } else if (e.code === 'KeyT') {
          setActivePanel((p) => (p === 'trade' ? null : 'trade'));
        }
      } else if (screenRef.current === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          engineRef.current?.setScreenState('playing');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // === Handlers ===
  const handleSelectClass = useCallback((cls: ClassId) => {
    const fresh = createFreshSave(cls);
    setSaveState(fresh);
    saveRef.current = fresh;
    engineRef.current?.syncSaveState(fresh, true);
  }, []);

  const handleStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActivePanel(null);
    engineRef.current?.setScreenState('playing');
  }, []);

  const handleResetSave = useCallback(() => {
    localStorage.removeItem(SAVE_STORAGE_KEY);
    setHasSavedProgress(false);
    const fresh = createFreshSave(saveRef.current.classId);
    setSaveState(fresh);
    saveRef.current = fresh;
    engineRef.current?.syncSaveState(fresh, true);
  }, []);

  const handleEquipItem = useCallback(
    (item: EquipmentItem) => {
      const cur = saveRef.current;
      const previous = cur.equipped[item.slot];
      const remaining = cur.inventory.filter((i) => i.id !== item.id);
      if (previous) remaining.push(previous);
      persistSave({
        ...cur,
        equipped: { ...cur.equipped, [item.slot]: item },
        inventory: remaining,
      });
      engineRef.current?.showToast(`已装备「${item.name}」`);
    },
    [persistSave]
  );

  const handleUnequipSlot = useCallback(
    (slot: EquipSlot) => {
      const cur = saveRef.current;
      const item = cur.equipped[slot];
      if (!item || cur.inventory.length >= 24) return;
      const nextEq = { ...cur.equipped };
      delete nextEq[slot];
      persistSave({
        ...cur,
        equipped: nextEq,
        inventory: [item, ...cur.inventory],
      });
    },
    [persistSave]
  );

  const handleSellItem = useCallback(
    (itemId: string) => {
      const cur = saveRef.current;
      const item = cur.inventory.find((i) => i.id === itemId);
      if (!item) return;
      const sellGold = Math.round(item.valueGold * 0.6);
      persistSave({
        ...cur,
        gold: cur.gold + sellGold,
        inventory: cur.inventory.filter((i) => i.id !== itemId),
      });
      engineRef.current?.showToast(`已出售「${item.name}」获得 ${sellGold}G`);
    },
    [persistSave]
  );

  const handleBuyPotions = useCallback(
    (kind: 'hp' | 'mana') => {
      const cur = saveRef.current;
      if (cur.gold < 40) {
        engineRef.current?.showToast('金币不足（需要 40G）');
        return;
      }
      persistSave({
        ...cur,
        gold: cur.gold - 40,
        hpPotions: kind === 'hp' ? cur.hpPotions + 2 : cur.hpPotions,
        manaPotions: kind === 'mana' ? cur.manaPotions + 2 : cur.manaPotions,
      });
      engineRef.current?.audio.playPotion();
    },
    [persistSave]
  );

  const handleUpgradeSkill = useCallback(
    (skillId: string) => {
      const cur = saveRef.current;
      const res = allocateSkill(cur.classId, skillId, cur.skillRanks, cur.skillPoints);
      if (!res.upgraded) return;
      persistSave({
        ...cur,
        skillRanks: res.skillRanks,
        skillPoints: res.availablePoints,
      });
      engineRef.current?.audio.playLevelUp();
    },
    [persistSave]
  );

  const handleToggleSupportGem = useCallback(
    (skillId: string, gemId: SupportGemId) => {
      const cur = saveRef.current;
      const nextGems = toggleSupportGem(cur.skillGems ?? {}, skillId, gemId, 2);
      persistSave({
        ...cur,
        skillGems: nextGems,
      });
      engineRef.current?.audio.playPotion();
    },
    [persistSave]
  );

  const handleTravelAct = useCallback((actIdx: number) => {
    setActivePanel(null);
    engineRef.current?.loadCampaignAct(actIdx, true);
    engineRef.current?.setScreenState('playing');
    if (engineRef.current && coopRef.current?.isConnected()) {
      coopRef.current.sendSceneChange(engineRef.current.getCoopSceneState());
    }
  }, []);

  const handleEnterDungeon = useCallback((tier: number) => {
    setActivePanel(null);
    engineRef.current?.enterDungeonRift(tier);
    engineRef.current?.setScreenState('playing');
    if (engineRef.current && coopRef.current?.isConnected()) {
      coopRef.current.sendSceneChange(engineRef.current.getCoopSceneState());
    }
  }, []);

  const handleEnterBossArena = useCallback((bossId: string) => {
    setActivePanel(null);
    engineRef.current?.enterBossArena(bossId);
    engineRef.current?.setScreenState('playing');
    if (engineRef.current && coopRef.current?.isConnected()) {
      coopRef.current.sendSceneChange(engineRef.current.getCoopSceneState());
    }
  }, []);

  const handleEnterDarkAbyss = useCallback((zoneOrder?: number) => {
    setActivePanel(null);
    engineRef.current?.enterDarkAbyss(zoneOrder);
    engineRef.current?.setScreenState('playing');
    if (engineRef.current && coopRef.current?.isConnected()) {
      coopRef.current.sendSceneChange(engineRef.current.getCoopSceneState());
    }
  }, []);

  const handleReturnCampaign = useCallback(() => {
    setActivePanel(null);
    engineRef.current?.loadCampaignAct(saveRef.current.highestUnlockedAct, true);
    engineRef.current?.setScreenState('playing');
    if (engineRef.current && coopRef.current?.isConnected()) {
      coopRef.current.sendSceneChange(engineRef.current.getCoopSceneState());
    }
  }, []);

  const handleChangePlayerName = useCallback((name: string) => {
    const cleaned = name.slice(0, 16);
    setPlayerName(cleaned);
    playerNameRef.current = cleaned;
    try {
      localStorage.setItem(COOP_NAME_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleJoinCoopRoom = useCallback((roomId: string) => {
    const eng = engineRef.current;
    const client = coopRef.current;
    if (!eng || !client) return;
    const localSync = eng.getLocalPlayerSyncState();
    client.joinRoom({
      roomId: roomId.trim() || 'ABYSS1',
      playerName: playerNameRef.current.trim() || '深渊远征者',
      ...localSync,
      scene: eng.getCoopSceneState(),
    });
  }, []);

  const handleLeaveCoopRoom = useCallback(() => {
    coopRef.current?.leaveRoom();
    engineRef.current?.showToast('已退出多人联机房间');
  }, []);

  const handleSendCoopChat = useCallback((text: string) => {
    coopRef.current?.sendChat(text);
  }, []);

  const handleTeleportToTeammate = useCallback((player: CoopPlayerState) => {
    engineRef.current?.warpToCoords(player.x + 1.8, player.z + 1.4, player.name);
  }, []);

  const handleSyncPartyScene = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || !coopRef.current?.isConnected()) return;
    coopRef.current.sendSceneChange(eng.getCoopSceneState());
    eng.showToast('已向小队广播场景集结指令！');
  }, []);

  const handleBuyMarketListing = useCallback(
    (listingId: string) => {
      const cur = saveRef.current;
      const res = executeMarketPurchase({
        gold: cur.gold,
        inventory: cur.inventory,
        listings: cur.marketListings,
        listingId,
      });
      if (!res.ok) {
        engineRef.current?.showToast(res.error ?? '购买失败');
        return;
      }
      persistSave({
        ...cur,
        gold: res.gold,
        inventory: res.inventory,
        marketListings: res.listings,
      });
      engineRef.current?.audio.playLootDrop(true);
    },
    [persistSave]
  );

  const handleListOnMarket = useCallback(
    (itemId: string, priceGold: number) => {
      const cur = saveRef.current;
      const res = createPlayerMarketListing({
        inventory: cur.inventory,
        listings: cur.marketListings,
        itemId,
        priceGold,
        sellerName: `${cur.classId === 'barbarian' ? '布尔凯索' : cur.classId === 'sorceress' ? '维兹耶雷' : cur.classId === 'necromancer' ? '拉斯玛' : '萨卡兰姆'}行者`,
      });
      if (!res.ok) return;
      persistSave({
        ...cur,
        inventory: res.inventory,
        marketListings: res.listings,
      });
    },
    [persistSave]
  );

  const handleCancelMarketListing = useCallback(
    (listingId: string) => {
      const cur = saveRef.current;
      const target = cur.marketListings.find((l) => l.id === listingId && l.isPlayerListing);
      if (!target || cur.inventory.length >= 24) return;
      persistSave({
        ...cur,
        inventory: [target.item, ...cur.inventory],
        marketListings: cur.marketListings.filter((l) => l.id !== listingId),
      });
    },
    [persistSave]
  );

  const handleSimulateSale = useCallback(
    (listingId: string) => {
      const cur = saveRef.current;
      const target = cur.marketListings.find((l) => l.id === listingId && l.isPlayerListing);
      if (!target) return;
      persistSave({
        ...cur,
        gold: cur.gold + target.priceGold,
        marketListings: cur.marketListings.filter((l) => l.id !== listingId),
      });
      engineRef.current?.audio.playLootDrop(true);
    },
    [persistSave]
  );

  const handleAcceptCampTrade = useCallback(
    (offerId: string) => {
      const cur = saveRef.current;
      const res = executeCampDirectTrade({
        gold: cur.gold,
        inventory: cur.inventory,
        offers: cur.tradeOffers,
        offerId,
      });
      if (!res.ok) return;
      persistSave({
        ...cur,
        gold: res.gold,
        inventory: res.inventory,
        tradeOffers: res.offers,
      });
      engineRef.current?.audio.playLootDrop(true);
    },
    [persistSave]
  );

  const handleToggleMute = useCallback(() => {
    const nextMuted = engineRef.current?.audio.toggleMute() ?? !muted;
    setMuted(nextMuted);
  }, [muted]);

  const handleRestartStage = useCallback(() => {
    setActivePanel(null);
    if (hud.mode === 'dark_abyss') {
      engineRef.current?.enterDarkAbyss(hud.abyssZoneOrder);
    } else if (hud.mode === 'boss_arena') {
      const curId = engineRef.current?.getCurrentPinnacleBossId() ?? PINNACLE_BOSSES[0].id;
      engineRef.current?.enterBossArena(curId);
    } else if (hud.mode === 'dungeon') {
      engineRef.current?.enterDungeonRift(hud.dungeonTier);
    } else {
      engineRef.current?.loadCampaignAct(hud.actIndex, false);
    }
    engineRef.current?.setScreenState('playing');
  }, [hud.mode, hud.dungeonTier, hud.actIndex, hud.abyssZoneOrder]);

  const handleNextStage = useCallback(() => {
    setActivePanel(null);
    if (hud.mode === 'dark_abyss') {
      const nextOrder = ((hud.abyssZoneOrder ?? 1) % 8) + 1;
      engineRef.current?.enterDarkAbyss(nextOrder);
    } else if (hud.mode === 'boss_arena') {
      const curId = engineRef.current?.getCurrentPinnacleBossId() ?? PINNACLE_BOSSES[0].id;
      const other = PINNACLE_BOSSES.find((b) => b.id !== curId) ?? PINNACLE_BOSSES[0];
      engineRef.current?.enterBossArena(other.id);
    } else if (hud.mode === 'dungeon') {
      engineRef.current?.enterDungeonRift(Math.min(10, hud.dungeonTier + 1));
    } else if (hud.actIndex < ACTS.length - 1) {
      engineRef.current?.loadCampaignAct(hud.actIndex + 1, true);
    } else {
      engineRef.current?.enterDungeonRift(1);
    }
    engineRef.current?.setScreenState('playing');
  }, [hud.mode, hud.dungeonTier, hud.actIndex, hud.abyssZoneOrder]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090707]">
      {/* Isolated WebGL Three.js Canvas Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="three-canvas-container"
        className="absolute inset-0 w-full h-full"
      />

      {/* Title Screen Overlay */}
      {screenState === 'title' && (
        <TitleScreen
          selectedClass={saveState.classId}
          hasSavedProgress={hasSavedProgress}
          savedLevel={saveState.level}
          onSelectClass={handleSelectClass}
          onStart={handleStartGame}
          onResetSave={handleResetSave}
        />
      )}

      {/* Active Playing HUD */}
      {screenState === 'playing' && (
        <GameHud
          hud={hud}
          skillPoints={saveState.skillPoints}
          activePanel={activePanel}
          muted={muted}
          damageNumbers={damageNumbers}
          coop={coopSnap}
          onTogglePanel={(p) => setActivePanel((cur) => (cur === p ? null : p))}
          onCastSkill={(slot) => engineRef.current?.triggerSkillBySlot(slot)}
          onBasicAttack={() => engineRef.current?.triggerBasicAttack()}
          onDodgeRoll={() => engineRef.current?.triggerDodgeRoll()}
          onUsePotion={(k) => engineRef.current?.usePotion(k)}
          onPickupLoot={() => engineRef.current?.pickupNearestLoot()}
          onToggleMute={handleToggleMute}
          onPause={() => {
            setActivePanel(null);
            engineRef.current?.setScreenState('paused');
          }}
          onTeleportToTeammate={handleTeleportToTeammate}
        />
      )}

      {/* Toggleable ARPG/MMORPG Panels */}
      {screenState === 'playing' && (
        <GamePanels
          activePanel={activePanel}
          saveState={saveState}
          stats={stats}
          hud={hud}
          coop={coopSnap}
          playerName={playerName}
          onChangePlayerName={handleChangePlayerName}
          onJoinCoopRoom={handleJoinCoopRoom}
          onLeaveCoopRoom={handleLeaveCoopRoom}
          onSendCoopChat={handleSendCoopChat}
          onTeleportToTeammate={handleTeleportToTeammate}
          onSyncPartyScene={handleSyncPartyScene}
          onClose={() => setActivePanel(null)}
          onEquipItem={handleEquipItem}
          onUnequipSlot={handleUnequipSlot}
          onSellItem={handleSellItem}
          onBuyPotions={handleBuyPotions}
          onUpgradeSkill={handleUpgradeSkill}
          onToggleSupportGem={handleToggleSupportGem}
          onTravelAct={handleTravelAct}
          onEnterDungeon={handleEnterDungeon}
          onEnterBossArena={handleEnterBossArena}
          onEnterDarkAbyss={handleEnterDarkAbyss}
          onReturnCampaign={handleReturnCampaign}
          onBuyMarketListing={handleBuyMarketListing}
          onListOnMarket={handleListOnMarket}
          onCancelMarketListing={handleCancelMarketListing}
          onSimulateSale={handleSimulateSale}
          onAcceptCampTrade={handleAcceptCampTrade}
        />
      )}

      {/* Pause / Victory / Defeat Status Modal */}
      <StatusModal
        screenState={screenState}
        hud={hud}
        onResume={() => engineRef.current?.setScreenState('playing')}
        onRestartStage={handleRestartStage}
        onNextStage={handleNextStage}
        onReturnTitle={() => {
          setActivePanel(null);
          engineRef.current?.setScreenState('title');
        }}
      />
    </main>
  );
}
