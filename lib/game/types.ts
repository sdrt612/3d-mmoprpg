export type ClassId = 'barbarian' | 'sorceress' | 'necromancer' | 'paladin';

export type ItemRarity = 'normal' | 'magic' | 'rare' | 'unique' | 'set';

export type EquipSlot = 'weapon' | 'offhand' | 'helm' | 'armor' | 'ring' | 'amulet';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type ActivePanel =
  | null
  | 'inventory'
  | 'skills'
  | 'acts'
  | 'dungeon'
  | 'bosses'
  | 'abyss'
  | 'coop'
  | 'trade';

export type AilmentType = 'ignite' | 'chill' | 'shock' | 'poison' | 'bleed';

export type SupportGemId =
  | 'multishot'
  | 'aoe'
  | 'ignite'
  | 'frostbite'
  | 'shock'
  | 'brutality';

export interface SupportGemDefinition {
  id: SupportGemId;
  name: string;
  shortTag: string;
  color: string;
  damageMult: number;
  radiusMult: number;
  manaCostMult: number;
  cooldownMult: number;
  extraProjectiles: number;
  staggerBonus: number;
  ailment?: AilmentType;
  description: string;
}

export interface ItemStats {
  damage?: number;
  armor?: number;
  hp?: number;
  mana?: number;
  critChance?: number; // percentage, e.g. 5 = 5%
  moveSpeed?: number; // percentage bonus
  lifeSteal?: number; // percentage
  resistAll?: number; // percentage damage reduction
  skillPower?: number; // percentage skill damage bonus
}

export interface EquipmentItem {
  id: string;
  name: string;
  slot: EquipSlot;
  rarity: ItemRarity;
  levelReq: number;
  classReq?: ClassId;
  setId?: string;
  stats: ItemStats;
  valueGold: number;
  description: string;
}

export interface SetBonusTier {
  pieces: number;
  label: string;
  stats: ItemStats;
}

export interface SetDefinition {
  id: string;
  name: string;
  classId: ClassId;
  lore: string;
  pieceIds: string[];
  bonuses: SetBonusTier[];
}

export type SkillKind =
  // Barbarian (10 actives)
  | 'cleave'
  | 'whirlwind'
  | 'leap'
  | 'earthshatter'
  | 'molten_strike'
  | 'ancestral_totem'
  | 'furious_charge'
  | 'execute_slam'
  | 'warcry'
  | 'sunder_quake'
  // Sorceress (10 actives)
  | 'fireball'
  | 'frozen_orb'
  | 'lightning'
  | 'flame_wall'
  | 'frost_nova'
  | 'ball_lightning'
  | 'arcane_blink'
  | 'glacial_comet'
  | 'incinerate_beam'
  | 'meteor'
  // Necromancer (10 actives)
  | 'bone_spear'
  | 'summon_skeleton'
  | 'poison_nova'
  | 'bone_prison'
  | 'soul_reap'
  | 'blight_pool'
  | 'shadow_step'
  | 'decrepify_curse'
  | 'corpse_blast'
  | 'bone_storm'
  // Paladin (10 actives)
  | 'blessed_hammer'
  | 'smite'
  | 'heavens_fist'
  | 'consecration'
  | 'holy_javelin'
  | 'judgment_wave'
  | 'shield_charge'
  | 'seraph_nova'
  | 'holy_aura'
  | 'cataclysm_light'
  // Passives
  | 'passive';

export interface SkillDefinition {
  id: string;
  classId: ClassId;
  branchIndex: 0 | 1 | 2;
  branchName: string;
  tier: 0 | 1 | 2 | 3;
  prereqId?: string;
  name: string;
  hotbarSlot?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9; // 0..4 => 1-5, 5..9 => Q/E/R/F/V
  isPassive?: boolean;
  maxRank: number;
  manaCost: number;
  cooldown: number; // seconds
  damageMult: number; // multiplier on hero weapon damage
  damagePerRank: number;
  radius: number;
  staggerPower?: number; // contributes to PoE2 Boss heavy-stun stagger bar
  ailment?: AilmentType;
  kind: SkillKind;
  description: string;
  accentColor: string;
}

