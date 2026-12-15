import {
  CLASSES,
  SET_ITEMS,
  SETS,
  SKILLS,
  SUPPORT_GEMS,
  UNIQUE_ITEMS,
} from './data';
import type {
  AilmentType,
  CampTradeOffer,
  ClassId,
  ComputedHeroStats,
  DungeonTileGrid,
  EnemyArchetypeId,
  EquipmentItem,
  EquipSlot,
  ItemRarity,
  ItemStats,
  MarketListing,
  SetBonusTier,
  SkillDefinition,
  SupportGemId,
} from './types';

export function toggleSupportGem(
  skillGems: Record<string, SupportGemId[]>,
  skillId: string,
  gemId: SupportGemId,
  maxSockets = 2
): Record<string, SupportGemId[]> {
  const current = skillGems[skillId] ?? [];
  if (current.includes(gemId)) {
    return {
      ...skillGems,
      [skillId]: current.filter((g) => g !== gemId),
    };
  }
  const next =
    current.length >= maxSockets
      ? [...current.slice(1), gemId]
      : [...current, gemId];
  return {
    ...skillGems,
    [skillId]: next,
  };
}

export interface EffectiveSkillParams {
  manaCost: number;
  cooldown: number;
  damageMult: number;
  radius: number;
  extraProjectiles: number;
  staggerPower: number;
  ailments: AilmentType[];
}

export function computeEffectiveSkillParams(
  skill: SkillDefinition,
  rank: number,
  gems: SupportGemId[] = []
): EffectiveSkillParams {
  const r = Math.max(1, rank);
  let damageMult = skill.damageMult + (r - 1) * skill.damagePerRank;
  let radius = skill.radius;
  let manaCost = skill.manaCost;
  let cooldown = skill.cooldown;
  let extraProjectiles = 0;
  let staggerPower = (skill.staggerPower ?? 14) + (r - 1) * 3;
  const ailments: AilmentType[] = skill.ailment ? [skill.ailment] : [];

  for (const gemId of gems) {
    const gem = SUPPORT_GEMS[gemId];
    if (!gem) continue;
    damageMult *= gem.damageMult;
    radius *= gem.radiusMult;
    manaCost *= gem.manaCostMult;
    cooldown *= gem.cooldownMult;
    extraProjectiles += gem.extraProjectiles;
    staggerPower += gem.staggerBonus;
    if (gem.ailment && !ailments.includes(gem.ailment)) {
      ailments.push(gem.ailment);
    }
  }

  return {
    manaCost: Math.max(0, Math.round(manaCost)),
    cooldown: Number(Math.max(0.4, cooldown).toFixed(2)),
    damageMult: Number(damageMult.toFixed(3)),
    radius: Number(radius.toFixed(2)),
    extraProjectiles,
    staggerPower: Math.round(staggerPower),
    ailments,
  };
}

export function computeAilmentDamageBonus(
  activeAilments: AilmentType[],
  isStunned = false
): number {
  let mult = 1.0;
  if (activeAilments.includes('shock')) mult *= 1.3;
  if (isStunned) mult *= 1.35;
  return Number(mult.toFixed(3));
}

export function xpRequiredForLevel(level: number): number {
  return Math.round(120 * Math.pow(level, 1.48));
}

export function applyExperience(
  level: number,
  xp: number,
  skillPoints: number,
  gainedXp: number
): { level: number; xp: number; skillPoints: number; leveledUp: boolean } {
  let curLevel = level;
  let curXp = xp + Math.max(0, Math.round(gainedXp));
  let curPoints = skillPoints;
  let leveledUp = false;

  while (curXp >= xpRequiredForLevel(curLevel) && curLevel < 60) {
    curXp -= xpRequiredForLevel(curLevel);
    curLevel += 1;
    curPoints += 2;
    leveledUp = true;
  }

  return { level: curLevel, xp: curXp, skillPoints: curPoints, leveledUp };
}

