'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import {
  ACTS,
  CLASSES,
  HOTBAR_KEY_LABELS,
  PINNACLE_BOSSES,
  RARITY_META,
  SETS,
  SKILLS,
  SLOT_LABELS,
  SUPPORT_GEM_LIST,
} from '@/lib/game/data';
import { DARK_ABYSS_MAP_IMAGE, DARK_ABYSS_ZONES } from '@/lib/game/darkAbyssData';
import { canAllocateSkill, computeEffectiveSkillParams } from '@/lib/game/rules';
import type { CoopRoomSnapshot } from '@/lib/game/coopClient';
import {
  MAX_PLAYERS_PER_ROOM,
  type CoopPlayerState,
  type CoopRoomSummary,
} from '@/lib/game/coopProtocol';
import type {
  ActivePanel,
  ComputedHeroStats,
  EquipmentItem,
  EquipSlot,
  GameScreenState,
  HeroSaveState,
  ItemRarity,
  RuntimeHudSnapshot,
  SupportGemId,
} from '@/lib/game/types';
import {
  Check,
  Coins,
  Compass,
  Copy,
  Flame,
  Lock,
  LogOut,
  MapPin,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Users,
  X,
} from 'lucide-react';

interface GamePanelsProps {
  activePanel: ActivePanel;
  saveState: HeroSaveState;
  stats: ComputedHeroStats;
  hud: RuntimeHudSnapshot;
  coop: CoopRoomSnapshot;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  onJoinCoopRoom: (roomId: string) => void;
  onLeaveCoopRoom: () => void;
  onSendCoopChat: (text: string) => void;
  onTeleportToTeammate: (player: CoopPlayerState) => void;
  onSyncPartyScene: () => void;
  onClose: () => void;
  onEquipItem: (item: EquipmentItem) => void;
  onUnequipSlot: (slot: EquipSlot) => void;
  onSellItem: (itemId: string) => void;
  onBuyPotions: (kind: 'hp' | 'mana') => void;
  onUpgradeSkill: (skillId: string) => void;
  onToggleSupportGem: (skillId: string, gemId: SupportGemId) => void;
  onTravelAct: (actIndex: number) => void;
  onEnterDungeon: (tier: number) => void;
  onEnterBossArena: (bossId: string) => void;
  onEnterDarkAbyss: (zoneOrder?: number) => void;
  onReturnCampaign: () => void;
  onBuyMarketListing: (listingId: string) => void;
  onListOnMarket: (itemId: string, priceGold: number) => void;
  onCancelMarketListing: (listingId: string) => void;
  onSimulateSale: (listingId: string) => void;
  onAcceptCampTrade: (offerId: string) => void;
}

const SLOTS_ORDER: EquipSlot[] = [
  'weapon',
  'offhand',
  'helm',
  'armor',
  'ring',
  'amulet',
];

function formatItemStats(item: EquipmentItem): string[] {
  const s = item.stats;
  const out: string[] = [];
  if (s.damage) out.push(`+${s.damage} 攻击力`);
  if (s.armor) out.push(`+${s.armor} 护甲`);
  if (s.hp) out.push(`+${s.hp} 生命`);
  if (s.mana) out.push(`+${s.mana} 法力`);
  if (s.critChance) out.push(`+${s.critChance}% 暴击`);
  if (s.skillPower) out.push(`+${s.skillPower}% 技能威力`);
  if (s.lifeSteal) out.push(`+${s.lifeSteal}% 生命偷取`);
  if (s.resistAll) out.push(`+${s.resistAll}% 全抗性`);
  if (s.moveSpeed) out.push(`+${s.moveSpeed}% 移速`);
  return out;
}