export interface ClassDefinition {
  id: ClassId;
  name: string;
  title: string;
  tagline: string;
  accentHex: string;
  baseHp: number;
  baseMana: number;
  hpPerLevel: number;
  manaPerLevel: number;
  baseDamage: number;
  damagePerLevel: number;
  baseArmor: number;
  baseMoveSpeed: number;
  baseCrit: number;
  basicAttackRange: number;
  basicAttackType: 'melee' | 'ranged';
  branches: [string, string, string];
  setId: string;
}

export type EnemyArchetypeId =
  | 'swarmer'
  | 'kiter'
  | 'charger'
  | 'summoner'
  | 'juggernaut';

export type BossAbilityId =
  | 'nova'
  | 'charge'
  | 'volley'
  | 'summon'
  // Demonfire skeletal boss signature skills
  | 'hellfire_breath'
  | 'magma_eruption'
  | 'infernal_leap'
  | 'tail_whip_nova'
  // Abyssal Armored Crab-Behemoth skeletal boss signature skills
  | 'horn_gore_charge'
  | 'claw_quake_slam'
  | 'tail_mace_smash'
  | 'carapace_barrage'
  // Dark Abyss 8-Hell signature boss skills (Images 1-4)
  | 'chaos_breath'
  | 'flame_slash'
  | 'chaos_burst'
  | 'apocalypse_rain'
  | 'blood_siphon'
  | 'void_tentacle_slam'
  | 'abyssal_miasma'
  | 'eclipse_sigil'
  | 'sanctuary_slam'
  | 'arcane_orb_summon'
  | 'colossus_quake'
  | 'iron_bastion'
  | 'molten_slam';

export type AbyssBossVisualKind =
  | 'chaos_dragon'
  | 'molten_titan'
  | 'fallen_lord'
  | 'abyss_mother'
  | 'sanctuary_guard'
  | 'crypt_king';

export interface BossSkillInfo {
  id: BossAbilityId;
  name: string;
  desc: string;
}

export interface BossDefinition {
  id: string;
  name: string;
  title: string;
  actIndex: number;
  hp: number;
  damage: number;
  moveSpeed: number;
  scale: number;
  primaryColor: number;
  emissiveColor: number;
  introQuote: string;
  defeatQuote: string;
  abilities: BossAbilityId[];
  modelUrl?: string;
  modelTargetHeight?: number;
  modelType?:
    | 'demonfire'
    | 'crab'
    | 'chaos_dragon'
    | 'abyss_mother'
    | 'crypt_king'
    | 'fallen_lord';
  abyssVisualKind?: AbyssBossVisualKind;
  physicalDamageReduction?: number; // e.g., 0.3 for Boss VI 物理减伤
  allResistPct?: number; // e.g., 0.25 for Boss I 全属性抗性
  lifestealPct?: number; // e.g., 0.35 for Boss V 吸血
  biome?: 'monastery' | 'desert' | 'swamp' | 'hell';
  boneCount?: number;
  lore?: string;
  skillsMeta?: BossSkillInfo[];
}

export interface StoryDialogue {
  speaker: string;
  role: string;
  text: string;
}

export interface ActDefinition {
  index: number;
  id: string;
  roman: string;
  name: string;
  subtitle: string;
  recommendedLevel: number;
  biome: 'monastery' | 'desert' | 'swamp' | 'hell';
  fogColor: number;
  skyColor: number;
  groundTint: number;
  keyLightColor: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  killObjective: number;
  loreSummary: string;
  dialogues: StoryDialogue[];
  boss: BossDefinition;
  enemyNames: Record<EnemyArchetypeId, string>;
}

export interface MarketListing {
  id: string;
  sellerName: string;
  sellerGuild: string;
  item: EquipmentItem;
  priceGold: number;
  isPlayerListing?: boolean;
  listedMinutesAgo: number;
}