export function canAllocateSkill(
  classId: ClassId,
  skillId: string,
  skillRanks: Record<string, number>,
  availablePoints: number
): { ok: boolean; reason?: string } {
  if (availablePoints <= 0) {
    return { ok: false, reason: '技能点不足' };
  }
  const skill = SKILLS.find((s) => s.id === skillId && s.classId === classId);
  if (!skill) {
    return { ok: false, reason: '技能不存在或职业不符' };
  }
  const current = skillRanks[skillId] ?? 0;
  if (current >= skill.maxRank) {
    return { ok: false, reason: '已达最高等级' };
  }
  if (skill.prereqId) {
    const prereqRank = skillRanks[skill.prereqId] ?? 0;
    if (prereqRank < 1) {
      return { ok: false, reason: '需先习得前置技能' };
    }
  }
  return { ok: true };
}

export function allocateSkill(
  classId: ClassId,
  skillId: string,
  skillRanks: Record<string, number>,
  availablePoints: number
): { skillRanks: Record<string, number>; availablePoints: number; upgraded: boolean } {
  const check = canAllocateSkill(classId, skillId, skillRanks, availablePoints);
  if (!check.ok) {
    return { skillRanks, availablePoints, upgraded: false };
  }
  return {
    skillRanks: {
      ...skillRanks,
      [skillId]: (skillRanks[skillId] ?? 0) + 1,
    },
    availablePoints: availablePoints - 1,
    upgraded: true,
  };
}

function addStats(target: Required<ItemStats>, src: ItemStats) {
  target.damage += src.damage ?? 0;
  target.armor += src.armor ?? 0;
  target.hp += src.hp ?? 0;
  target.mana += src.mana ?? 0;
  target.critChance += src.critChance ?? 0;
  target.moveSpeed += src.moveSpeed ?? 0;
  target.lifeSteal += src.lifeSteal ?? 0;
  target.resistAll += src.resistAll ?? 0;
  target.skillPower += src.skillPower ?? 0;
}

export function computeHeroStats(
  classId: ClassId,
  level: number,
  equipped: Partial<Record<EquipSlot, EquipmentItem>>,
  skillRanks: Record<string, number>
): ComputedHeroStats {
  const cls = CLASSES[classId];
  const bonus: Required<ItemStats> = {
    damage: 0,
    armor: 0,
    hp: 0,
    mana: 0,
    critChance: 0,
    moveSpeed: 0,
    lifeSteal: 0,
    resistAll: 0,
    skillPower: 0,
  };

  const setCounts: Record<string, number> = {};
  for (const item of Object.values(equipped)) {
    if (!item) continue;
    addStats(bonus, item.stats);
    if (item.setId) {
      setCounts[item.setId] = (setCounts[item.setId] ?? 0) + 1;
    }
  }

  // Apply Set Bonuses
  const activeSets: ComputedHeroStats['activeSets'] = [];
  for (const [setId, count] of Object.entries(setCounts)) {
    const def = SETS[setId];
    if (!def) continue;
    const unlocked: SetBonusTier[] = [];
    for (const tier of def.bonuses) {
      if (count >= tier.pieces) {
        addStats(bonus, tier.stats);
        unlocked.push(tier);
      }
    }
    activeSets.push({
      setId,
      name: def.name,
      equippedCount: count,
      totalCount: def.pieceIds.length,
      activeBonuses: unlocked,
    });
  }

  // Apply Passive Skills
  const barbMastery = skillRanks['barb_mastery'] ?? 0;
  if (barbMastery > 0) {
    bonus.damage += barbMastery * 6;
    bonus.critChance += barbMastery * 3;
  }
  const barbIronSkin = skillRanks['barb_iron_skin'] ?? 0;
  if (barbIronSkin > 0) {
    bonus.armor += barbIronSkin * 14;
    bonus.hp += barbIronSkin * 35;
    bonus.resistAll += barbIronSkin * 3;
  }
  const sorcMastery = skillRanks['sorc_cold_mastery'] ?? 0;
  if (sorcMastery > 0) {
    bonus.skillPower += sorcMastery * 12;
    bonus.mana += sorcMastery * 30;
  }
  const sorcShield = skillRanks['sorc_energy_shield'] ?? 0;
  if (sorcShield > 0) {
    bonus.armor += sorcShield * 10;
    bonus.resistAll += sorcShield * 4;
    bonus.critChance += sorcShield * 3;
  }
  const necroMastery = skillRanks['necro_mastery'] ?? 0;
  if (necroMastery > 0) {
    bonus.hp += necroMastery * 25;
    bonus.mana += necroMastery * 25;
    bonus.skillPower += necroMastery * 10;
  }
  const necroLifeTap = skillRanks['necro_life_tap'] ?? 0;
  if (necroLifeTap > 0) {
    bonus.lifeSteal += necroLifeTap * 3;
    bonus.critChance += necroLifeTap * 4;
  }
  const palaFanat = skillRanks['pala_fanaticism'] ?? 0;
  if (palaFanat > 0) {
    bonus.damage += palaFanat * 5;
    bonus.critChance += palaFanat * 4;
    bonus.moveSpeed += palaFanat * 4;
  }
  const palaShield = skillRanks['pala_holy_shield'] ?? 0;
  if (palaShield > 0) {
    bonus.armor += palaShield * 16;
    bonus.resistAll += palaShield * 4;
  }

  const lvlDelta = Math.max(0, level - 1);
  const rawBaseDmg = cls.baseDamage + lvlDelta * cls.damagePerLevel + bonus.damage;

  return {
    maxHp: Math.round(cls.baseHp + lvlDelta * cls.hpPerLevel + bonus.hp),
    maxMana: Math.round(cls.baseMana + lvlDelta * cls.manaPerLevel + bonus.mana),
    minDamage: Math.round(rawBaseDmg * 0.88),
    maxDamage: Math.round(rawBaseDmg * 1.15),
    armor: Math.round(cls.baseArmor + lvlDelta * 3 + bonus.armor),
    critChance: Math.min(75, Math.round(cls.baseCrit + bonus.critChance)),
    moveSpeed: Number((cls.baseMoveSpeed * (1 + Math.min(0.65, bonus.moveSpeed / 100))).toFixed(2)),
    lifeSteal: Math.min(35, Math.round(bonus.lifeSteal)),
    resistAll: Math.min(70, Math.round(bonus.resistAll)),
    skillPower: Math.round(bonus.skillPower),
    activeSets,
  };
}