export function GamePanels({
  activePanel,
  saveState,
  stats,
  hud,
  coop,
  playerName,
  onChangePlayerName,
  onJoinCoopRoom,
  onLeaveCoopRoom,
  onSendCoopChat,
  onTeleportToTeammate,
  onSyncPartyScene,
  onClose,
  onEquipItem,
  onUnequipSlot,
  onSellItem,
  onBuyPotions,
  onUpgradeSkill,
  onToggleSupportGem,
  onTravelAct,
  onEnterDungeon,
  onEnterBossArena,
  onEnterDarkAbyss,
  onReturnCampaign,
  onBuyMarketListing,
  onListOnMarket,
  onCancelMarketListing,
  onSimulateSale,
  onAcceptCampTrade,
}: GamePanelsProps) {
  const [selectedActTab, setSelectedActTab] = useState(hud.actIndex);
  const [selectedDungeonTier, setSelectedDungeonTier] = useState(hud.dungeonTier);
  const [selectedAbyssOrder, setSelectedAbyssOrder] = useState<number>(hud.abyssZoneOrder ?? 1);
  const [tradeTab, setTradeTab] = useState<'auction' | 'sell' | 'camp'>('auction');
  const [marketRarityFilter, setMarketRarityFilter] = useState<'all' | ItemRarity>('all');
  const [listItemId, setListItemId] = useState<string>('');
  const [listPrice, setListPrice] = useState<string>('450');
  const [tradeFeedback, setTradeFeedback] = useState<string | null>(null);

  const [roomInput, setRoomInput] = useState<string>('ABYSS1');
  const [chatInput, setChatInput] = useState<string>('');
  const [liveRooms, setLiveRooms] = useState<CoopRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const fetchLiveRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { rooms?: CoopRoomSummary[] };
        setLiveRooms(data.rooms ?? []);
      }
    } catch {
      // ignore network error
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activePanel !== 'coop') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/rooms', { cache: 'no-store' });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { rooms?: CoopRoomSummary[] };
          setLiveRooms(data.rooms ?? []);
        }
      } catch {
        // ignore network error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activePanel, coop.roomId, coop.players.length]);

  if (!activePanel) return null;

  const cls = CLASSES[saveState.classId];
  const classSkills = SKILLS.filter((s) => s.classId === saveState.classId);

  const panelTitles: Record<Exclude<ActivePanel, null>, string> = {
    inventory: '角色装备 · 套装与背包',
    skills: `${cls.name}十大技能树 · 辅助宝石串联`,
    acts: '史诗剧情 · 四幕庇护之地传送点',
    dungeon: '无尽秘境 · 程序生成地下城',
    bosses: '魔神试炼 · 3D 骨骼首领斗兽场',
    abyss: '黑暗深渊 · 地下城总览地图（八狱之序）',
    coop: '多人在线联机大厅 · 最多 4 人同屏共斗',
    trade: '庇护所交易所 · 全服拍卖与玩家交易',
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-5 bg-black/74">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={panelTitles[activePanel]}
        className={`w-full ${
          activePanel === 'abyss' ? 'max-w-[1220px]' : 'max-w-[1080px]'
        } max-h-[90vh] flex flex-col bg-[#120d0c] border border-[#806238] shadow-[0_20px_60px_rgba(0,0,0,0.92)] text-[#eadcc3]`}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#3d2e20] bg-[#1a1310]">
          <div className="flex items-baseline gap-3 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#f2d699] truncate">
              {panelTitles[activePanel]}
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#d6a94e] shrink-0">
              {cls.name} Lv.{saveState.level} · 金币 {saveState.gold}G
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭面板"
            className="w-8 h-8 flex items-center justify-center border border-[#59442b] hover:border-[#d9a852] text-[#d9c8ae] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ==================== 1. INVENTORY & SET EQUIPMENT ==================== */}
          {activePanel === 'inventory' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Equipped Slots + Stats + Active Green Set Bonuses */}
              <div className="lg:col-span-5 space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {SLOTS_ORDER.map((slot) => {
                    const item = saveState.equipped[slot];
                    const meta = item ? RARITY_META[item.rarity] : null;
                    return (
                      <div
                        key={slot}
                        className="p-2.5 border bg-[#191311]"
                        style={{ borderColor: meta ? meta.border : '#3b2e24' }}
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#9e8e78]">
                          <span>{SLOT_LABELS[slot]}</span>
                          {item && (
                            <button
                              type="button"
                              onClick={() => onUnequipSlot(slot)}
                              className="text-[10px] text-[#d9a954] hover:underline cursor-pointer"
                            >
                              卸下
                            </button>
                          )}
                        </div>
                        {item ? (
                          <div className="mt-1">
                            <div
                              className="text-xs font-bold truncate"
                              style={{ color: meta?.color }}
                            >
                              {item.name}
                            </div>
                            <div className="mt-0.5 text-[10px] text-[#cbbca4] leading-snug">
                              {formatItemStats(item).slice(0, 2).join(' · ')}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1.5 text-xs text-[#695c4e]">空槽位</div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Computed Hero Attributes */}
                <div className="p-3.5 bg-[#171110] border border-[#3d2f22]">
                  <h3 className="text-xs font-bold text-[#deb96f] mb-2">当前综合属性</h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">攻击伤害</span>
                      <span>
                        {stats.minDamage}-{stats.maxDamage}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">护甲防御</span>
                      <span>{stats.armor}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">最大生命</span>
                      <span className="text-[#ff8585]">{stats.maxHp}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">最大法力</span>
                      <span className="text-[#85bfff]">{stats.maxMana}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">暴击几率</span>
                      <span>{stats.critChance}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">技能威力</span>
                      <span>+{stats.skillPower}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">生命偷取</span>
                      <span>{stats.lifeSteal}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#a89882]">全元素抗性</span>
                      <span>{stats.resistAll}%</span>
                    </div>
                  </div>
                </div>

                {/* Green Set Bonus Tracker */}
                <div className="p-3.5 bg-[#111c14] border border-[#2d633b]">
                  <div className="flex items-center justify-between mb-1.5">
                    <h3 className="text-xs font-bold text-[#5ef07c]">
                      职业绿色套装 · {SETS[cls.setId].name}
                    </h3>
                    <span className="font-mono text-[11px] tabular-nums text-[#8ef5a3]">
                      {stats.activeSets.find((s) => s.setId === cls.setId)?.equippedCount ?? 0}/4 件
                    </span>
                  </div>
                  <p className="text-[11px] text-[#9eb8a4] mb-2">{SETS[cls.setId].lore}</p>
                  <div className="space-y-1">
                    {SETS[cls.setId].bonuses.map((tier) => {
                      const count =
                        stats.activeSets.find((s) => s.setId === cls.setId)?.equippedCount ?? 0;
                      const unlocked = count >= tier.pieces;
                      return (
                        <div
                          key={tier.pieces}
                          className={`text-[11px] ${
                            unlocked ? 'text-[#5ef07c] font-semibold' : 'text-[#6c7d70]'
                          }`}
                        >
                          {unlocked ? '✓ ' : '○ '}
                          {tier.label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Backpack Items + Potion Supply */}
              <div className="lg:col-span-7 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#382a1e]">
                  <span className="text-xs text-[#cbbca5] font-mono tabular-nums">
                    冒险行囊 ({saveState.inventory.length}/24)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onBuyPotions('hp')}
                      className="px-3 py-1.5 text-xs bg-[#2e1212] hover:bg-[#401818] border border-[#8f2e2e] text-[#ffd6d6] cursor-pointer whitespace-nowrap"
                    >
                      补充生命药水 +2 (40G)
                    </button>
                    <button
                      type="button"
                      onClick={() => onBuyPotions('mana')}
                      className="px-3 py-1.5 text-xs bg-[#122038] hover:bg-[#192e52] border border-[#3464a8] text-[#d6e9ff] cursor-pointer whitespace-nowrap"
                    >
                      补充法力药水 +2 (40G)
                    </button>
                  </div>
                </div>

                {saveState.inventory.length === 0 ? (
                  <div className="p-8 text-center border border-[#33271e] bg-[#171210] text-sm text-[#9c8c78]">
                    行囊空空如也。击败恶魔、开启秘境圣坛，或前往庇护所交易所选购绿色套装与暗金装备。
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {saveState.inventory.map((item) => {
                      const meta = RARITY_META[item.rarity];
                      const wrongClass =
                        item.classReq && item.classReq !== saveState.classId;
                      return (
                        <div
                          key={item.id}
                          className="p-3 border flex flex-col justify-between gap-2"
                          style={{
                            borderColor: meta.border,
                            backgroundColor: meta.bg,
                          }}
                        >
                          <div>
                            <div className="flex items-baseline justify-between gap-2">
                              <span
                                className="text-xs font-bold truncate"
                                style={{ color: meta.color }}
                              >
                                {item.name}
                              </span>
                              <span className="text-[10px] text-[#b0a08b] shrink-0">
                                {meta.label} · {SLOT_LABELS[item.slot]}
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] text-[#e3d7c3] leading-snug">
                              {formatItemStats(item).join(' · ')}
                            </div>
                            <p className="mt-1 text-[10px] text-[#a39480] leading-snug">
                              {item.description}
                            </p>
                            {wrongClass && (
                              <p className="mt-1 text-[10px] text-[#ff8773]">
                                仅限 {CLASSES[item.classReq!].name} 穿戴（可上架交易所出售）
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                            <span className="font-mono text-[11px] tabular-nums text-[#e0b85c]">
                              估价 {Math.round(item.valueGold * 0.6)}G
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(wrongClass)}
                                onClick={() => onEquipItem(item)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#2e2217] hover:bg-[#473320] disabled:opacity-40 border border-[#b5873e] text-[#fae3b4] cursor-pointer disabled:cursor-not-allowed"
                              >
                                穿戴
                              </button>
                              <button
                                type="button"
                                onClick={() => onSellItem(item.id)}
                                className="px-2.5 py-1 text-[11px] bg-[#211917] hover:bg-[#332420] border border-[#594435] text-[#cbbba3] cursor-pointer"
                              >
                                出售
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== 2. POE2 SKILL TREE & SUPPORT GEMS ==================== */}
          {activePanel === 'skills' && (
            <div className="space-y-4">
              {/* Header Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#1a1310] border border-[#4a3724]">
                <div>
                  <div className="text-sm font-bold text-[#f2d699]">
                    {cls.name} · {cls.title}（10 大主动技能 + 2 大核心被动）
                  </div>
                  <div className="text-xs text-[#b5a58e] mt-0.5">
                    快捷键 [1-5] 与 [Q/E/R/F/V] 直接施放。每个已解锁的主动技能可串联最多 2 枚流放之路式辅助宝石，实时改变投射数量、法术范围、元素异常与 Boss 失衡值。
                  </div>
                </div>
                <div className="font-mono text-sm tabular-nums font-bold px-3.5 py-1.5 bg-[#261a11] border border-[#c7943e] text-[#ffd773] shrink-0">
                  剩余技能点：{saveState.skillPoints}
                </div>
              </div>

              {/* Support Gem Legend Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {SUPPORT_GEM_LIST.map((gem) => (
                  <div
                    key={gem.id}
                    className="px-2.5 py-1.5 bg-[#161110] border border-[#3a2d22]"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 block shrink-0"
                        style={{ backgroundColor: gem.color }}
                      />
                      <span
                        className="text-[11px] font-bold truncate"
                        style={{ color: gem.color }}
                      >
                        {gem.name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#a39480] leading-snug line-clamp-2">
                      {gem.description}
                    </p>
                  </div>
                ))}
              </div>

              {/* 3 Branch Columns */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                {cls.branches.map((branchName, bIdx) => {
                  const nodes = classSkills
                    .filter((s) => s.branchIndex === bIdx)
                    .sort(
                      (a, b) =>
                        a.tier - b.tier || (a.hotbarSlot ?? 99) - (b.hotbarSlot ?? 99)
                    );
                  return (
                    <div
                      key={branchName}
                      className="p-3 bg-[#171110] border border-[#423224] flex flex-col gap-2.5"
                    >
                      <h3 className="text-sm font-bold text-[#e6c47e] pb-1.5 border-b border-[#36281d]">
                        {branchName}
                      </h3>

                      {nodes.map((node) => {
                        const rank = saveState.skillRanks[node.id] ?? 0;
                        const socketed = saveState.skillGems?.[node.id] ?? [];
                        const check = canAllocateSkill(
                          saveState.classId,
                          node.id,
                          saveState.skillRanks,
                          saveState.skillPoints
                        );
                        const eff = computeEffectiveSkillParams(
                          node,
                          Math.max(1, rank),
                          socketed
                        );
                        const keyCap =
                          node.hotbarSlot !== undefined
                            ? HOTBAR_KEY_LABELS[node.hotbarSlot]
                            : null;

                        return (
                          <div
                            key={node.id}
                            className="p-2.5 border bg-[#120d0c] space-y-2"
                            style={{
                              borderColor: rank > 0 ? node.accentColor : '#382b22',
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className="text-xs font-bold"
                                    style={{ color: node.accentColor }}
                                  >
                                    {node.name}
                                  </span>
                                  {keyCap ? (
                                    <span className="font-mono text-[10px] px-1 py-0.5 bg-[#241a14] border border-[#59442e] text-[#ebd29d] leading-none">
                                      [{keyCap}]
                                    </span>
                                  ) : (
                                    <span className="text-[10px] px-1 py-0.5 bg-[#1e1a24] border border-[#54466b] text-[#cbb8eb] leading-none">
                                      被动
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#9e8e79]">
                                  {node.isPassive
                                    ? '常驻核心天赋加成'
                                    : `蓝耗 ${eff.manaCost} · 冷却 ${eff.cooldown}s · 威力 ${Math.round(eff.damageMult * 100)}%${eff.staggerPower > 0 ? ` · 失衡 ${eff.staggerPower}` : ''}`}
                                </div>
                              </div>
                              <span className="font-mono text-xs tabular-nums font-bold text-[#f2dfb8] shrink-0">
                                {rank}/{node.maxRank}
                              </span>
                            </div>

                            <p className="text-[11px] text-[#cbbca4] leading-snug">
                              {node.description}
                            </p>

                            {/* Rank Pips & Upgrade Button */}
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1">
                                {Array.from({ length: node.maxRank }).map((_, pi) => (
                                  <span
                                    key={pi}
                                    className="w-3.5 h-1.5"
                                    style={{
                                      backgroundColor:
                                        pi < rank ? node.accentColor : '#2e241e',
                                    }}
                                  />
                                ))}
                              </div>

                              <button
                                type="button"
                                disabled={!check.ok}
                                onClick={() => onUpgradeSkill(node.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#2e2015] hover:bg-[#4a321e] disabled:opacity-40 border border-[#c2913e] text-[#fce4b3] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                              >
                                {rank >= node.maxRank
                                  ? '已满级'
                                  : check.ok
                                    ? rank === 0
                                      ? '解锁技能'
                                      : '升级 +1'
                                    : check.reason}
                              </button>
                            </div>

                            {/* PoE2 Support Gem Socketing Row (Active unlocked skills) */}
                            {!node.isPassive && rank > 0 && (
                              <div className="pt-2 border-t border-[#29201a] space-y-1.5">
                                <div className="flex items-center justify-between text-[10px] text-[#a89882]">
                                  <span>辅助宝石串联</span>
                                  <span className="font-mono tabular-nums text-[#d6b87a]">
                                    {socketed.length}/2 孔
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  {SUPPORT_GEM_LIST.map((gem) => {
                                    const linked = socketed.includes(gem.id);
                                    return (
                                      <button
                                        key={gem.id}
                                        type="button"
                                        title={`${gem.name}：${gem.description}`}
                                        onClick={() => onToggleSupportGem(node.id, gem.id)}
                                        aria-label={`${node.name} ${linked ? '卸下' : '镶嵌'} ${gem.name}`}
                                        aria-pressed={linked}
                                        className="px-1.5 py-1 text-[10px] font-semibold border transition-colors cursor-pointer flex items-center justify-center gap-1"
                                        style={{
                                          borderColor: linked ? gem.color : '#362a21',
                                          backgroundColor: linked
                                            ? 'rgba(38, 28, 20, 0.95)'
                                            : '#171210',
                                          color: linked ? gem.color : '#8c7e6c',
                                        }}
                                      >
                                        <span
                                          className="w-1.5 h-1.5 block shrink-0"
                                          style={{
                                            backgroundColor: linked
                                              ? gem.color
                                              : '#4d3f33',
                                          }}
                                        />
                                        <span>{gem.shortTag}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== 3. EPIC STORY & 4 ACTS WAYPOINTS ==================== */}
          {activePanel === 'acts' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-5 space-y-2.5">
                {ACTS.map((act) => {
                  const unlocked = act.index <= saveState.highestUnlockedAct;
                  const cleared = saveState.completedActs.includes(act.index);
                  const active = selectedActTab === act.index;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setSelectedActTab(act.index)}
                      className={`w-full text-left p-3.5 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#261914] border-[#d9a44c]'
                          : 'bg-[#171110] border-[#3d2e23] hover:border-[#785c38]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#f2d699]">
                          {act.roman} · {act.name}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#bfa986]">
                          {cleared ? (
                            <span className="text-[#5ef07c] inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> 已通关
                            </span>
                          ) : unlocked ? (
                            `推荐 Lv.${act.recommendedLevel}`
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#8f7c6a]">
                              <Lock className="w-3 h-3" /> 待解锁
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#a89883]">{act.subtitle}</div>
                    </button>
                  );
                })}
              </div>

              {/* Right: Selected Act Chronicle, NPC Dialogues, Boss Dossier & Waypoint CTA */}
              {(() => {
                const act = ACTS[selectedActTab] ?? ACTS[0];
                const unlocked = act.index <= saveState.highestUnlockedAct;
                return (
                  <div className="md:col-span-7 p-4 bg-[#171110] border border-[#4a3726] flex flex-col justify-between gap-4">
                    <div className="space-y-4">
                      <div>
                        <div className="text-xs text-[#c7a15e]">{act.roman} 史诗篇章</div>
                        <h3 className="text-xl font-bold text-[#f7e2b5] mt-0.5">{act.name}</h3>
                        <p className="mt-2 text-xs leading-relaxed text-[#d4c5ae]">
                          {act.loreSummary}
                        </p>
                      </div>

                      {/* Epic Story Dialogues */}
                      <div className="space-y-2.5">
                        <div className="text-xs font-bold text-[#deb96f]">人物史诗对话</div>
                        {act.dialogues.map((d, i) => (
                          <div
                            key={i}
                            className="p-3 bg-[#110c0b] border border-[#382b20]"
                          >
                            <div className="flex items-baseline gap-2">
                              <span className="text-xs font-bold text-[#f0cf88]">
                                {d.speaker}
                              </span>
                              <span className="text-[11px] text-[#948472]">{d.role}</span>
                            </div>
                            <p className="mt-1 text-xs text-[#cfc0a8] leading-relaxed">
                              「{d.text}」
                            </p>
                          </div>
                        ))}
                      </div>

                      {/* Act Boss Dossier */}
                      <div className="p-3 bg-[#1f1010] border border-[#732a24]">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-bold text-[#ff9f78]">
                            关底魔神：{act.boss.name}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#e3b09a]">
                            HP {act.boss.hp}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#c79989] mt-0.5">
                          {act.boss.title} · {act.boss.introQuote}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#36281d]">
                      <button
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onTravelAct(act.index)}
                        className="px-5 py-2.5 text-sm font-bold bg-[#8c1f1f] hover:bg-[#a82626] disabled:opacity-40 border border-[#d6a049] text-[#fdf3dc] cursor-pointer disabled:cursor-not-allowed"
                      >
                        {unlocked
                          ? `通过传送小站前往 ${act.roman}`
                          : '击败上一幕魔神后解锁'}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* ==================== 4. DUNGEON RIFT MODE ==================== */}
          {activePanel === 'dungeon' && (
            <div className="space-y-5">
              <div className="p-4 bg-[#18121c] border border-[#5f4382]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#e3c8ff]">
                      秘境地下城 · 无限裂隙挑战
                    </h3>
                    <p className="text-xs text-[#c2b2d4] mt-1">
                      每层秘境都会程序化生成多石室宽阔回廊、双远古恢复圣坛与强化的精英怪群。肃清魔物后将唤醒高阶裂隙守护者，必掉高品质稀有/暗金/套装！
                    </p>
                  </div>
                  <div className="font-mono text-xs tabular-nums text-[#d8b0ff]">
                    最高已征服：第 {saveState.highestDungeonTier} 层
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {Array.from({ length: 10 }).map((_, idx) => {
                  const tier = idx + 1;
                  const unlocked = tier <= saveState.highestDungeonTier + 1;
                  const active = selectedDungeonTier === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => setSelectedDungeonTier(tier)}
                      className={`p-3 border text-left transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#2a1d38] border-[#b785f5] text-[#f5ebff]'
                          : 'bg-[#15111a] border-[#3d304d] text-[#bbaed1] hover:border-[#7c5ba6]'
                      }`}
                    >
                      <div className="font-mono text-sm font-bold tabular-nums">
                        第 {tier} 层
                      </div>
                      <div className="text-[11px] text-[#a394bd] mt-0.5">
                        掉率 +{tier * 18}%
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 bg-[#171110] border border-[#453528] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-[#f2d699]">
                    第 {selectedDungeonTier} 层秘境词缀
                  </div>
                  <div className="text-[#c7b79f] font-mono tabular-nums">
                    怪物生命 +{Math.round((selectedDungeonTier - 1) * 34)}% · 金币与经验 +{selectedDungeonTier * 28}% · 暗金/套装概率大幅提升
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  {hud.mode === 'dungeon' && (
                    <button
                      type="button"
                      onClick={onReturnCampaign}
                      className="px-4 py-2.5 text-xs font-semibold bg-[#211916] hover:bg-[#332620] border border-[#6e5438] text-[#e8d9be] cursor-pointer"
                    >
                      返回主线营地
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEnterDungeon(selectedDungeonTier)}
                    className="px-5 py-2.5 text-sm font-bold bg-[#5d268f] hover:bg-[#7331b0] border border-[#cfa1ff] text-white cursor-pointer"
                  >
                    开启第 {selectedDungeonTier} 层秘境传送门
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 4B. 3D SKELETAL PINNACLE BOSS TRIALS ==================== */}
          {activePanel === 'bosses' && (
            <div className="space-y-4">
              <div className="p-4 bg-[#1c1010] border border-[#7d3225] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#ffcf78] flex items-center gap-2">
                    <Skull className="w-4 h-4 text-[#ff6633]" />
                    <span>魔神试炼斗兽场 · 定制 3D 骨骼首领直面战</span>
                  </h3>
                  <p className="text-xs text-[#cbb8a8] mt-1">
                    立即传送至专属哥特斗兽场，挑战配备 22 根完整骨骼驱动动画与 4 大专属技能的远古魔神。击败必掉 3 件高品质暗金/绿色套装装备（同时也会作为第 2 层以上秘境裂隙守护者登场）。
                  </p>
                </div>
                {hud.mode === 'boss_arena' && (
                  <button
                    type="button"
                    onClick={onReturnCampaign}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#211916] hover:bg-[#332620] border border-[#6e5438] text-[#e8d9be] cursor-pointer whitespace-nowrap"
                  >
                    返回主线营地
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {PINNACLE_BOSSES.map((boss) => {
                  const isDemon = boss.modelType === 'demonfire';
                  const slain = saveState.bossesSlain.includes(boss.id);
                  const borderColor = isDemon ? '#a83c24' : '#2c7e9e';
                  const bgColor = isDemon ? '#190f0e' : '#0e161c';
                  const accentText = isDemon ? '#ff9457' : '#6be4ff';

                  return (
                    <div
                      key={boss.id}
                      className="p-4 border flex flex-col justify-between gap-4"
                      style={{ borderColor, backgroundColor: bgColor }}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="text-base font-bold"
                                style={{ color: accentText }}
                              >
                                {boss.name}
                              </span>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 border border-[#5e4a35] bg-[#140e0c] text-[#e8d4ad]">
                                {boss.boneCount ?? 22} 根 3D 骨骼驱动
                              </span>
                              {slain && (
                                <span className="text-[10px] font-semibold text-[#63f083] inline-flex items-center gap-0.5">
                                  <Check className="w-3 h-3" /> 已击破
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#b5a798] mt-0.5">
                              {boss.title}
                            </div>
                          </div>

                          <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                            <div className="text-[#ff9c8a]">HP {boss.hp}</div>
                            <div className="text-[#d9c096]">攻击 {boss.damage}</div>
                          </div>
                        </div>

                        {boss.lore && (
                          <p className="text-xs text-[#cfc2b0] leading-relaxed">
                            {boss.lore}
                          </p>
                        )}

                        <div className="p-2.5 bg-black/35 border border-white/10 text-[11px] italic text-[#d9c7ad]">
                          {boss.introQuote}
                        </div>

                        {/* 4 Signature Boss Skills */}
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-[#e6c47e] flex items-center gap-1.5">
                            <Flame className="w-3.5 h-3.5" style={{ color: accentText }} />
                            <span>四大专属魔神技能</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {(boss.skillsMeta ?? []).map((sk) => (
                              <div
                                key={sk.id}
                                className="p-2 bg-[#120d0c]/85 border border-white/10"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className="text-xs font-bold truncate"
                                    style={{ color: accentText }}
                                  >
                                    {sk.name}
                                  </span>
                                </div>
                                <p className="mt-1 text-[10px] text-[#b3a491] leading-snug">
                                  {sk.desc}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
                        <span className="text-[11px] text-[#a89984]">
                          模型：{isDemon ? 'hell_demon_rigged.glb' : 'crab_rigged.glb (自动绑骨)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onEnterBossArena(boss.id)}
                          className="px-4 py-2 text-xs font-bold border text-[#fff6e3] cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          style={{
                            backgroundColor: isDemon ? '#8f1f19' : '#165a75',
                            borderColor: isDemon ? '#e89d4c' : '#6be4ff',
                          }}
                        >
                          <Swords className="w-3.5 h-3.5" />
                          <span>踏入试炼战场挑战</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== 4.6 DARK ABYSS 8-HELL INTERACTIVE MAP (1:1 REFERENCE IMAGE 1) ==================== */}
          {activePanel === 'abyss' && (() => {
            const selectedZone =
              DARK_ABYSS_ZONES.find((z) => z.order === selectedAbyssOrder) ??
              DARK_ABYSS_ZONES[0];
            const slainCount = DARK_ABYSS_ZONES.filter((z) =>
              saveState.bossesSlain.includes(z.boss.id)
            ).length;
            const selectedSlain = saveState.bossesSlain.includes(selectedZone.boss.id);

            return (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 lg:grid-cols-[1.52fr_1fr] gap-4 items-start">
                  {/* LEFT: Interactive 1:1 Dark Abyss Dungeon Overview Map */}
                  <div className="space-y-2.5">
                    <div className="relative w-full aspect-[16/9] bg-[#0b090b] border border-[#785c35] overflow-hidden select-none">
                      <Image
                        src={DARK_ABYSS_MAP_IMAGE}
                        alt="黑暗深渊 · 地下城总览地图"
                        fill
                        sizes="(max-width: 1024px) 100vw, 720px"
                        referrerPolicy="no-referrer"
                        className="object-cover"
                        priority
                      />
                      {/* Subtle dark vignette border */}
                      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_28px_rgba(0,0,0,0.75)]" />

                      {/* 8 Interactive Glowing Roman-Numeral Boss Waypoints */}
                      {DARK_ABYSS_ZONES.map((zone) => {
                        const active = zone.order === selectedZone.order;
                        const slain = saveState.bossesSlain.includes(zone.boss.id);
                        return (
                          <button
                            key={zone.id}
                            type="button"
                            onClick={() => setSelectedAbyssOrder(zone.order)}
                            aria-label={`${zone.roman} ${zone.boss.name} (${zone.regionName})`}
                            style={{
                              left: `${zone.mapPin.xPct}%`,
                              top: `${zone.mapPin.yPct}%`,
                              borderColor: active
                                ? '#ffe399'
                                : slain
                                  ? '#4ee87c'
                                  : zone.accentHex,
                              boxShadow: active
                                ? `0 0 18px ${zone.accentHex}, 0 0 6px #ffffff`
                                : `0 0 10px rgba(0,0,0,0.9)`,
                            }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 flex items-center justify-center font-serif font-bold text-xs cursor-pointer transition-transform ${
                              active
                                ? 'scale-125 z-20 bg-[#2b1410] text-[#fff2cc]'
                                : slain
                                  ? 'scale-100 z-10 bg-[#102416]/90 text-[#86f5a3] hover:scale-110'
                                  : 'scale-100 z-10 bg-[#161012]/90 text-[#f2dfbc] hover:scale-110'
                            }`}
                          >
                            {slain ? <Check className="w-4 h-4" /> : zone.roman}
                          </button>
                        );
                      })}
                    </div>

                    {/* Quick 8-Hell Order Selector Strip (八狱之序) */}
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                      {DARK_ABYSS_ZONES.map((zone) => {
                        const active = zone.order === selectedZone.order;
                        const slain = saveState.bossesSlain.includes(zone.boss.id);
                        return (
                          <button
                            key={zone.id}
                            type="button"
                            onClick={() => setSelectedAbyssOrder(zone.order)}
                            className={`px-1.5 py-1.5 border text-center cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#2c1a14] border-[#e8b454] text-[#fff0c9]'
                                : 'bg-[#171110] border-[#3d2f24] text-[#b8a78e] hover:border-[#85673e]'
                            }`}
                          >
                            <div className="font-serif text-xs font-bold leading-none flex items-center justify-center gap-1">
                              <span style={{ color: active ? '#ffe299' : zone.accentHex }}>
                                {zone.roman}
                              </span>
                              {slain && <Check className="w-3 h-3 text-[#63f083]" />}
                            </div>
                            <div className="mt-1 text-[10px] truncate text-[#cbbba2]">
                              {zone.regionName}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* RIGHT: Selected Hell Boss Dossier & 1-Click Teleport */}
                  <div
                    className="p-4 border flex flex-col justify-between gap-3.5 bg-[#161010]"
                    style={{ borderColor: selectedZone.accentHex }}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2 border-b border-[#3a2c22] pb-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="font-serif text-sm font-bold"
                              style={{ color: selectedZone.accentHex }}
                            >
                              第 {selectedZone.roman} 狱 · {selectedZone.regionName}
                            </span>
                            {selectedSlain && (
                              <span className="text-[11px] font-semibold text-[#63f083] inline-flex items-center gap-0.5">
                                <Check className="w-3 h-3" /> 锁链已碎
                              </span>
                            )}
                          </div>
                          <h3 className="mt-0.5 text-lg font-bold text-[#f7e1b0] truncate">
                            {selectedZone.boss.name}
                          </h3>
                          <div className="text-xs text-[#c7b398]">
                            特性：{selectedZone.traits}
                          </div>
                        </div>

                        <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                          <div className="text-[#ff9c8a]">HP {selectedZone.boss.hp}</div>
                          <div className="text-[#e0c492]">攻击 {selectedZone.boss.damage}</div>
                          <div className="text-[#a89882]">
                            进度 {slainCount}/8
                          </div>
                        </div>
                      </div>

                      {/* Concept Artwork Preview for Boss I / V / VI */}
                      {selectedZone.referenceImage && (
                        <div className="relative w-full aspect-[16/9] border border-[#54402d] bg-[#0b090a] overflow-hidden">
                          <Image
                            src={selectedZone.referenceImage}
                            alt={`${selectedZone.boss.name} 场景设定`}
                            fill
                            sizes="420px"
                            referrerPolicy="no-referrer"
                            className="object-cover"
                            priority
                          />
                        </div>
                      )}

                      <p className="text-xs text-[#cfc1ae] leading-relaxed">
                        {selectedZone.boss.lore}
                      </p>

                      {/* 4 Signature Boss Skills */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-[#ebd090] flex items-center gap-1.5">
                          <Flame
                            className="w-3.5 h-3.5"
                            style={{ color: selectedZone.accentHex }}
                          />
                          <span>首领专属技能机制</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(selectedZone.boss.skillsMeta ?? []).map((sk) => (
                            <div
                              key={sk.id}
                              className="p-2 bg-[#110c0c] border border-white/10"
                            >
                              <div
                                className="text-xs font-bold truncate"
                                style={{ color: selectedZone.accentHex }}
                              >
                                {sk.name}
                              </div>
                              <p className="mt-0.5 text-[10px] text-[#b3a490] leading-snug">
                                {sk.desc}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="space-y-2 pt-2 border-t border-[#3a2c22]">
                      <button
                        type="button"
                        onClick={() => onEnterDarkAbyss(selectedZone.order)}
                        className="w-full py-2.5 px-4 text-xs font-bold border text-[#fff6e3] cursor-pointer flex items-center justify-center gap-2 transition-colors"
                        style={{
                          backgroundColor: '#8c1e1b',
                          borderColor: selectedZone.accentHex,
                        }}
                      >
                        <Swords className="w-4 h-4" />
                        <span>
                          传送至第 {selectedZone.roman} 狱 · 挑战{selectedZone.boss.name}
                        </span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onEnterDarkAbyss()}
                          className="flex-1 py-2 px-3 text-xs font-semibold bg-[#211914] hover:bg-[#2e221a] border border-[#6e5435] text-[#ebd8b5] cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Compass className="w-3.5 h-3.5 text-[#f0ba54]" />
                          <span>从遗忘墓地完整探索八狱</span>
                        </button>
                        {hud.mode === 'dark_abyss' && (
                          <button
                            type="button"
                            onClick={onReturnCampaign}
                            className="py-2 px-3 text-xs bg-[#181312] hover:bg-[#241c1a] border border-[#4a3a2b] text-[#c7b69e] cursor-pointer whitespace-nowrap"
                          >
                            返回主线
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Lore Strip matching Reference Image 1 */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#171210] border border-[#3d2e20] text-[11px] text-[#baa990]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#f0ba54]" />
                    <span>
                      八条锁链，八个主宰，打破他们，方能自由。所有石桥与八狱祭坛均为 3D 无缝连通场景。
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[#f0c76e]">
                    已征服 {slainCount} / 8 狱
                  </span>
                </div>
              </div>
            );
          })()}

          {/* ==================== 4.5. REAL-TIME 4-PLAYER CO-OP LOBBY ==================== */}
          {activePanel === 'coop' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Column: Room Join/Create + Live 4-Slot Squad Roster */}
              <div className="lg:col-span-7 space-y-4">
                <div className="p-4 border border-[#2d7a55] bg-[#101915] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#47e89b]" />
                      <h3 className="text-sm font-bold text-[#d4ffea]">
                        实时多人联机房间（单场景上限 {MAX_PLAYERS_PER_ROOM} 人）
                      </h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-mono border ${
                        coop.connected
                          ? 'bg-[#123324] border-[#3cd68c] text-[#7ff7be]'
                          : 'bg-[#1c1614] border-[#594635] text-[#bba78d]'
                      }`}
                    >
                      {coop.connected
                        ? `在线 · 房间 ${coop.roomId} (${coop.players.length}/${coop.maxPlayers})`
                        : coop.reconnecting
                          ? '重连中...'
                          : '单人离线模式'}
                    </span>
                  </div>

                  <p className="text-xs text-[#9dc4b1] leading-relaxed">
                    所有小怪与首领全队完全同步（位置、招式前摇、血量、击杀实时一致），并在现有 10 倍血量 / 2 倍攻击基础上按人数动态调整：
                    <span className="text-[#ffcf78] font-bold">2人 1.5倍</span> ·{' '}
                    <span className="text-[#ffaa55] font-bold">3人 2.0倍</span> ·{' '}
                    <span className="text-[#ff7855] font-bold">4人 3.0倍</span>。
                    {coop.connected && (
                      <span className="ml-1.5 font-mono font-bold text-[#ffe399]">
                        当前动态难度：怪物血攻 ×{(coop.partyScale || 1).toFixed(1)}
                      </span>
                    )}
                  </p>

                  {coop.error && (
                    <div className="p-2.5 text-xs bg-[#2b1010] border border-[#c93838] text-[#ffcccc]">
                      {coop.error}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9ebaa9]">冒险者昵称</span>
                      <input
                        type="text"
                        value={playerName}
                        maxLength={16}
                        onChange={(e) => onChangePlayerName(e.target.value)}
                        placeholder="输入联机昵称"
                        className="w-full px-3 py-2 text-xs bg-[#0c120f] border border-[#2f5e47] text-[#ecfff5] focus:outline-none focus:border-[#47e89b]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#9ebaa9]">房间代码（字母/数字）</span>
                      <input
                        type="text"
                        value={roomInput}
                        maxLength={16}
                        onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                        placeholder="例如 ABYSS1"
                        className="w-full px-3 py-2 text-xs font-mono bg-[#0c120f] border border-[#2f5e47] text-[#ecfff5] focus:outline-none focus:border-[#47e89b]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onJoinCoopRoom(roomInput)}
                      className="px-4 py-2 text-xs font-bold bg-[#1a593c] hover:bg-[#23754f] border border-[#47e89b] text-[#e8fff3] cursor-pointer"
                    >
                      {coop.connected ? '切换/加入房间' : '创建或加入房间'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const randCode = `RAID${Math.floor(100 + Math.random() * 900)}`;
                        setRoomInput(randCode);
                        onJoinCoopRoom(randCode);
                      }}
                      className="px-3.5 py-2 text-xs font-semibold bg-[#182921] hover:bg-[#223d30] border border-[#3a805e] text-[#c2f2d9] cursor-pointer"
                    >
                      随机开设 4 人房
                    </button>
                    {coop.connected && coop.roomId && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/?abyss=${hud.abyssZoneOrder ?? 1}&room=${encodeURIComponent(coop.roomId ?? 'ABYSS1')}`;
                            navigator.clipboard?.writeText(url).catch(() => {});
                            setCopyFeedback(`已复制联机邀请链接：${url}`);
                            window.setTimeout(() => setCopyFeedback(null), 3200);
                          }}
                          className="px-3 py-2 text-xs font-semibold bg-[#241c13] hover:bg-[#33271a] border border-[#b88b44] text-[#fce2ad] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          复制邀请链接
                        </button>
                        <button
                          type="button"
                          onClick={onSyncPartyScene}
                          className="px-3 py-2 text-xs font-semibold bg-[#291712] hover:bg-[#3d2119] border border-[#d67d3a] text-[#ffe1c2] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          全队同步到我所在场景
                        </button>
                        <button
                          type="button"
                          onClick={onLeaveCoopRoom}
                          className="px-3 py-2 text-xs font-semibold bg-[#291313] hover:bg-[#3d1b1b] border border-[#a83838] text-[#ffc9c9] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          退出联机
                        </button>
                      </>
                    )}
                  </div>

                  {copyFeedback && (
                    <div className="p-2 text-[11px] font-mono bg-[#19261f] border border-[#47e89b] text-[#baffde] break-all">
                      {copyFeedback}
                    </div>
                  )}
                </div>

                {/* 4-Slot Squad Roster */}
                <div className="p-4 border border-[#3d2e20] bg-[#161210] space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#f0d295] tracking-wide">
                      小队成员席位（{coop.players.length} / {MAX_PLAYERS_PER_ROOM}）
                    </h4>
                    <span className="text-[11px] text-[#9c8c78]">支持同屏实时移动、施法与共享首领血条</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[0, 1, 2, 3].map((slotIdx) => {
                      const p = coop.players[slotIdx];
                      if (!p) {
                        return (
                          <div
                            key={`empty_${slotIdx}`}
                            className="p-3 border border-dashed border-[#382d24] bg-[#110e0d] flex items-center justify-between text-xs text-[#6e6154]"
                          >
                            <span>席位 {slotIdx + 1} · 空位</span>
                            <span className="text-[10px]">等待队友加入</span>
                          </div>
                        );
                      }
                      const isSelf = p.id === coop.selfId;
                      const pct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
                      const pCls = CLASSES[p.classId];
                      return (
                        <div
                          key={p.id}
                          className="p-3 border bg-[#191513] space-y-2"
                          style={{ borderColor: isSelf ? '#47e89b' : '#4d3b2b' }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: p.colorHex }}
                              />
                              <span className="text-xs font-bold text-[#f5ebd8] truncate">
                                {p.name}
                                {p.isHost ? ' ★房主' : ''}
                                {isSelf ? ' (你)' : ''}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] text-[#cfa863] shrink-0">
                              Lv.{p.level} {pCls?.name ?? ''}
                            </span>
                          </div>
                          <div className="h-2 w-full bg-[#241918] overflow-hidden">
                            <div
                              className="h-full transition-transform duration-150 origin-left"
                              style={{
                                backgroundColor: pct > 35 ? '#35d484' : '#e04141',
                                transform: `scaleX(${pct / 100})`,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-[#a89882]">
                            <span className="truncate">{p.zoneName}</span>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  onTeleportToTeammate(p);
                                  onClose();
                                }}
                                className="px-2 py-0.5 bg-[#173828] hover:bg-[#22523a] border border-[#3db87d] text-[#c7ffe4] font-semibold cursor-pointer shrink-0"
                              >
                                传送身旁
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Live Active Rooms Directory + Real-Time Party Chat */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="p-4 border border-[#3d2e20] bg-[#161210] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#f0d295]">当前在线联机房间</h4>
                    <button
                      type="button"
                      onClick={() => void fetchLiveRooms()}
                      className="px-2 py-1 text-[10px] border border-[#59442b] hover:border-[#d9a852] text-[#d9c8ae] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${roomsLoading ? 'animate-spin' : ''}`} />
                      刷新
                    </button>
                  </div>

                  {liveRooms.length === 0 ? (
                    <p className="text-xs text-[#8c7d6b] py-2">
                      暂无公开在线房间，点击左侧「创建或加入房间」即可开启最多 4 人联机远征。
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-[145px] overflow-y-auto">
                      {liveRooms.map((rm) => {
                        const full = rm.playerCount >= rm.maxPlayers;
                        const isCur = coop.roomId === rm.roomId;
                        return (
                          <div
                            key={rm.roomId}
                            className="p-2.5 border border-[#382b20] bg-[#120e0d] flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-[#f0d7a3] truncate">
                                {rm.roomId}
                              </div>
                              <div className="text-[10px] text-[#9e8d77] truncate">
                                房主：{rm.hostName} · {rm.playerCount}/{rm.maxPlayers} 人
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={full && !isCur}
                              onClick={() => {
                                setRoomInput(rm.roomId);
                                onJoinCoopRoom(rm.roomId);
                              }}
                              className={`px-2.5 py-1 text-[11px] font-semibold border shrink-0 ${
                                isCur
                                  ? 'bg-[#183828] border-[#47e89b] text-[#baffde]'
                                  : full
                                    ? 'bg-[#1c1614] border-[#403329] text-[#706256] cursor-not-allowed'
                                    : 'bg-[#2b1e14] hover:bg-[#3d2a1b] border-[#cfa048] text-[#ffe5b0] cursor-pointer'
                              }`}
                            >
                              {isCur ? '当前房间' : full ? '已满 4/4' : '加入'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Party Chat */}
                <div className="flex-1 p-4 border border-[#3d2e20] bg-[#161210] flex flex-col min-h-[240px]">
                  <h4 className="text-xs font-bold text-[#f0d295] pb-2 border-b border-[#2e231b]">
                    小队实时战术频道
                  </h4>
                  <div
                    data-testid="coop-chat-log"
                    className="flex-1 overflow-y-auto py-2.5 space-y-1.5 text-xs max-h-[210px]"
                  >
                    {coop.chat.length === 0 ? (
                      <p className="text-[#7d6f60] text-[11px]">
                        加入房间后可在此与最多 3 位队友实时沟通战术、同步集结。
                      </p>
                    ) : (
                      coop.chat.map((m) => (
                        <div key={m.id} className="leading-snug">
                          {m.system ? (
                            <span className="text-[#69d6a1]">
                              [{m.senderName}] {m.text}
                            </span>
                          ) : (
                            <>
                              <span className="font-bold text-[#f2cf88]">{m.senderName}：</span>
                              <span className="text-[#ede1cc]">{m.text}</span>
                            </>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    className="pt-2 border-t border-[#2e231b] flex items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!chatInput.trim() || !coop.connected) return;
                      onSendCoopChat(chatInput);
                      setChatInput('');
                    }}
                  >
                    <input
                      type="text"
                      value={chatInput}
                      disabled={!coop.connected}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={coop.connected ? '输入小队战术消息...' : '请先加入联机房间'}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-[#0f0c0b] border border-[#453528] text-[#f2e6d0] focus:outline-none focus:border-[#d6a24c] disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!coop.connected || !chatInput.trim()}
                      aria-label="发送消息"
                      className="px-3 py-1.5 text-xs font-bold bg-[#291f15] hover:bg-[#3d2d1d] border border-[#b5873e] text-[#fae1ad] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                      发送
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 5. MMORPG EQUIPMENT TRADING & AUCTION HOUSE ==================== */}
          {activePanel === 'trade' && (
            <div className="space-y-4">
              {/* Sub-navigation Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3d2e20] pb-3">
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'auction' as const, label: '全服拍卖行' },
                    { id: 'sell' as const, label: '我的装备寄售' },
                    { id: 'camp' as const, label: '营地冒险者面对面交易' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setTradeTab(tab.id);
                        setTradeFeedback(null);
                      }}
                      className={`px-3.5 py-2 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                        tradeTab === tab.id
                          ? 'bg-[#2e1f14] border-[#d9a44c] text-[#fce3b1]'
                          : 'bg-[#171210] border-[#3d2f24] text-[#b5a48e] hover:text-[#e8dcc4]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-[#f2c96b]">
                  <Coins className="w-4 h-4" />
                  <span>可用金币：{saveState.gold} G</span>
                </div>
              </div>

              {tradeFeedback && (
                <div className="p-2.5 text-xs bg-[#211913] border border-[#a87e3a] text-[#fae2b4]">
                  {tradeFeedback}
                </div>
              )}

              {/* Tab A: Realm Auction House */}
              {tradeTab === 'auction' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        ['all', '全部品质'],
                        ['set', '绿色套装'],
                        ['unique', '传奇暗金'],
                        ['rare', '稀有装备'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setMarketRarityFilter(val)}
                        className={`px-2.5 py-1 text-xs border cursor-pointer ${
                          marketRarityFilter === val
                            ? 'bg-[#2b2016] border-[#c99542] text-[#fae2b1]'
                            : 'bg-[#140f0e] border-[#382b20] text-[#a3937e]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {saveState.marketListings
                      .filter(
                        (l) =>
                          marketRarityFilter === 'all' ||
                          l.item.rarity === marketRarityFilter
                      )
                      .map((listing) => {
                        const meta = RARITY_META[listing.item.rarity];
                        const canAfford = saveState.gold >= listing.priceGold;
                        return (
                          <div
                            key={listing.id}
                            className="p-3.5 border flex flex-col justify-between gap-2.5"
                            style={{
                              borderColor: meta.border,
                              backgroundColor: meta.bg,
                            }}
                          >
                            <div>
                              <div className="flex items-baseline justify-between gap-2">
                                <span
                                  className="text-sm font-bold truncate"
                                  style={{ color: meta.color }}
                                >
                                  {listing.item.name}
                                </span>
                                <span className="text-[10px] text-[#b8a892] shrink-0">
                                  {meta.label} · {SLOT_LABELS[listing.item.slot]}
                                </span>
                              </div>
                              <div className="mt-1 text-xs text-[#e6d9c5]">
                                {formatItemStats(listing.item).join(' · ')}
                              </div>
                              <div className="mt-1 text-[11px] text-[#a3937f]">
                                卖家：{listing.sellerName}（{listing.sellerGuild}）
                                {listing.item.classReq
                                  ? ` · 职业：${CLASSES[listing.item.classReq].name}`
                                  : ''}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-white/10">
                              <span className="font-mono text-sm font-bold tabular-nums text-[#f2c85b]">
                                {listing.priceGold} G
                              </span>

                              {listing.isPlayerListing ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSimulateSale(listing.id);
                                      setTradeFeedback(
                                        `「${listing.item.name}」已被全服冒险者拍下！获得 ${listing.priceGold} 金币`
                                      );
                                    }}
                                    className="px-3 py-1 text-xs font-semibold bg-[#1c331e] hover:bg-[#264729] border border-[#45b85c] text-[#a8f5b8] cursor-pointer"
                                  >
                                    立刻成交收款
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onCancelMarketListing(listing.id)}
                                    className="px-2.5 py-1 text-xs bg-[#241a18] border border-[#614a3b] text-[#d6c5ad] cursor-pointer"
                                  >
                                    下架
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canAfford}
                                  onClick={() => {
                                    onBuyMarketListing(listing.id);
                                    setTradeFeedback(
                                      `已购入「${listing.item.name}」，请前往装备背包 [I] 穿戴！`
                                    );
                                  }}
                                  className="px-3.5 py-1.5 text-xs font-bold bg-[#87221d] hover:bg-[#a62b24] disabled:opacity-40 border border-[#d6a049] text-[#fdf3dc] cursor-pointer disabled:cursor-not-allowed"
                                >
                                  {canAfford ? '一口价购买' : '金币不足'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Tab B: Player Listing Console */}
              {tradeTab === 'sell' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-[#171110] border border-[#453528] space-y-3">
                    <h3 className="text-sm font-bold text-[#f0d295]">上架背包装备至全服拍卖行</h3>
                    {saveState.inventory.length === 0 ? (
                      <p className="text-xs text-[#9e8e79]">
                        背包中暂无可寄售的装备。战斗拾取战利品后即可在此挂牌交易。
                      </p>
                    ) : (
                      <>
                        <label className="block text-xs text-[#c4b49d]">
                          选择要寄售的装备
                          <select
                            value={listItemId || saveState.inventory[0]?.id || ''}
                            onChange={(e) => setListItemId(e.target.value)}
                            className="mt-1.5 w-full bg-[#100c0b] border border-[#59442e] px-3 py-2 text-xs text-[#f2e4cc]"
                          >
                            {saveState.inventory.map((it) => (
                              <option key={it.id} value={it.id}>
                                [{RARITY_META[it.rarity].label}] {it.name}（参考价 {it.valueGold}G）
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="block text-xs text-[#c4b49d]">
                          设定一口价（金币）
                          <input
                            type="number"
                            min={10}
                            max={99999}
                            value={listPrice}
                            onChange={(e) => setListPrice(e.target.value)}
                            className="mt-1.5 w-full bg-[#100c0b] border border-[#59442e] px-3 py-2 text-xs font-mono tabular-nums text-[#f2e4cc]"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            const chosen = listItemId || saveState.inventory[0]?.id;
                            const price = Number(listPrice);
                            if (!chosen || !Number.isFinite(price) || price < 10) {
                              setTradeFeedback('请输入不低于 10 金币的有效挂牌价格');
                              return;
                            }
                            onListOnMarket(chosen, price);
                            setListItemId('');
                            setTradeFeedback(`装备已成功上架全服拍卖行，标价 ${Math.round(price)}G！`);
                          }}
                          className="w-full py-2.5 text-xs font-bold bg-[#2e2014] hover:bg-[#47311e] border border-[#cfa048] text-[#fce4b3] cursor-pointer"
                        >
                          确认挂牌寄售
                        </button>
                      </>
                    )}
                  </div>

                  <div className="p-4 bg-[#171110] border border-[#453528] space-y-2.5">
                    <h3 className="text-sm font-bold text-[#f0d295]">我的在售订单</h3>
                    {saveState.marketListings.filter((l) => l.isPlayerListing).length === 0 ? (
                      <p className="text-xs text-[#9e8e79]">当前没有正在拍卖行寄售的装备。</p>
                    ) : (
                      saveState.marketListings
                        .filter((l) => l.isPlayerListing)
                        .map((l) => (
                          <div
                            key={l.id}
                            className="p-2.5 bg-[#120d0c] border border-[#4f3d2b] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div
                                className="text-xs font-bold truncate"
                                style={{ color: RARITY_META[l.item.rarity].color }}
                              >
                                {l.item.name}
                              </div>
                              <div className="font-mono text-[11px] tabular-nums text-[#e6be5c]">
                                {l.priceGold} G
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onSimulateSale(l.id);
                                  setTradeFeedback(`「${l.item.name}」成交！入账 ${l.priceGold}G`);
                                }}
                                className="px-2.5 py-1 text-[11px] bg-[#1b301d] border border-[#45b85c] text-[#a5f5b4] cursor-pointer"
                              >
                                成交收款
                              </button>
                              <button
                                type="button"
                                onClick={() => onCancelMarketListing(l.id)}
                                className="px-2 py-1 text-[11px] bg-[#211917] border border-[#594435] text-[#cbbba3] cursor-pointer"
                              >
                                撤回
                              </button>
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              )}

              {/* Tab C: Camp Direct Player-to-Player Trade */}
              {tradeTab === 'camp' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {saveState.tradeOffers.map((offer) => {
                    const meta = RARITY_META[offer.offerItem.rarity];
                    const canAfford = saveState.gold >= offer.askGold;
                    return (
                      <div
                        key={offer.id}
                        className="p-3.5 bg-[#171110] border border-[#4a3726] flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div>
                            <div className="text-sm font-bold text-[#f2d699]">
                              {offer.traderName}
                            </div>
                            <div className="text-[11px] text-[#9e8e78]">
                              {offer.traderTitle} · {CLASSES[offer.traderClass].name}
                            </div>
                          </div>
                          <p className="text-xs text-[#cbbca4] leading-relaxed">
                            「{offer.greeting}」
                          </p>
                          <div
                            className="p-2.5 border"
                            style={{
                              borderColor: meta.border,
                              backgroundColor: meta.bg,
                            }}
                          >
                            <div
                              className="text-xs font-bold"
                              style={{ color: meta.color }}
                            >
                              {offer.offerItem.name}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#e3d7c3]">
                              {formatItemStats(offer.offerItem).join(' · ')}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={offer.completed || !canAfford}
                          onClick={() => {
                            onAcceptCampTrade(offer.id);
                            setTradeFeedback(
                              `已与 ${offer.traderName} 完成面对面交易，获得「${offer.offerItem.name}」！`
                            );
                          }}
                          className="w-full py-2 text-xs font-bold bg-[#85211c] hover:bg-[#a62922] disabled:opacity-40 border border-[#d6a049] text-[#fdf3dc] cursor-pointer disabled:cursor-not-allowed"
                        >
                          {offer.completed
                            ? '已完成交易'
                            : canAfford
                              ? `支付 ${offer.askGold}G 立刻交易`
                              : `需要 ${offer.askGold}G`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface StatusModalProps {
  screenState: GameScreenState;
  hud: RuntimeHudSnapshot;
  onResume: () => void;
  onRestartStage: () => void;
  onNextStage: () => void;
  onReturnTitle: () => void;
}

export function StatusModal({
  screenState,
  hud,
  onResume,
  onRestartStage,
  onNextStage,
  onReturnTitle,
}: StatusModalProps) {
  if (screenState !== 'paused' && screenState !== 'gameover') return null;

  const isPaused = screenState === 'paused';
  const outcome = hud.runOutcome;
  const isVictory = Boolean(outcome?.victory);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/78">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isPaused ? '游戏已暂停' : outcome?.headline ?? '战斗结算'}
        className="w-full max-w-[460px] bg-[#140e0d] border border-[#8f6d3d] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.92)] text-center space-y-5"
      >
        <div className="space-y-1.5">
          <div className="text-xs tracking-[0.25em] text-[#c79e58] font-mono">
            {isPaused ? 'SANCTUARY PAUSED' : isVictory ? 'VICTORY' : 'YOU HAVE FALLEN'}
          </div>
          <h2 className="text-2xl font-bold text-[#f7e2b5]">
            {isPaused ? '冒险已暂停' : outcome?.headline ?? '战斗结束'}
          </h2>
          <p className="text-xs text-[#bfb099] leading-relaxed">
            {isPaused
              ? `${hud.zoneName} · 随时可继续征战或调整装备与技能树。`
              : outcome?.subtitle}
          </p>
        </div>

        {/* 3 Tabular-Nums Metric Tiles */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 bg-[#1c1412] border border-[#453526]">
            <div className="text-[11px] text-[#9e8e78]">
              {isPaused ? '英雄等级' : '击杀魔物'}
            </div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#f2d699]">
              {isPaused ? `Lv.${hud.level}` : outcome?.kills ?? 0}
            </div>
          </div>
          <div className="p-3 bg-[#1c1412] border border-[#453526]">
            <div className="text-[11px] text-[#9e8e78]">
              {isPaused ? '持有金币' : '最高连斩'}
            </div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#f2d699]">
              {isPaused ? `${hud.gold}G` : outcome?.maxCombo ?? 0}
            </div>
          </div>
          <div className="p-3 bg-[#1c1412] border border-[#453526]">
            <div className="text-[11px] text-[#9e8e78]">
              {isPaused
                ? '目标进度'
                : outcome?.bossHpPctRemaining !== undefined && !isVictory
                  ? 'Boss剩余血量'
                  : '暗金/套装'}
            </div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#f2d699]">
              {isPaused
                ? `${hud.objectiveProgress}/${hud.objectiveTarget}`
                : outcome?.bossHpPctRemaining !== undefined && !isVictory
                  ? `${outcome.bossHpPctRemaining}%`
                  : outcome?.highTierLoot ?? 0}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2.5 pt-1">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 text-sm font-bold bg-[#8c1f1f] hover:bg-[#a82626] border border-[#d6a049] text-[#fdf3dc] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              继续战斗
            </button>
          ) : isVictory ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextStage}
              className="w-full py-3 text-sm font-bold bg-[#8c1f1f] hover:bg-[#a82626] border border-[#d6a049] text-[#fdf3dc] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              {hud.mode === 'boss_arena'
                ? '挑战另一位 3D 骨骼魔神'
                : hud.mode === 'dungeon'
                  ? `挑战第 ${Math.min(10, hud.dungeonTier + 1)} 层秘境`
                  : hud.actIndex < ACTS.length - 1
                    ? `踏入 ${ACTS[hud.actIndex + 1].roman}`
                    : '开启无尽秘境模式'}
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestartStage}
              className="w-full py-3 text-sm font-bold bg-[#8c1f1f] hover:bg-[#a82626] border border-[#d6a049] text-[#fdf3dc] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              营地复活再战
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestartStage}
              className="py-2.5 text-xs font-semibold bg-[#1f1714] hover:bg-[#2e221c] border border-[#594430] text-[#dfd0b8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              重置当前关卡
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="py-2.5 text-xs font-semibold bg-[#1f1714] hover:bg-[#2e221c] border border-[#594430] text-[#dfd0b8] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              返回标题选角
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
