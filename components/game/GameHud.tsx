'use client';

import React, { useEffect, useRef } from 'react';
import {
  Backpack,
  BookOpen,
  Compass,
  Map,
  Pause,
  Skull,
  Sparkles,
  Store,
  Users,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { CLASSES, SUPPORT_GEMS } from '@/lib/game/data';
import type { CoopRoomSnapshot } from '@/lib/game/coopClient';
import type { CoopPlayerState } from '@/lib/game/coopProtocol';
import type {
  ActivePanel,
  AilmentType,
  DamageNumberEvent,
  RuntimeHudSnapshot,
} from '@/lib/game/types';

interface GameHudProps {
  hud: RuntimeHudSnapshot;
  skillPoints: number;
  activePanel: ActivePanel;
  muted: boolean;
  damageNumbers: DamageNumberEvent[];
  coop: CoopRoomSnapshot;
  onTogglePanel: (panel: Exclude<ActivePanel, null>) => void;
  onCastSkill: (slot: number) => void;
  onBasicAttack: () => void;
  onDodgeRoll: () => void;
  onUsePotion: (kind: 'hp' | 'mana') => void;
  onPickupLoot: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onTeleportToTeammate: (player: CoopPlayerState) => void;
}

const AILMENT_META: Record<
  AilmentType,
  { label: string; color: string; bg: string; border: string }
> = {
  ignite: { label: '点燃', color: '#ff8a4c', bg: '#2b130a', border: '#c44a1c' },
  chill: { label: '冰缓', color: '#78dcff', bg: '#0c1f2b', border: '#2e88b5' },
  shock: { label: '感电', color: '#c4a8ff', bg: '#1a122e', border: '#7b5cd6' },
  poison: { label: '剧毒', color: '#70f28b', bg: '#0d2614', border: '#2d9e49' },
  bleed: { label: '流血', color: '#ff6e75', bg: '#2b0e11', border: '#b82e37' },
};

export function GameHud({
  hud,
  skillPoints,
  activePanel,
  muted,
  damageNumbers,
  coop,
  onTogglePanel,
  onCastSkill,
  onBasicAttack,
  onDodgeRoll,
  onUsePotion,
  onPickupLoot,
  onToggleMute,
  onPause,
  onTeleportToTeammate,
}: GameHudProps) {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  // Render live Canvas2D Minimap (real dungeon walls, shrines, bosses, enemies, loot, portal)
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = 'rgba(14, 11, 12, 0.88)';
    ctx.fillRect(0, 0, size, size);

    const effectiveRadius = hud.mode === 'dark_abyss' ? 115 : Math.max(24, hud.worldRadius);
    const scale = (half - 8) / effectiveRadius;
    const player = hud.minimapEntities.find((e) => e.kind === 'player') ?? {
      x: 0,
      z: 0,
    };

    if (hud.dungeonWalls && hud.dungeonWalls.length > 0) {
      ctx.fillStyle = 'rgba(98, 88, 108, 0.72)';
      for (const w of hud.dungeonWalls) {
        const mx = half + (w.x - player.x) * scale;
        const my = half + (w.z - player.z) * scale;
        const s = Math.max(2.5, w.size * scale);
        ctx.fillRect(mx - s / 2, my - s / 2, s, s);
      }
    } else {
      ctx.strokeStyle = 'rgba(176, 146, 98, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const ent of hud.minimapEntities) {
      let mx = half + (ent.x - player.x) * scale;
      let my = half + (ent.z - player.z) * scale;
      const distFromCenter = Math.hypot(mx - half, my - half);
      const maxR = half - 5;
      if (distFromCenter > maxR) {
        if (ent.kind === 'teammate' || ent.kind === 'boss') {
          mx = half + ((mx - half) / distFromCenter) * maxR;
          my = half + ((my - half) / distFromCenter) * maxR;
        } else {
          continue;
        }
      }

      if (ent.kind === 'player') {
        ctx.fillStyle = '#fff3d1';
        ctx.beginPath();
        ctx.arc(half, half, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'teammate') {
        ctx.fillStyle = '#3ef09a';
        ctx.beginPath();
        ctx.moveTo(mx, my - 4.5);
        ctx.lineTo(mx + 4.5, my);
        ctx.lineTo(mx, my + 4.5);
        ctx.lineTo(mx - 4.5, my);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0d2619';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (ent.kind === 'boss') {
        ctx.fillStyle = '#ff3626';
        ctx.beginPath();
        ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffd966';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (ent.kind === 'elite') {
        ctx.fillStyle = '#f2b838';
        ctx.beginPath();
        ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'enemy') {
        ctx.fillStyle = '#cc3b3b';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      } else if (ent.kind === 'loot') {
        ctx.fillStyle = '#4de36b';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      } else if (ent.kind === 'shrine') {
        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.arc(mx, my, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'portal') {
        ctx.fillStyle = '#52b8ff';
        ctx.beginPath();
        ctx.arc(mx, my, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'minion') {
        ctx.fillStyle = '#7bf5a8';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    }
    ctx.restore();

    ctx.strokeStyle = '#8c6d3b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();
  }, [hud.minimapEntities, hud.dungeonWalls, hud.worldRadius, hud.mode]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const manaPct = Math.max(0, Math.min(100, (hud.mana / Math.max(1, hud.maxMana)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpNeeded)) * 100));
  const dodgeCdRatio =
    hud.dodgeCooldownTotal > 0
      ? Math.max(0, Math.min(1, hud.dodgeCooldown / hud.dodgeCooldownTotal))
      : 0;
  const lowHp = hpPct < 28;

  const row1Skills = hud.skills.slice(0, 5);
  const row2Skills = hud.skills.slice(5, 10);

  const renderSkillButton = (sk: RuntimeHudSnapshot['skills'][number]) => {
    const cdRatio =
      sk.cooldownTotal > 0 ? sk.cooldownRemaining / sk.cooldownTotal : 0;
    const isLocked = sk.rank === 0;
    return (
      <button
        key={sk.skillId}
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          if (isLocked) {
            onTogglePanel('skills');
          } else {
            onCastSkill(sk.slotIndex);
          }
        }}
        aria-label={`技能 ${sk.keyLabel}: ${sk.name}${isLocked ? '（未解锁）' : ''}`}
        title={`${sk.name} [${sk.keyLabel}]${isLocked ? ' · 按 K 解锁' : ` · 法力 ${sk.manaCost} · 冷却 ${sk.cooldownTotal}s`}`}
        className={`relative h-[38px] px-1.5 flex flex-col justify-between border overflow-hidden cursor-pointer transition-colors text-left ${
          isLocked
            ? 'bg-[#110d0c] border-[#30251f] text-[#66594c] hover:border-[#6e5435]'
            : sk.canCast
              ? 'bg-[#201714] border-[#785a35] hover:border-[#ebbc63] text-[#f5e7cf]'
              : 'bg-[#161110] border-[#4a3929] text-[#8f7f6d]'
        }`}
      >
        {cdRatio > 0 && (
          <div
            className="absolute inset-0 bg-black/72 origin-bottom pointer-events-none"
            style={{ transform: `scaleY(${cdRatio})` }}
          />
        )}

        {/* Top row: keycap + socketed support gem swatches */}
        <div className="relative z-10 flex items-center justify-between gap-1 pt-0.5">
          <span className="font-mono text-[9px] font-bold leading-none text-[#d6ba89]">
            [{sk.keyLabel}]
          </span>
          {sk.gems.length > 0 ? (
            <span className="flex items-center gap-0.5">
              {sk.gems.map((gid) => (
                <span
                  key={gid}
                  className="w-1.5 h-1.5 block border border-black/70"
                  style={{ backgroundColor: SUPPORT_GEMS[gid]?.color ?? '#f2c85b' }}
                />
              ))}
            </span>
          ) : (
            <span className="font-mono text-[8px] tabular-nums text-[#8f7e69]">
              {isLocked ? 'K解锁' : `${sk.manaCost}M`}
            </span>
          )}
        </div>

        {/* Bottom row: skill name + live cooldown */}
        <div className="relative z-10 flex items-baseline justify-between gap-1 pb-0.5">
          <span
            className="text-[10px] font-semibold leading-none truncate"
            style={{ color: !isLocked ? sk.accentColor : undefined }}
          >
            {sk.name}
          </span>
          {sk.cooldownRemaining > 0 && (
            <span className="font-mono text-[9px] tabular-nums font-bold text-[#ffdf94] shrink-0">
              {sk.cooldownRemaining}s
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Critical low-HP peripheral blood vignette */}
      {lowHp && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 110px 28px rgba(175, 16, 16, 0.55)',
          }}
        />
      )}

      {/* Floating Combat Damage, Ailment & Loot Numbers */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {damageNumbers.map((d) => (
          <div
            key={d.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-mono tabular-nums font-bold pointer-events-none"
            style={{
              left: `${d.x}%`,
              top: `${d.y}%`,
              color:
                d.kind === 'crit'
                  ? '#ffdc5c'
                  : d.kind === 'ailment'
                    ? '#ff9843'
                    : d.kind === 'heal'
                      ? '#4ee87c'
                      : d.kind === 'enemyHit'
                        ? '#ff4d4d'
                        : d.kind === 'loot'
                          ? '#78e6ff'
                          : '#f5efe6',
              fontSize:
                d.kind === 'crit'
                  ? '18px'
                  : d.kind === 'loot'
                    ? '12px'
                    : d.kind === 'ailment'
                      ? '13px'
                      : '14px',
              textShadow: '0 2px 4px rgba(0,0,0,0.95)',
            }}
          >
            {d.value}
          </div>
        ))}
      </div>

      {/* TOP-LEFT COMPACT ZONE, OBJECTIVE & CO-OP SQUAD CLUSTER */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 w-[min(290px,46vw)] flex flex-col gap-2">
        <div className="bg-[#120d0c]/92 border border-[#5e472b] px-3.5 py-2.5 shadow-[0_6px_18px_rgba(0,0,0,0.75)]">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-bold text-[#ebd3a0] tracking-wide truncate">
              {hud.zoneName}
            </h2>
            <span className="font-mono text-[11px] tabular-nums text-[#d6a94e] shrink-0">
              Lv.{hud.level} · {hud.gold}G
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#c7b79f]">
            <span className="truncate">{hud.objectiveText}</span>
            {!hud.bossActive && (
              <span className="font-mono tabular-nums text-[#f0c76e] shrink-0">
                {hud.objectiveProgress}/{hud.objectiveTarget}
              </span>
            )}
          </div>
          {!hud.bossActive && (
            <div className="mt-1.5 h-1.5 w-full bg-[#241b18] overflow-hidden">
              <div
                className="h-full bg-[#b83227] transition-transform duration-150 origin-left"
                style={{
                  transform: `scaleX(${Math.min(1, hud.objectiveProgress / Math.max(1, hud.objectiveTarget))})`,
                }}
              />
            </div>
          )}
        </div>

        {/* LIVE 4-PLAYER CO-OP SQUAD HUD */}
        {coop.connected && coop.roomId && (
          <div
            data-testid="coop-squad-hud"
            className="bg-[#0e1512]/92 border border-[#2d7a55] px-3 py-2 shadow-[0_6px_18px_rgba(0,0,0,0.78)] pointer-events-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1d4030]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Users className="w-3.5 h-3.5 text-[#47e89b] shrink-0" />
                <span className="text-[11px] font-bold text-[#bfffe0] truncate">
                  联机小队 · {coop.roomId}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  data-testid="coop-party-scale-badge"
                  className="px-1.5 py-0.5 text-[9px] font-mono tabular-nums font-bold bg-[#291712] border border-[#b85a35] text-[#ffc49e]"
                  title="联机队伍动态难度倍率（2人1.5x · 3人2.0x · 4人3.0x）"
                >
                  怪物血攻 ×{(coop.partyScale || hud.coopPartyScale || 1).toFixed(1)}
                </span>
                <span className="font-mono text-[10px] tabular-nums font-bold text-[#5ef2ac]">
                  {coop.players.length}/{coop.maxPlayers}
                </span>
              </div>
            </div>

            <div className="mt-1.5 space-y-1.5">
              {coop.players.map((p) => {
                const isSelf = p.id === coop.selfId;
                const pHpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
                const clsName = CLASSES[p.classId]?.name ?? '勇者';
                return (
                  <div key={p.id} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-1.5 text-[11px]">
                      <span className="flex items-center gap-1 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: p.colorHex }}
                        />
                        <span className="truncate font-semibold text-[#e6f7ee]">
                          {p.name}
                          {p.isHost ? ' ★' : ''}
                          {isSelf ? ' (我)' : ''}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[9px] text-[#8ebaa3]">
                          Lv.{p.level} {clsName}
                        </span>
                        {!isSelf && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onTeleportToTeammate(p);
                            }}
                            className="px-1.5 py-0.5 text-[9px] font-semibold bg-[#183829] hover:bg-[#23543d] border border-[#3aa673] text-[#c7ffe4] cursor-pointer"
                          >
                            传送
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-[#192420] overflow-hidden">
                      <div
                        className="h-full transition-transform duration-150 origin-left"
                        style={{
                          backgroundColor: pHpPct > 35 ? '#35d484' : '#e04141',
                          transform: `scaleX(${pHpPct / 100})`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* TOP-CENTER BOSS HEALTH + POE2 HEAVY-STUN STAGGER BAR + AILMENTS */}
      {hud.bossActive && (
        <div className="absolute top-3.5 left-1/2 -translate-x-1/2 w-[min(470px,62vw)] bg-[#140b0b]/95 border border-[#a8382c] px-4 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.85)]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold text-[#ffcf78] tracking-wide">
              {hud.bossName}
            </span>
            <span className="text-[11px] text-[#c79e8d]">{hud.bossTitle}</span>
          </div>

          {/* Boss Crimson HP Gauge */}
          <div className="mt-1.5 h-3 w-full bg-[#291313] border border-[#592420] relative overflow-hidden">
            <div
              className="h-full bg-[#bd2020] transition-transform duration-150 origin-left"
              style={{
                transform: `scaleX(${Math.max(0, hud.bossHp / Math.max(1, hud.bossMaxHp))})`,
              }}
            />
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] tabular-nums text-[#fff3e0]">
              {hud.bossHp} / {hud.bossMaxHp}
            </span>
          </div>

          {/* PoE2 Heavy-Stun / Stagger Bar */}
          <div className="mt-1 flex items-center gap-2">
            <span className="text-[10px] font-semibold text-[#e6be6a] shrink-0">
              {hud.bossStunned ? '重击破防 +35%' : '失衡槽'}
            </span>
            <div className="flex-1 h-1.5 bg-[#241b12] border border-[#594423] overflow-hidden">
              <div
                className="h-full transition-transform duration-150 origin-left"
                style={{
                  backgroundColor: hud.bossStunned ? '#ffe169' : '#d69738',
                  transform: `scaleX(${
                    hud.bossStunned
                      ? 1
                      : Math.min(1, hud.bossStagger / Math.max(1, hud.bossMaxStagger))
                  })`,
                }}
              />
            </div>
            <span className="font-mono text-[9px] tabular-nums text-[#cfa968] shrink-0">
              {hud.bossStunned
                ? 'STUN'
                : `${Math.round((hud.bossStagger / Math.max(1, hud.bossMaxStagger)) * 100)}%`}
            </span>
          </div>

          {/* Active Boss Elemental Ailments */}
          {hud.bossAilments.length > 0 && (
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              {hud.bossAilments.map((ail) => {
                const m = AILMENT_META[ail];
                return (
                  <span
                    key={ail}
                    className="px-1.5 py-0.5 text-[10px] font-bold border leading-none"
                    style={{
                      color: m.color,
                      backgroundColor: m.bg,
                      borderColor: m.border,
                    }}
                  >
                    {m.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT MINIMAP & UTILITY CONTROLS */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-start gap-2.5">
        <div className="flex flex-col gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? '开启音效' : '静音'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 flex items-center justify-center bg-[#140f0e]/92 border border-[#5c462c] hover:border-[#cfa054] text-[#dfd0b8] cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="暂停游戏"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 flex items-center justify-center bg-[#140f0e]/92 border border-[#5c462c] hover:border-[#cfa054] text-[#dfd0b8] cursor-pointer transition-colors"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
        <div className="hidden sm:block relative">
          <canvas
            ref={minimapRef}
            width={112}
            height={112}
            className="block rounded-full shadow-[0_6px_18px_rgba(0,0,0,0.8)]"
          />
          {hud.comboCount >= 3 && (
            <div className="mt-1 text-center font-mono text-xs tabular-nums font-bold text-[#f2be4b]">
              {hud.comboCount} 连斩
            </div>
          )}
        </div>
      </div>

      {/* CONTEXTUAL LOOT PICKUP PROMPT, ACTIVE BUFF & TOAST BANNER */}
      {(hud.toastMessage || hud.nearbyLootName || hud.activeBuffText) && (
        <div className="absolute bottom-[132px] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
          {hud.activeBuffText && (
            <div className="px-3 py-0.5 text-[11px] font-semibold bg-[#24190d]/92 border border-[#cfa046] text-[#ffe599]">
              {hud.activeBuffText}
            </div>
          )}
          {hud.nearbyLootName && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPickupLoot();
              }}
              className="pointer-events-auto px-3.5 py-1 text-xs font-semibold bg-[#172116]/95 border border-[#45b85c] text-[#9ff5ae] hover:bg-[#1e301c] cursor-pointer"
            >
              按 [C] 或点击拾取：{hud.nearbyLootName}
            </button>
          )}
          {hud.toastMessage && (
            <div className="px-4 py-1 text-xs font-medium bg-[#140e0d]/95 border border-[#785c34] text-[#f2dfbc] shadow-[0_4px_16px_rgba(0,0,0,0.8)]">
              {hud.toastMessage}
            </div>
          )}
        </div>
      )}

      {/* POE2 × DIABLO II GOTHIC BOTTOM ACTION BAR (Life Orb + 10 Skills / Dodge / Flasks + Mana Orb) */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[min(1010px,98vw)] flex items-end justify-center gap-2 sm:gap-2.5">
        {/* LEFT CRIMSON LIFE ORB */}
        <div
          className="relative w-[74px] h-[74px] sm:w-[88px] sm:h-[88px] rounded-full border-2 border-[#8c6b3b] bg-[#1a0a0a] overflow-hidden shrink-0 shadow-[0_6px_22px_rgba(0,0,0,0.88)]"
          aria-label={`生命值 ${hud.hp} / ${hud.maxHp}`}
        >
          <div
            className="absolute inset-x-0 bottom-0 bg-[#9e1616] transition-transform duration-150 origin-bottom"
            style={{
              height: '100%',
              transform: `scaleY(${hpPct / 100})`,
              boxShadow: 'inset 0 8px 16px rgba(255,95,75,0.45)',
            }}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] tracking-wider text-[#f2cfc4]">生命</span>
            <span className="font-mono text-xs sm:text-sm font-bold tabular-nums text-white drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
              {hud.hp}
            </span>
          </div>
        </div>

        {/* CENTER GOTHIC STONE CONSOLE */}
        <div className="flex-1 min-w-0 max-w-[800px] bg-[#130e0d]/95 border border-[#6b5231] px-2.5 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.88)] pointer-events-auto">
          {/* Top Utility Strip: XP Bar + 5 Compact Panel Buttons */}
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[#33271e]">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className="font-mono text-[10px] tabular-nums text-[#c4a876] shrink-0">
                XP {hud.xp}/{hud.xpNeeded}
              </span>
              <div className="flex-1 h-1.5 bg-[#241c18] overflow-hidden">
                <div
                  className="h-full bg-[#cfa042] origin-left transition-transform duration-200"
                  style={{ transform: `scaleX(${xpPct / 100})` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {[
                { id: 'inventory' as const, label: '装备', key: 'I', icon: <Backpack className="w-3 h-3" /> },
                {
                  id: 'skills' as const,
                  label: skillPoints > 0 ? `技能+${skillPoints}` : '技能',
                  key: 'K',
                  icon: <Sparkles className="w-3 h-3" />,
                },
                { id: 'acts' as const, label: '剧情', key: 'M', icon: <BookOpen className="w-3 h-3" /> },
                { id: 'dungeon' as const, label: '秘境', key: 'G', icon: <Compass className="w-3 h-3" /> },
                { id: 'abyss' as const, label: '深渊', key: 'N', icon: <Map className="w-3 h-3" /> },
                { id: 'bosses' as const, label: '魔神', key: 'B', icon: <Skull className="w-3 h-3" /> },
                {
                  id: 'coop' as const,
                  label: coop.connected ? `联机 ${coop.players.length}/${coop.maxPlayers}` : '联机',
                  key: 'U',
                  icon: <Users className="w-3 h-3" />,
                },
                { id: 'trade' as const, label: '交易', key: 'T', icon: <Store className="w-3 h-3" /> },
              ].map((btn) => {
                const active = activePanel === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTogglePanel(btn.id);
                    }}
                    aria-label={`${btn.label} (${btn.key})`}
                    className={`h-6 px-2 flex items-center gap-1 border text-[10px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#332217] border-[#dfa950] text-[#ffe8b3]'
                        : btn.id === 'coop'
                          ? coop.connected
                            ? 'bg-[#122b20] border-[#3cd68c] text-[#bdfce0] hover:border-[#6ff7b6]'
                            : 'bg-[#10211a] border-[#2d7a55] text-[#9be8c3] hover:border-[#47e89b]'
                          : btn.id === 'abyss'
                            ? 'bg-[#2a1712] border-[#d68c3a] text-[#ffe1a6] hover:border-[#ffbf5c] hover:text-[#fff6dc]'
                            : btn.id === 'bosses'
                              ? 'bg-[#291311] border-[#a83e2b] text-[#ffccb8] hover:border-[#ff7b47] hover:text-[#fff0e0]'
                              : btn.id === 'skills' && skillPoints > 0
                                ? 'bg-[#291d12] border-[#cfa048] text-[#ffe3a3]'
                                : 'bg-[#1a1412] border-[#453528] text-[#cbbba3] hover:border-[#9e7a44] hover:text-[#f7e8cc]'
                    }`}
                  >
                    {btn.icon}
                    <span>{btn.label}</span>
                    <span className="hidden md:inline font-mono text-[9px] text-[#9e8d75]">
                      [{btn.key}]
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Combat Deck: Left Flask+Dodge | Center 10 Skills (2 rows x 5) | Right Flask+Attack */}
          <div className="flex items-stretch gap-1.5">
            {/* Left Flank: Life Flask [Z] + PoE2 Dodge Roll [Shift] */}
            <div className="flex flex-col gap-1 w-[62px] shrink-0">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onUsePotion('hp');
                }}
                aria-label={`生命药水 剩余 ${hud.hpPotions}`}
                className="h-[38px] flex items-center justify-between px-1.5 bg-[#2b1010] border border-[#8f2e2e] hover:border-[#e65555] text-[#ffd4d4] cursor-pointer"
              >
                <span className="text-[10px] font-semibold">红药</span>
                <span className="flex flex-col items-end leading-none">
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    {hud.hpPotions}
                  </span>
                  <span className="font-mono text-[8px] text-[#e09999]">[Z]</span>
                </span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onDodgeRoll();
                }}
                aria-label="翻滚闪避 (Shift)"
                className={`relative h-[38px] flex flex-col items-center justify-center border overflow-hidden cursor-pointer transition-colors ${
                  hud.isDodging
                    ? 'bg-[#293545] border-[#8cd4ff] text-[#dff4ff]'
                    : dodgeCdRatio > 0
                      ? 'bg-[#161312] border-[#473b30] text-[#8c7f70]'
                      : 'bg-[#1f1916] border-[#8c7046] hover:border-[#ebd08a] text-[#f2e2c2]'
                }`}
              >
                {dodgeCdRatio > 0 && (
                  <div
                    className="absolute inset-0 bg-black/70 origin-bottom pointer-events-none"
                    style={{ transform: `scaleY(${dodgeCdRatio})` }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-0.5 text-[10px] font-semibold leading-none">
                  <Wind className="w-3 h-3" />
                  <span>闪避</span>
                </span>
                <span className="relative z-10 mt-0.5 font-mono text-[8px] tabular-nums text-[#ccb793]">
                  {hud.dodgeCooldown > 0 ? `${hud.dodgeCooldown}s` : '[Shift]'}
                </span>
              </button>
            </div>

            {/* Center: 10 Directly Castable Skills (Row 1: 1-5, Row 2: Q/E/R/F/V) */}
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="grid grid-cols-5 gap-1">
                {row1Skills.map(renderSkillButton)}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {row2Skills.map(renderSkillButton)}
              </div>
            </div>

            {/* Right Flank: Mana Flask [X] + Basic Attack [Space] */}
            <div className="flex flex-col gap-1 w-[62px] shrink-0">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onUsePotion('mana');
                }}
                aria-label={`法力药水 剩余 ${hud.manaPotions}`}
                className="h-[38px] flex items-center justify-between px-1.5 bg-[#101c30] border border-[#2f5d9e] hover:border-[#5da0ff] text-[#d4e8ff] cursor-pointer"
              >
                <span className="text-[10px] font-semibold">蓝药</span>
                <span className="flex flex-col items-end leading-none">
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    {hud.manaPotions}
                  </span>
                  <span className="font-mono text-[8px] text-[#99c2f5]">[X]</span>
                </span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onBasicAttack();
                }}
                aria-label="普通攻击 (Space)"
                className="h-[38px] flex flex-col items-center justify-center bg-[#1f1614] border border-[#6e5332] hover:border-[#e0b25c] text-[#f0dec0] cursor-pointer"
              >
                <span className="text-[10px] font-semibold leading-none">普攻</span>
                <span className="mt-0.5 font-mono text-[8px] text-[#b8a386]">[Space]</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT SAPPHIRE MANA ORB */}
        <div
          className="relative w-[74px] h-[74px] sm:w-[88px] sm:h-[88px] rounded-full border-2 border-[#8c6b3b] bg-[#0b1324] overflow-hidden shrink-0 shadow-[0_6px_22px_rgba(0,0,0,0.88)]"
          aria-label={`法力值 ${hud.mana} / ${hud.maxMana}`}
        >
          <div
            className="absolute inset-x-0 bottom-0 bg-[#1a52ad] transition-transform duration-150 origin-bottom"
            style={{
              height: '100%',
              transform: `scaleY(${manaPct / 100})`,
              boxShadow: 'inset 0 8px 16px rgba(105,175,255,0.45)',
            }}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] tracking-wider text-[#c4dcf5]">法力</span>
            <span className="font-mono text-xs sm:text-sm font-bold tabular-nums text-white drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
              {hud.mana}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