export function calculateDamage(params: {
  minDamage: number;
  maxDamage: number;
  critChance: number;
  skillMultiplier: number;
  skillPowerPct: number;
  targetArmor: number;
  targetResistPct?: number;
  rng?: () => number;
}): { damage: number; isCrit: boolean } {
  const rand = params.rng ?? Math.random;
  const baseRoll =
    params.minDamage + rand() * Math.max(0, params.maxDamage - params.minDamage);
  const skillBoost = 1 + Math.max(0, params.skillPowerPct) / 100;
  const isCrit = rand() * 100 < params.critChance;
  const critMult = isCrit ? 1.75 : 1.0;

  const armorMitigation = 100 / (100 + Math.max(0, params.targetArmor) * 0.9);
  const resistMitigation = 1 - Math.min(0.7, Math.max(0, (params.targetResistPct ?? 0) / 100));

  const finalDmg = Math.max(
    1,
    Math.round(baseRoll * params.skillMultiplier * skillBoost * critMult * armorMitigation * resistMitigation)
  );
  return { damage: finalDmg, isCrit };
}

const PREFIXES: Record<ItemRarity, string[]> = {
  normal: ['破旧的', '精铁的', '坚固的'],
  magic: ['锐利的', '奥术的', '猩红的', '寒霜的', '迅捷的'],
  rare: ['恐惧领主之', '血月裁决之', '深渊风暴之', '赫拉迪姆之', '秘银苍穹之'],
  unique: ['传奇'],
  set: ['套装'],
};

const SLOT_NOUNS: Record<EquipSlot, string[]> = {
  weapon: ['巨剑', '战斧', '秘法杖', '圣殿权杖', '白骨短杖'],
  offhand: ['塔盾', '圣骨书', '元素法球', '秘银圆盾'],
  helm: ['角盔', '战争面罩', '星辰冠冕', '重钢头盔'],
  armor: ['胸甲', '漆黑法袍', '圣殿链甲', '龙鳞战甲'],
  ring: ['秘法指环', '血玉戒指', '先祖之戒'],
  amulet: ['灵魂护符', '圣光徽记', '暗影吊坠'],
};

