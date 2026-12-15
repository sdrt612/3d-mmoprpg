'use client';

import React, { useEffect } from 'react';
import { CLASS_LIST } from '@/lib/game/data';
import type { ClassId } from '@/lib/game/types';
import { Shield, Flame, Skull, Swords, Play } from 'lucide-react';

interface TitleScreenProps {
  selectedClass: ClassId;
  hasSavedProgress: boolean;
  savedLevel: number;
  onSelectClass: (cls: ClassId) => void;
  onStart: () => void;
  onResetSave: () => void;
}

const CLASS_ICONS: Record<ClassId, React.ReactNode> = {
  barbarian: <Swords className="w-4 h-4" />,
  sorceress: <Flame className="w-4 h-4" />,
  necromancer: <Skull className="w-4 h-4" />,
  paladin: <Shield className="w-4 h-4" />,
};

export function TitleScreen({
  selectedClass,
  hasSavedProgress,
  savedLevel,
  onSelectClass,
  onStart,
  onResetSave,
}: TitleScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  const activeCls = CLASS_LIST.find((c) => c.id === selectedClass) ?? CLASS_LIST[0];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Subtle left dark vignette scrim for crisp gothic legibility while showcasing the live 3D bonfire on the right */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,6,6,0.88) 0%, rgba(10,7,7,0.68) 32%, rgba(10,7,7,0.06) 60%, rgba(8,6,6,0.18) 100%)',
        }}
      />

      {/* Left-Third Hero Lockup & Class Selection */}
      <div className="relative z-10 flex-1 flex items-center px-6 sm:px-12 lg:px-16">
        <div className="w-full max-w-[460px] pointer-events-auto flex flex-col gap-6">
          {/* Bespoke Inline SVG Gothic Title Emblem */}
          <div>
            <svg
              viewBox="0 0 420 116"
              className="w-full max-w-[410px] h-auto"
              role="img"
              aria-label="暗黑纪元：裂隙编年史"
            >
              <defs>
                <linearGradient id="goldRim" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f5dfa2" />
                  <stop offset="52%" stopColor="#c9933b" />
                  <stop offset="100%" stopColor="#7a4c1d" />
                </linearGradient>
                <linearGradient id="crimsonCore" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#8c1c1c" />
                  <stop offset="50%" stopColor="#d93829" />
                  <stop offset="100%" stopColor="#8c1c1c" />
                </linearGradient>
              </defs>
              {/* Gothic Crossed Sword / Crest Accent */}
              <path
                d="M12 58 L48 52 L60 58 L48 64 Z M408 58 L372 52 L360 58 L372 64 Z"
                fill="url(#crimsonCore)"
              />
              <line
                x1="28"
                y1="96"
                x2="392"
                y2="96"
                stroke="url(#goldRim)"
                strokeWidth="1.5"
                strokeOpacity="0.65"
              />
              <polygon points="210,88 218,96 210,104 202,96" fill="#d93829" stroke="#f5dfa2" strokeWidth="1" />
              <text
                x="210"
                y="24"
                textAnchor="middle"
                fill="#c9a567"
                fontSize="12"
                letterSpacing="5"
                fontFamily="var(--font-cinzel), serif"
              >
                SANCTUM OF ASH
              </text>
              <text
                x="210"
                y="68"
                textAnchor="middle"
                fill="url(#goldRim)"
                stroke="#180d0a"
                strokeWidth="3.5"
                paintOrder="stroke fill"
                fontSize="40"
                fontWeight="700"
                letterSpacing="4"
                fontFamily="var(--font-noto-serif-sc), serif"
              >
                暗黑纪元
              </text>
              <text
                x="210"
                y="86"
                textAnchor="middle"
                fill="#d6c5ab"
                fontSize="13"
                letterSpacing="6"
                fontFamily="var(--font-noto-serif-sc), serif"
              >
                裂隙编年史
              </text>
            </svg>
          </div>

          {/* 4 Playable Classes Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-[#b5a48b]">
              <span>选择英雄职业</span>
              <span className="tabular-nums text-[#d9b66b]">
                {activeCls.name} · {activeCls.title}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="选择职业">
              {CLASS_LIST.map((cls) => {
                const isSelected = cls.id === selectedClass;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectClass(cls.id)}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 text-left border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#261714] border-[#c99542] text-[#f5e7cb]'
                        : 'bg-[#120e0d]/90 border-[#382b24] text-[#b8a993] hover:border-[#785c3b] hover:text-[#e8dcc4]'
                    }`}
                  >
                    <span
                      className="w-7 h-7 flex items-center justify-center shrink-0 border"
                      style={{
                        borderColor: isSelected ? cls.accentHex : '#42352c',
                        color: cls.accentHex,
                        backgroundColor: 'rgba(12,9,8,0.85)',
                      }}
                    >
                      {CLASS_ICONS[cls.id]}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-tight truncate">
                        {cls.name}
                      </span>
                      <span className="block text-[11px] text-[#9c8c78] truncate">
                        10大技能 · {cls.basicAttackType === 'melee' ? '近战突袭' : '远程秘术'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="text-xs leading-relaxed text-[#c9baa3] min-h-[36px]">
              {activeCls.tagline}
            </p>
          </div>

          {/* Primary Start CTA + Optional New Hero Reset */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="flex-1 min-w-[200px] flex items-center justify-center gap-2.5 px-6 py-3.5 text-base font-bold tracking-wider text-[#fdf3dc] bg-[#8f1d1d] hover:bg-[#a82424] active:scale-[0.99] border border-[#d6a049] shadow-[0_6px_24px_rgba(0,0,0,0.75)] transition-all cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{hasSavedProgress ? `继续征程（Lv.${savedLevel}）` : '踏入庇护之地'}</span>
            </button>

            {hasSavedProgress && (
              <button
                type="button"
                onClick={onResetSave}
                className="px-4 py-3.5 text-xs font-medium text-[#c4b39c] hover:text-[#f5e7cb] bg-[#171210] border border-[#47382d] hover:border-[#8c6c42] transition-colors cursor-pointer whitespace-nowrap"
              >
                新建存档
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Single flat control-hint line in bottom safe margin */}
      <div className="relative z-10 px-6 pb-4 flex items-center justify-center">
        <p className="text-xs text-[#a89984] tracking-wide text-center">
          WASD/左键 移动攻击 · Space 普攻 · Shift 翻滚闪避 · 1-5 &amp; Q/E/R/F/V 十大技能 · Z/X 药水 · C 拾取 · I 套装 · K 技能 · M 剧情 · G 秘境 · N 黑暗深渊八狱 · B 魔神 · T 交易
        </p>
      </div>
    </div>
  );
}