export interface CampTradeOffer {
  id: string;
  traderName: string;
  traderClass: ClassId;
  traderTitle: string;
  greeting: string;
  offerItem: EquipmentItem;
  askGold: number;
  completed?: boolean;
}

export interface ComputedHeroStats {
  maxHp: number;
  maxMana: number;
  minDamage: number;
  maxDamage: number;
  armor: number;
  critChance: number;
  moveSpeed: number;
  lifeSteal: number;
  resistAll: number;
  skillPower: number;
  activeSets: {
    setId: string;
    name: string;
    equippedCount: number;
    totalCount: number;
    activeBonuses: SetBonusTier[];
  }[];
}

export interface DungeonTileGrid {
  tier: number;
  width: number;
  height: number;
  tileSize: number;
  cells: number[][]; // 0 = wall, 1 = floor, 2 = spawn, 3 = boss room center, 4 = shrine
  spawnPos: { x: number; z: number };
  bossPos: { x: number; z: number };
  shrines: { x: number; z: number }[];
  enemySpawns: { x: number; z: number; archetype: EnemyArchetypeId; isElite: boolean }[];
}

export interface HeroSaveState {
  classId: ClassId;
  level: number;
  xp: number;
  gold: number;
  skillPoints: number;
  skillRanks: Record<string, number>;
  skillGems: Record<string, SupportGemId[]>;
  equipped: Partial<Record<EquipSlot, EquipmentItem>>;
  inventory: EquipmentItem[];
  hpPotions: number;
  manaPotions: number;
  highestUnlockedAct: number; // 0..3
  completedActs: number[];
  highestDungeonTier: number;
  killsTotal: number;
  bossesSlain: string[];
  marketListings: MarketListing[];
  tradeOffers: CampTradeOffer[];
}

export interface ActiveSkillHudSlot {
  slotIndex: number;
  skillId: string;
  name: string;
  keyLabel: string;
  cooldownRemaining: number;
  cooldownTotal: number;
  manaCost: number;
  rank: number;
  accentColor: string;
  canCast: boolean;
  gems: SupportGemId[];
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'player' | 'teammate' | 'enemy' | 'elite' | 'boss' | 'loot' | 'npc' | 'portal' | 'shrine' | 'minion';
}

export interface DamageNumberEvent {
  id: number;
  x: number; // screen % 0..100
  y: number; // screen % 0..100
  value: string;
  kind: 'normal' | 'crit' | 'heal' | 'enemyHit' | 'loot' | 'ailment';
}

export interface RuntimeHudSnapshot {
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  level: number;
  xp: number;
  xpNeeded: number;
  gold: number;
  hpPotions: number;
  manaPotions: number;
  dodgeCooldown: number;
  dodgeCooldownTotal: number;
  isDodging: boolean;
  activeBuffText: string | null;
  mode: 'campaign' | 'dungeon' | 'boss_arena' | 'dark_abyss';
  abyssZoneOrder?: number;
  abyssBossesDefeated?: number;
  actIndex: number;
  dungeonTier: number;
  zoneName: string;
  zoneSubtitle: string;
  objectiveText: string;
  objectiveProgress: number;
  objectiveTarget: number;
  bossActive: boolean;
  bossName: string;
  bossTitle: string;
  bossHp: number;
  bossMaxHp: number;
  bossStagger: number;
  bossMaxStagger: number;
  bossStunned: boolean;
  bossAilments: AilmentType[];
  skills: ActiveSkillHudSlot[];
  comboCount: number;
  groundLootCount: number;
  nearbyLootName: string | null;
  minimapEntities: MinimapEntity[];
  worldRadius: number;
  dungeonWalls?: { x: number; z: number; size: number }[];
  runOutcome: null | {
    victory: boolean;
    headline: string;
    subtitle: string;
    clearTimeSec: number;
    kills: number;
    maxCombo: number;
    highTierLoot: number;
    bossHpPctRemaining?: number;
  };
  toastMessage: string | null;
  coopPartyScale?: number;
}