let lootSeq = 1;

export function generateLootDrop(params: {
  level: number;
  source: 'normal' | 'elite' | 'boss' | 'shrine';
  classId: ClassId;
  dungeonTier?: number;
  rng?: () => number;
}): EquipmentItem {
  const rand = params.rng ?? Math.random;
  const tierBoost = (params.dungeonTier ?? 0) * 0.035;
  const roll = rand();

  let rarity: ItemRarity = 'normal';
  if (params.source === 'boss') {
    if (roll < 0.42 + tierBoost) rarity = 'set';
    else if (roll < 0.8 + tierBoost) rarity = 'unique';
    else rarity = 'rare';
  } else if (params.source === 'elite' || params.source === 'shrine') {
    if (roll < 0.16 + tierBoost) rarity = 'set';
    else if (roll < 0.34 + tierBoost) rarity = 'unique';
    else if (roll < 0.72) rarity = 'rare';
    else rarity = 'magic';
  } else {
    if (roll < 0.06 + tierBoost * 0.6) rarity = 'set';
    else if (roll < 0.13 + tierBoost * 0.6) rarity = 'unique';
    else if (roll < 0.36) rarity = 'rare';
    else if (roll < 0.74) rarity = 'magic';
    else rarity = 'normal';
  }

  const uid = `drop_${Date.now().toString(36)}_${lootSeq++}_${Math.floor(rand() * 9999)}`;

  if (rarity === 'set') {
    const classSetPool = SET_ITEMS.filter((i) => i.classReq === params.classId);
    const pool = rand() < 0.72 && classSetPool.length > 0 ? classSetPool : SET_ITEMS;
    const base = pool[Math.floor(rand() * pool.length)];
    const scale = 1 + Math.max(0, params.level - 1) * 0.08 + (params.dungeonTier ?? 0) * 0.07;
    return {
      ...base,
      id: uid,
      levelReq: Math.max(1, params.level - 1),
      stats: scaleStats(base.stats, scale),
      valueGold: Math.round(base.valueGold * scale),
    };
  }

  if (rarity === 'unique') {
    const base = UNIQUE_ITEMS[Math.floor(rand() * UNIQUE_ITEMS.length)];
    const scale = 1 + Math.max(0, params.level - 1) * 0.09 + (params.dungeonTier ?? 0) * 0.08;
    return {
      ...base,
      id: uid,
      levelReq: Math.max(1, params.level - 1),
      stats: scaleStats(base.stats, scale),
      valueGold: Math.round(base.valueGold * scale),
    };
  }

  const slots: EquipSlot[] = ['weapon', 'offhand', 'helm', 'armor', 'ring', 'amulet'];
  const slot = slots[Math.floor(rand() * slots.length)];
  const prefixArr = PREFIXES[rarity];
  const nounArr = SLOT_NOUNS[slot];
  const name = `${prefixArr[Math.floor(rand() * prefixArr.length)]}${
    nounArr[Math.floor(rand() * nounArr.length)]
  }`;

  const rarityMult = rarity === 'rare' ? 1.55 : rarity === 'magic' ? 1.2 : 0.9;
  const lvlMult = (1 + params.level * 0.22 + (params.dungeonTier ?? 0) * 0.14) * rarityMult;
  const stats: ItemStats = {};

  if (slot === 'weapon') {
    stats.damage = Math.round((12 + rand() * 8) * lvlMult);
    if (rarity !== 'normal') stats.critChance = Math.round(3 + rand() * 6);
    if (rarity === 'rare') stats.skillPower = Math.round(8 + rand() * 10);
  } else if (slot === 'armor' || slot === 'helm' || slot === 'offhand') {
    stats.armor = Math.round((12 + rand() * 9) * lvlMult);
    stats.hp = Math.round((24 + rand() * 20) * lvlMult);
    if (rarity === 'rare') stats.resistAll = Math.round(5 + rand() * 8);
  } else {
    stats.mana = Math.round((22 + rand() * 18) * lvlMult);
    stats.damage = Math.round((5 + rand() * 6) * lvlMult);
    if (rarity !== 'normal') stats.lifeSteal = Math.round(2 + rand() * 4);
    if (rarity === 'rare') stats.moveSpeed = Math.round(4 + rand() * 6);
  }

  return {
    id: uid,
    name,
    slot,
    rarity,
    levelReq: Math.max(1, params.level - 1),
    stats,
    valueGold: Math.round((75 + params.level * 45) * rarityMult * (1 + (params.dungeonTier ?? 0) * 0.12)),
    description:
      rarity === 'rare'
        ? '在暗黑裂隙中锻造的稀有珍品，镌刻着多重强力词缀。'
        : rarity === 'magic'
          ? '注入微弱奥术能量的实用装备。'
          : '庇护之地常见的精炼装备，可装备或出售换取金币。',
  };
}

function scaleStats(stats: ItemStats, factor: number): ItemStats {
  const out: ItemStats = {};
  if (stats.damage) out.damage = Math.round(stats.damage * factor);
  if (stats.armor) out.armor = Math.round(stats.armor * factor);
  if (stats.hp) out.hp = Math.round(stats.hp * factor);
  if (stats.mana) out.mana = Math.round(stats.mana * factor);
  if (stats.critChance) out.critChance = Math.min(24, Math.round(stats.critChance * (0.9 + factor * 0.12)));
  if (stats.moveSpeed) out.moveSpeed = Math.min(20, Math.round(stats.moveSpeed));
  if (stats.lifeSteal) out.lifeSteal = Math.min(14, Math.round(stats.lifeSteal));
  if (stats.resistAll) out.resistAll = Math.min(28, Math.round(stats.resistAll * (0.9 + factor * 0.12)));
  if (stats.skillPower) out.skillPower = Math.round(stats.skillPower * (0.9 + factor * 0.15));
  return out;
}

// Deterministic seeded PRNG (Mulberry32) for procedural dungeons
export function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a multi-room stone dungeon with guaranteed >= 2-tile-wide corridors
 * connecting spawn room -> side shrine/treasure chambers -> rift guardian boss chamber.
 */
export function generateDungeonLayout(tier: number, seed = tier * 7919 + 1337): DungeonTileGrid {
  const rng = createSeededRng(seed);
  const width = 23;
  const height = 23;
  const tileSize = 4;
  const cells: number[][] = Array.from({ length: height }, () => Array(width).fill(0));

  const carveRect = (x0: number, y0: number, w: number, h: number) => {
    for (let y = Math.max(1, y0); y < Math.min(height - 1, y0 + h); y++) {
      for (let x = Math.max(1, x0); x < Math.min(width - 1, x0 + w); x++) {
        cells[y][x] = 1;
      }
    }
  };

  // Carve wide >= 2 tile corridor (3 tiles wide for smooth ARPG kiting)
  const carveWideCorridor = (x1: number, y1: number, x2: number, y2: number) => {
    let cx = x1;
    let cy = y1;
    while (cx !== x2) {
      carveRect(cx - 1, cy - 1, 3, 3);
      cx += cx < x2 ? 1 : -1;
    }
    while (cy !== y2) {
      carveRect(cx - 1, cy - 1, 3, 3);
      cy += cy < y2 ? 1 : -1;
    }
    carveRect(x2 - 1, y2 - 1, 3, 3);
  };

  // 5 guaranteed rooms: Spawn (south), Center Hall, West Wing, East Wing, Boss Sanctum (north)
  const rooms = [
    { cx: 11, cy: 19, w: 5, h: 4 }, // 0: Spawn room
    { cx: 11, cy: 11, w: 7, h: 5 }, // 1: Central arena
    { cx: 4, cy: 11, w: 5, h: 5 },  // 2: West crypt
    { cx: 18, cy: 11, w: 5, h: 5 }, // 3: East crypt
    { cx: 11, cy: 4, w: 7, h: 5 },  // 4: Boss Sanctum
  ];

  for (const r of rooms) {
    carveRect(r.cx - Math.floor(r.w / 2), r.cy - Math.floor(r.h / 2), r.w, r.h);
  }

  // Connect rooms with guaranteed 3-tile-wide corridors
  carveWideCorridor(rooms[0].cx, rooms[0].cy, rooms[1].cx, rooms[1].cy);
  carveWideCorridor(rooms[1].cx, rooms[1].cy, rooms[2].cx, rooms[2].cy);
  carveWideCorridor(rooms[1].cx, rooms[1].cy, rooms[3].cx, rooms[3].cy);
  carveWideCorridor(rooms[1].cx, rooms[1].cy, rooms[4].cx, rooms[4].cy);

  cells[rooms[0].cy][rooms[0].cx] = 2;
  cells[rooms[4].cy][rooms[4].cx] = 3;
  cells[rooms[2].cy][rooms[2].cx] = 4;
  cells[rooms[3].cy][rooms[3].cx] = 4;

  const toWorld = (gx: number, gy: number) => ({
    x: (gx - Math.floor(width / 2)) * tileSize,
    z: (gy - Math.floor(height / 2)) * tileSize,
  });

  const spawnPos = toWorld(rooms[0].cx, rooms[0].cy);
  const bossPos = toWorld(rooms[4].cx, rooms[4].cy);
  const shrines = [toWorld(rooms[2].cx, rooms[2].cy), toWorld(rooms[3].cx, rooms[3].cy)];

  const archetypes: EnemyArchetypeId[] = [
    'swarmer',
    'kiter',
    'charger',
    'summoner',
    'juggernaut',
  ];
  const enemySpawns: DungeonTileGrid['enemySpawns'] = [];
  const spawnRooms = [rooms[1], rooms[2], rooms[3]];

  for (const room of spawnRooms) {
    const count = 4 + Math.min(4, Math.floor(tier / 2));
    for (let i = 0; i < count; i++) {
      const ox = (rng() - 0.5) * (room.w - 1.5) * tileSize;
      const oz = (rng() - 0.5) * (room.h - 1.5) * tileSize;
      const base = toWorld(room.cx, room.cy);
      enemySpawns.push({
        x: Number((base.x + ox).toFixed(2)),
        z: Number((base.z + oz).toFixed(2)),
        archetype: archetypes[Math.floor(rng() * archetypes.length)],
        isElite: i === 0,
      });
    }
  }

  return {
    tier,
    width,
    height,
    tileSize,
    cells,
    spawnPos,
    bossPos,
    shrines,
    enemySpawns,
  };
}

/**
 * Verifies with BFS that Spawn can reach Boss and all Shrines on walkable tiles.
 */
export function verifyDungeonConnectivity(grid: DungeonTileGrid): boolean {
  let startX = -1;
  let startY = -1;
  let targets = 0;

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (grid.cells[y][x] === 2) {
        startX = x;
        startY = y;
      }
      if (grid.cells[y][x] === 3 || grid.cells[y][x] === 4) {
        targets++;
      }
    }
  }
  if (startX < 0 || targets === 0) return false;

  const visited = new Set<string>();
  const queue: [number, number][] = [[startX, startY]];
  visited.add(`${startX},${startY}`);
  let reached = 0;

  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    const v = grid.cells[cy][cx];
    if (v === 3 || v === 4) reached++;

    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (
        nx >= 0 &&
        nx < grid.width &&
        ny >= 0 &&
        ny < grid.height &&
        grid.cells[ny][nx] > 0 &&
        !visited.has(`${nx},${ny}`)
      ) {
        visited.add(`${nx},${ny}`);
        queue.push([nx, ny]);
      }
    }
  }

  return reached === targets;
}

// === MMORPG TRADING & AUCTION HOUSE PURE LOGIC ===

export function executeMarketPurchase(params: {
  gold: number;
  inventory: EquipmentItem[];
  listings: MarketListing[];
  listingId: string;
}): {
  ok: boolean;
  error?: string;
  gold: number;
  inventory: EquipmentItem[];
  listings: MarketListing[];
  purchasedItem?: EquipmentItem;
} {
  const listing = params.listings.find((l) => l.id === params.listingId);
  if (!listing) {
    return {
      ok: false,
      error: '该商品已下架或被其他冒险者买走',
      gold: params.gold,
      inventory: params.inventory,
      listings: params.listings,
    };
  }
  if (listing.isPlayerListing) {
    return {
      ok: false,
      error: '无法购买自己寄售的装备，请使用取消寄售取回',
      gold: params.gold,
      inventory: params.inventory,
      listings: params.listings,
    };
  }
  if (params.gold < listing.priceGold) {
    return {
      ok: false,
      error: `金币不足（需要 ${listing.priceGold} 金币）`,
      gold: params.gold,
      inventory: params.inventory,
      listings: params.listings,
    };
  }
  if (params.inventory.length >= 24) {
    return {
      ok: false,
      error: '背包已满（24/24），请先出售或寄售部分装备',
      gold: params.gold,
      inventory: params.inventory,
      listings: params.listings,
    };
  }

  const boughtItem: EquipmentItem = {
    ...listing.item,
    id: `${listing.item.id}_buy_${Date.now().toString(36)}`,
  };

  return {
    ok: true,
    gold: params.gold - listing.priceGold,
    inventory: [...params.inventory, boughtItem],
    listings: params.listings.filter((l) => l.id !== listing.id),
    purchasedItem: boughtItem,
  };
}

export function createPlayerMarketListing(params: {
  inventory: EquipmentItem[];
  listings: MarketListing[];
  itemId: string;
  priceGold: number;
  sellerName: string;
}): {
  ok: boolean;
  error?: string;
  inventory: EquipmentItem[];
  listings: MarketListing[];
} {
  const cleanPrice = Math.round(params.priceGold);
  if (!Number.isFinite(cleanPrice) || cleanPrice < 10) {
    return {
      ok: false,
      error: '寄售价格至少为 10 金币',
      inventory: params.inventory,
      listings: params.listings,
    };
  }
  const item = params.inventory.find((i) => i.id === params.itemId);
  if (!item) {
    return {
      ok: false,
      error: '背包中未找到该装备',
      inventory: params.inventory,
      listings: params.listings,
    };
  }

  const newListing: MarketListing = {
    id: `pl_mkt_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
    sellerName: params.sellerName,
    sellerGuild: '你的远征团',
    item,
    priceGold: cleanPrice,
    isPlayerListing: true,
    listedMinutesAgo: 0,
  };

  return {
    ok: true,
    inventory: params.inventory.filter((i) => i.id !== item.id),
    listings: [newListing, ...params.listings],
  };
}

export function executeCampDirectTrade(params: {
  gold: number;
  inventory: EquipmentItem[];
  offers: CampTradeOffer[];
  offerId: string;
}): {
  ok: boolean;
  error?: string;
  gold: number;
  inventory: EquipmentItem[];
  offers: CampTradeOffer[];
} {
  const offer = params.offers.find((o) => o.id === params.offerId);
  if (!offer || offer.completed) {
    return {
      ok: false,
      error: '该笔面对面交易已完成或失效',
      gold: params.gold,
      inventory: params.inventory,
      offers: params.offers,
    };
  }
  if (params.gold < offer.askGold) {
    return {
      ok: false,
      error: `金币不足（需要 ${offer.askGold} 金币）`,
      gold: params.gold,
      inventory: params.inventory,
      offers: params.offers,
    };
  }
  if (params.inventory.length >= 24) {
    return {
      ok: false,
      error: '背包已满，无法接收交易装备',
      gold: params.gold,
      inventory: params.inventory,
      offers: params.offers,
    };
  }

  const received: EquipmentItem = {
    ...offer.offerItem,
    id: `${offer.offerItem.id}_trd_${Date.now().toString(36)}`,
  };

  return {
    ok: true,
    gold: params.gold - offer.askGold,
    inventory: [...params.inventory, received],
    offers: params.offers.map((o) =>
      o.id === offer.id ? { ...o, completed: true } : o
    ),
  };
}
