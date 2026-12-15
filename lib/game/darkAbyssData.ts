import type { BossDefinition, EnemyArchetypeId } from './types';

export interface DarkAbyssZoneDef {
  order: number; // 1..8 (I..VIII)
  roman: string;
  id: string;
  regionName: string;
  regionSubtitle: string;
  traits: string;
  /** Exact normalized % coordinates on Reference Image 1 (_______165f476b.png) */
  mapPin: { xPct: number; yPct: number };
  /** Exact 3D platform center in the 4x-expanded interconnected Dark Abyss dungeon */
  center: { x: number; z: number };
  /** Walkable platform radius (2x floor area vs original ~15m => 21-22m radius!) */
  radius: number;
  /** Where the player spawns when fast-traveling to this Hell (on approach bridge/rim facing Boss) */
  playerSpawn: { x: number; z: number };
  /** Where the Boss stands on its elevated sanctum altar */
  bossPos: { x: number; z: number };
  /** Accent hex color for zone runes, braziers & HUD highlight */
  accentHex: string;
  accentColor: number;
  /** Optional reference concept artwork attached by user */
  referenceImage?: string;
  /** Atmospheric visual motif for 1:1 architectural set-pieces */
  architectureStyle:
    | 'clockwork_cathedral'
    | 'lava_forge'
    | 'forgotten_crypt_keep'
    | 'abyssal_chasm_bridge'
    | 'abyssal_mother_plaza'
    | 'sanctuary_colossus'
    | 'shadow_catacombs'
    | 'flame_corridor';
  boss: BossDefinition;
  guardSpawns: { dx: number; dz: number; archetype: EnemyArchetypeId; isElite?: boolean }[];
}

export interface DarkAbyssBridgeDef {
  id: string;
  from: { x: number; z: number };
  to: { x: number; z: number };
  width: number;
  isMainRoute: boolean; // Golden glowing main route line from Image 1
}

export interface DarkAbyssLandmarkPad {
  id: string;
  name: string;
  center: { x: number; z: number };
  radius: number;
  hasBonfire?: boolean;
  hasChest?: boolean;
  kind: 'graveyard' | 'keep' | 'junction' | 'bastion';
}

export interface DarkAbyssRouteEncounter {
  id: string;
  routeName: string;
  x: number;
  z: number;
  members: { dx: number; dz: number; archetype: EnemyArchetypeId; isElite?: boolean }[];
}

export const DARK_ABYSS_MAP_IMAGE = '/assets/aistudio/_______165f476b.png';

/**
 * 4x-Area Interconnected Dark Abyss 3D Dungeon (2.0x linear scale, 2.0x+ Boss Arena Area):
 * World coordinates span X [-142..+142], Z [-115..+115].
 * Elevated gothic stone sanctuaries sit at Y = 0 over a roaring molten lava chasm at Y = -9.5.
 * Between every pair of Boss Sanctums lie winding multi-segment stone causeways,
 * intermediate ambush bastions, patrolling monster packs, Dark Bonfires, and Ancient Chests.
 */
const DARK_ABYSS_COOP_LINEAR_SCALE = 2.0; // +2.0x linear = another 4x map area (16x original)!
const DARK_ABYSS_BOSS_HP_MULT = 10;
const DARK_ABYSS_BOSS_ATK_MULT = 2;

const RAW_DARK_ABYSS_ZONES: DarkAbyssZoneDef[] = [
  {
    order: 1,
    roman: 'I',
    id: 'abyss_zone_1',
    regionName: '机械古城',
    regionSubtitle: '机械古城 · 深渊的回响',
    traits: '全属性抗性，终焉审判',
    mapPin: { xPct: 68.5, yPct: 75.5 },
    center: { x: 96, z: 84 },
    radius: 22.0,
    playerSpawn: { x: 105.5, z: 98.5 },
    bossPos: { x: 93.5, z: 80.5 },
    accentHex: '#ff8a2b',
    accentColor: 0xff7b24,
    referenceImage: '/assets/aistudio/image__10__8e1bd97e.png',
    architectureStyle: 'clockwork_cathedral',
    boss: {
      id: 'abyss_boss_1_chaos_dragon',
      name: '终焉·混沌之龙',
      title: 'I · 机械古城主宰（26骨骼魔龙 · 全属性抗性 · 终焉审判）',
      actIndex: 3,
      hp: 3600,
      damage: 46,
      moveSpeed: 3.3,
      scale: 1.5,
      primaryColor: 0x3b1a16,
      emissiveColor: 0xff621a,
      introQuote: '「层层深入，黑暗生长。在终焉齿轮转动之时，证明你的勇气！」',
      defeatQuote: '「混沌之火暂时沉寂……但深渊之下的七条锁链仍在低语。」',
      abilities: ['chaos_breath', 'flame_slash', 'chaos_burst', 'apocalypse_rain'],
      modelUrl: '/models/chaos_dragon_rigged.glb',
      modelTargetHeight: 6.4,
      modelType: 'chaos_dragon',
      boneCount: 26,
      abyssVisualKind: 'chaos_dragon',
      allResistPct: 0.22,
      lore: '盘踞于机械古城熔火齿轮祭坛之上的太古魔龙，26根骨骼驱动巨翼与龙颌，身后悬浮着被巨链牵引的燃烧混沌日轮。',
      skillsMeta: [
        { id: 'chaos_breath', name: '吐息', desc: '俯首喷吐扇形熔火混沌龙息，灼烧祭坛并留存烈焰火池。' },
        { id: 'flame_slash', name: '烈焰斩', desc: '巨翼与龙爪横扫，激起巨大的炽红半月斩波。' },
        { id: 'chaos_burst', name: '混沌爆发', desc: '引爆暗紫与赤金交织的混沌冲击环，附加恐惧威压。' },
        { id: 'apocalypse_rain', name: '末日降临', desc: '召唤多道燃烧天火柱轰击石台，并发射环形混沌回响弹幕。' },
      ],
    },
    guardSpawns: [
      { dx: -15.5, dz: 8.0, archetype: 'charger', isElite: true },
      { dx: 15.0, dz: 6.5, archetype: 'kiter' },
    ],
  },
  {
    order: 2,
    roman: 'II',
    id: 'abyss_zone_2',
    regionName: '熔岩之路',
    regionSubtitle: '熔岩之路 · 灼烧熔炉',
    traits: '火焰伤害，熔甲',
    mapPin: { xPct: 80.2, yPct: 30.8 },
    center: { x: 120, z: -64 },
    radius: 21.0,
    playerSpawn: { x: 109.5, z: -48.5 },
    bossPos: { x: 122, z: -67 },
    accentHex: '#ff521c',
    accentColor: 0xff4514,
    architectureStyle: 'lava_forge',
    boss: {
      id: 'abyss_boss_2_molten_titan',
      name: '熔铸巨人·摩格鲁斯',
      title: 'II · 熔岩之路主宰（火焰伤害 · 熔甲）',
      actIndex: 3,
      hp: 3200,
      damage: 44,
      moveSpeed: 3.3,
      scale: 1.55,
      primaryColor: 0x2e1712,
      emissiveColor: 0xff4c12,
      introQuote: '「凡铁与血肉皆将在我的熔炉重锤下化作滚烫铁水！」',
      defeatQuote: '「炉火熄灭……通往暗影迷宫的石桥已为你敞开。」',
      abilities: ['molten_slam', 'magma_eruption', 'infernal_leap', 'tail_whip_nova'],
      abyssVisualKind: 'molten_titan',
      lore: '诞生于熔岩之路地心铁炉的黑曜巨人，双拳与胸膛涌动着足以熔解圣甲的液态岩浆。',
      skillsMeta: [
        { id: 'molten_slam', name: '熔甲重锤', desc: '高举巨型熔炉战锤猛砸石台，震裂大地并释放火浪。' },
        { id: 'magma_eruption', name: '地心岩柱', desc: '在目标脚下唤起滚烫黑曜熔岩尖刺与燃烧火池。' },
        { id: 'infernal_leap', name: '陨炉跃击', desc: '蓄力凌空飞跃重踏，震飞周围敌人并散射熔岩弹。' },
        { id: 'tail_whip_nova', name: '炽焰横扫', desc: '360° 挥舞烈焰巨锤，掀起环形赤红火刃。' },
      ],
    },
    guardSpawns: [
      { dx: -14.0, dz: 9.0, archetype: 'juggernaut', isElite: true },
      { dx: 12.5, dz: 10.5, archetype: 'swarmer' },
    ],
  },
  {
    order: 3,
    roman: 'III',
    id: 'abyss_zone_3',
    regionName: '遗忘墓地',
    regionSubtitle: '墓穴古堡 · 堕翼魔主',
    traits: '狂暴，猛攻',
    mapPin: { xPct: 32.8, yPct: 62.4 },
    center: { x: -76, z: 72 },
    radius: 21.0,
    playerSpawn: { x: -87.0, z: 85.5 },
    bossPos: { x: -74.5, z: 69.0 },
    accentHex: '#d93840',
    accentColor: 0xc92c34,
    architectureStyle: 'forgotten_crypt_keep',
    boss: {
      id: 'abyss_boss_3_fallen_lord',
      name: '失落的城主·瓦尔基斯',
      title: 'III · 遗忘墓地主宰（26骨骼堕翼魔主 · 狂暴 · 猛攻）',
      actIndex: 1,
      hp: 2900,
      damage: 42,
      moveSpeed: 4.5,
      scale: 1.4,
      primaryColor: 0x302428,
      emissiveColor: 0xd92b36,
      introQuote: '「昔日守卫古堡的圣翼早已染血——在我的魔翼风暴下化作尘埃吧！」',
      defeatQuote: '「双翼折断……我终于从无尽狂怒中解脱。」',
      abilities: ['charge', 'flame_slash', 'nova', 'volley'],
      modelUrl: '/models/fallen_lord_rigged.glb',
      modelTargetHeight: 5.8,
      modelType: 'fallen_lord',
      boneCount: 26,
      abyssVisualKind: 'fallen_lord',
      lore: '堕落于遗忘墓地古堡的翼魔城主，26根骨骼驱动巨型恶魔双翼与长尾，以疾风骤雨般的狂暴连斩碾碎闯入者。',
      skillsMeta: [
        { id: 'charge', name: '狂暴突袭', desc: '展翼低掠沿猩红预警线高速突刺撕裂前方目标。' },
        { id: 'flame_slash', name: '猩红重斩', desc: '挥出宽幅猩红血月斩波横扫整个石坛。' },
        { id: 'nova', name: '魔翼震地', desc: '震动双翼与长尾引爆狂暴血环震荡波。' },
        { id: 'volley', name: '断罪羽刃', desc: '朝扇形前方齐射七道暗红魔能刃。' },
      ],
    },
    guardSpawns: [
      { dx: -13.5, dz: 9.5, archetype: 'swarmer' },
      { dx: 14.0, dz: 8.5, archetype: 'charger', isElite: true },
    ],
  },
  {
    order: 4,
    roman: 'IV',
    id: 'abyss_zone_4',
    regionName: '无尽深渊',
    regionSubtitle: '无尽深渊 · 裂谷断桥',
    traits: '真实伤害，撕裂',
    mapPin: { xPct: 49.3, yPct: 61.5 },
    center: { x: 0, z: 72 },
    radius: 21.0,
    playerSpawn: { x: -13.0, z: 85.0 },
    bossPos: { x: 0, z: 68.5 },
    accentHex: '#ff6629',
    accentColor: 0xff5a22,
    architectureStyle: 'abyssal_chasm_bridge',
    boss: {
      id: 'abyss_boss_4_maw_broka',
      name: '深渊巨口·布罗卡',
      title: 'IV · 无尽深渊主宰（22骨骼重甲 · 真实伤害 · 撕裂）',
      actIndex: 2,
      hp: 3150,
      damage: 45,
      moveSpeed: 3.9,
      scale: 1.45,
      primaryColor: 0x241d1c,
      emissiveColor: 0xff5422,
      introQuote: '「无尽裂谷之下的吞噬者已苏醒——你的护甲在撕裂巨颚前毫无意义！」',
      defeatQuote: '「厚重甲壳碎裂坠入熔岩深渊……」',
      abilities: ['horn_gore_charge', 'claw_quake_slam', 'tail_mace_smash', 'carapace_barrage'],
      modelUrl: '/models/crab_rigged.glb',
      modelTargetHeight: 5.4,
      modelType: 'crab',
      boneCount: 22,
      lore: '盘踞于无尽深渊悬桥中央的重甲魔兽，拥有完整 22 根骨骼驱动动画与撕裂护甲的巨角冲锋。',
      skillsMeta: [
        { id: 'horn_gore_charge', name: '巨角裂地冲锋', desc: '压低巨角沿预警线高速冲撞，撕裂沿途一切目标。' },
        { id: 'claw_quake_slam', name: '重爪震地猛击', desc: '前爪轰落石桥，激发三道尖刺岩柱裂隙。' },
        { id: 'tail_mace_smash', name: '棘尾流星重锤', desc: '甩动棘刺尾锤横扫 360° 并喷射十道深渊弹。' },
        { id: 'carapace_barrage', name: '裂谷渊刺齐射', desc: '弓背喷吐十二道螺旋魔能弹与腐蚀领域。' },
      ],
    },
    guardSpawns: [
      { dx: -14.5, dz: -7.5, archetype: 'swarmer' },
      { dx: 14.5, dz: -7.5, archetype: 'kiter' },
    ],
  },
  {
    order: 5,
    roman: 'V',
    id: 'abyss_zone_5',
    regionName: '暗影迷宫',
    regionSubtitle: 'THE ABYSSAL MOTHER · 虚空圣坛',
    traits: '虚空属性，吸血',
    mapPin: { xPct: 64.2, yPct: 47.0 },
    center: { x: 80, z: 4 },
    radius: 22.0,
    playerSpawn: { x: 90.0, z: 18.5 },
    bossPos: { x: 78.0, z: 0.5 },
    accentHex: '#b84dff',
    accentColor: 0xa63bff,
    referenceImage: '/assets/aistudio/image__9__56774307.png',
    architectureStyle: 'abyssal_mother_plaza',
    boss: {
      id: 'abyss_boss_5_mother',
      name: '深渊之母·纳西特拉',
      title: 'V · 暗影迷宫主宰（26骨骼古神触手 · 虚空属性 · 鲜血虹吸）',
      actIndex: 3,
      hp: 3500,
      damage: 45,
      moveSpeed: 3.0,
      scale: 1.5,
      primaryColor: 0x261a33,
      emissiveColor: 0xb638ff,
      introQuote: '「投入虚空之母的怀抱吧……你的鲜血将汇入星蚀法阵！」',
      defeatQuote: '「千万触须化作紫烟消散，暗影迷宫重归寂静……」',
      abilities: ['blood_siphon', 'void_tentacle_slam', 'abyssal_miasma', 'eclipse_sigil'],
      modelUrl: '/models/abyss_mother_rigged.glb',
      modelTargetHeight: 6.2,
      modelType: 'abyss_mother',
      boneCount: 26,
      abyssVisualKind: 'abyss_mother',
      lifestealPct: 0.35,
      lore: '盘踞于暗影迷宫圆形符文石台上的古神级虚空母体，26根骨骼驱动七组独立触须链并通过猩红血链汲取挑战者生命。',
      skillsMeta: [
        { id: 'blood_siphon', name: '鲜血虹吸', desc: '从法阵核心发射多条猩红吸血管束，造成虚空伤害并回复自身大量生命。' },
        { id: 'void_tentacle_slam', name: '虚空触须拍击', desc: '挥动巨型触须横扫圆形石坛，震起紫黑冲击波与暗影尖刺。' },
        { id: 'abyssal_miasma', name: '深渊紫雾', desc: '在石坛四周凝结持续灼魂的虚空诅咒迷雾与追踪魔球。' },
        { id: 'eclipse_sigil', name: '星蚀吸魂阵', desc: '点亮中央八芒星罗盘法阵，引爆覆盖半场的紫红虚空星爆。' },
      ],
    },
    guardSpawns: [
      { dx: -15.5, dz: 8.5, archetype: 'summoner', isElite: true },
      { dx: 15.0, dz: -8.5, archetype: 'kiter' },
    ],
  },
  {
    order: 6,
    roman: 'VI',
    id: 'abyss_zone_6',
    regionName: '黑暗核心',
    regionSubtitle: '破碎要塞 · 巨像圣殿',
    traits: '物理减伤，召唤',
    mapPin: { xPct: 50.0, yPct: 37.8 },
    center: { x: 0, z: -16 },
    radius: 22.0,
    playerSpawn: { x: 10.5, z: -1.5 },
    bossPos: { x: -1.5, z: -19.0 },
    accentHex: '#e63939',
    accentColor: 0xdd2e2e,
    referenceImage: '/assets/aistudio/image__8__1f0b2622.png',
    architectureStyle: 'sanctuary_colossus',
    boss: {
      id: 'abyss_boss_6_sanctuary_guard',
      name: '堕落的圣殿守卫',
      title: 'VI · 黑暗核心主宰（物理减伤 · 虚空召唤）',
      actIndex: 3,
      hp: 3600,
      damage: 45,
      moveSpeed: 3.4,
      scale: 1.65,
      primaryColor: 0x5c5854,
      emissiveColor: 0xe63232,
      introQuote: '「巨像凝视之下，亵渎圣殿者唯有一死！」',
      defeatQuote: '「铁链崩断，破碎要塞的核心防线已彻底瓦解。」',
      abilities: ['sanctuary_slam', 'arcane_orb_summon', 'colossus_quake', 'iron_bastion'],
      abyssVisualKind: 'sanctuary_guard',
      physicalDamageReduction: 0.28,
      lore: '匍匐在巨型石像圣殿正前方猩红法阵中的畸变守卫，身披棘刺残甲，能操纵悬浮紫色奥术球召唤亡灵仆从。',
      skillsMeta: [
        { id: 'sanctuary_slam', name: '圣殿重臂砸地', desc: '双巨爪猛击猩红圆环法阵，引爆大范围猩红震荡波。' },
        { id: 'arcane_orb_summon', name: '虚空球召唤', desc: '释放悬浮紫色奥术召唤球齐射能量弹，并唤醒圣殿亡灵侍从。' },
        { id: 'colossus_quake', name: '石像威压震荡', desc: '沿裂石平台前方震出多排尖锐黑石尖刺。' },
        { id: 'iron_bastion', name: '铁甲壁垒', desc: '激活物理减伤符文护盾并向四周释放猩红冲击环。' },
      ],
    },
    guardSpawns: [
      { dx: -15.5, dz: 7.5, archetype: 'juggernaut', isElite: true },
      { dx: 15.5, dz: 7.5, archetype: 'summoner' },
    ],
  },
  {
    order: 7,
    roman: 'VII',
    id: 'abyss_zone_7',
    regionName: '幽暗墓穴',
    regionSubtitle: '幽暗墓穴 · 亡灵王座',
    traits: '不死族，诅咒',
    mapPin: { xPct: 24.0, yPct: 40.5 },
    center: { x: -112, z: -24 },
    radius: 21.0,
    playerSpawn: { x: -101.0, z: -9.5 },
    bossPos: { x: -113.5, z: -27.5 },
    accentHex: '#63d4ff',
    accentColor: 0x4cc4f0,
    architectureStyle: 'shadow_catacombs',
    boss: {
      id: 'abyss_boss_7_crypt_king',
      name: '墓穴之王·戈尔瑟克',
      title: 'VII · 幽暗墓穴主宰（24骨骼亡灵君王 · 不死族 · 诅咒）',
      actIndex: 2,
      hp: 3400,
      damage: 44,
      moveSpeed: 3.4,
      scale: 1.45,
      primaryColor: 0x262e36,
      emissiveColor: 0x52c8ff,
      introQuote: '「跪伏于千年王冠之前！整座墓穴的亡魂都将响应我的诅咒！」',
      defeatQuote: '「王冠碎裂，幽暗墓穴的诅咒终于消散……」',
      abilities: ['abyssal_miasma', 'arcane_orb_summon', 'volley', 'nova'],
      modelUrl: '/models/crypt_king_rigged.glb',
      modelTargetHeight: 6.2,
      modelType: 'crypt_king',
      boneCount: 24,
      abyssVisualKind: 'crypt_king',
      lore: '头戴尖刺铁冠统治幽暗墓穴的不死君主，24根骨骼驱动骸骨身躯、破败王袍与符文巨剑，施放衰弱诅咒并唤醒墓中骸骨。',
      skillsMeta: [
        { id: 'abyssal_miasma', name: '亡灵诅咒阵', desc: '在石墓四周铺展持续侵蚀灵魂的诅咒法阵。' },
        { id: 'arcane_orb_summon', name: '唤魂仪式', desc: '召唤墓穴骷髅侍卫并齐射幽蓝魂弹。' },
        { id: 'volley', name: '霜魂齐射', desc: '朝前方扇形发射七枚寒冷灵魂飞弹。' },
        { id: 'nova', name: '死灵新星', desc: '引爆覆盖王座周围的幽蓝灵魂冲击波。' },
      ],
    },
    guardSpawns: [
      { dx: -12.5, dz: 11.5, archetype: 'summoner', isElite: true },
      { dx: 12.5, dz: 11.5, archetype: 'swarmer' },
    ],
  },
  {
    order: 8,
    roman: 'VIII',
    id: 'abyss_zone_8',
    regionName: '火焰回廊',
    regionSubtitle: '火焰回廊 · 焚世熔殿',
    traits: '火焰属性抗性降低',
    mapPin: { xPct: 33.4, yPct: 22.8 },
    center: { x: -60, z: -92 },
    radius: 21.5,
    playerSpawn: { x: -51.5, z: -76.5 },
    bossPos: { x: -61.5, z: -95.0 },
    accentHex: '#ff4818',
    accentColor: 0xff3b14,
    architectureStyle: 'flame_corridor',
    boss: {
      id: 'abyss_boss_8_flame_lord',
      name: '焚焰领主·卡拉索斯',
      title: 'VIII · 火焰回廊主宰（22骨骼魔神 · 火焰抗性降低）',
      actIndex: 3,
      hp: 3800,
      damage: 48,
      moveSpeed: 3.8,
      scale: 1.5,
      primaryColor: 0x2a100c,
      emissiveColor: 0xff3d14,
      introQuote: '「第八条锁链由我守护！在焚焰回廊的炼狱吐息中化作焦土吧！」',
      defeatQuote: '「八狱之火皆已熄灭……黑暗深渊铭记了你的名字！」',
      abilities: ['hellfire_breath', 'magma_eruption', 'infernal_leap', 'tail_whip_nova'],
      modelUrl: '/models/hell_demon_rigged.glb',
      modelTargetHeight: 5.8,
      modelType: 'demonfire',
      boneCount: 22,
      lore: '镇守火焰回廊最深处的 22 骨骼黑曜熔岩恶魔领主，周身散发灼热光环削弱挑战者抗性。',
      skillsMeta: [
        { id: 'hellfire_breath', name: '焚焰吐息', desc: '昂首张颌，向前方扇形扫射炙热火球并在地面留存熔岩火池。' },
        { id: 'magma_eruption', name: '熔岩爆发', desc: '重拳砸地引爆黑曜熔岩尖刺与扩散火环。' },
        { id: 'infernal_leap', name: '地狱陨跃', desc: '凌空扑向目标重踏石桥，激发巨型震荡波与八方火球。' },
        { id: 'tail_whip_nova', name: '魔尾扫荡', desc: '甩动尖刺魔尾 360° 横扫猩红月牙火弧。' },
      ],
    },
    guardSpawns: [
      { dx: -14.5, dz: 8.5, archetype: 'juggernaut', isElite: true },
      { dx: 14.5, dz: 7.5, archetype: 'kiter' },
    ],
  },
];

/**
 * 9 Intermediate Route Bastions & Landmark Courtyards creating authentic multi-stage
 * dungeon-crawl routes between every Boss Sanctum (matching Image 1's twisting bridges & towers).
 */
const RAW_DARK_ABYSS_LANDMARKS: DarkAbyssLandmarkPad[] = [
  {
    id: 'landmark_graveyard',
    name: '遗忘墓地 · 黑暗篝火',
    center: { x: -128, z: 92 },
    radius: 14.5,
    hasBonfire: true,
    hasChest: true,
    kind: 'graveyard',
  },
  {
    id: 'landmark_shattered_keep',
    name: '破碎要塞 · 远古宝箱',
    center: { x: 16, z: -84 },
    radius: 15.5,
    hasBonfire: true,
    hasChest: true,
    kind: 'keep',
  },
  {
    id: 'landmark_west_junction',
    name: '墓穴石桥枢纽',
    center: { x: -48, z: 24 },
    radius: 11.5,
    hasBonfire: true,
    kind: 'junction',
  },
  // Intermediate Road Waypoint Bastions (breaking up long bridge journeys between Bosses!)
  {
    id: 'route_abyss_watch',
    name: '深渊断桥守望台',
    center: { x: -38, z: 72 },
    radius: 10.2,
    kind: 'bastion',
  },
  {
    id: 'route_chasm_gate',
    name: '无尽裂谷桥头堡',
    center: { x: 48, z: 78 },
    radius: 10.8,
    hasChest: true,
    kind: 'bastion',
  },
  {
    id: 'route_clockwork_pass',
    name: '机械古道哨卡',
    center: { x: 88, z: 44 },
    radius: 10.8,
    hasBonfire: true,
    kind: 'bastion',
  },
  {
    id: 'route_shadow_corridor',
    name: '暗影迷宫回廊',
    center: { x: 40, z: -6 },
    radius: 10.8,
    hasChest: true,
    kind: 'bastion',
  },
  {
    id: 'route_magma_overlook',
    name: '熔岩之路岗哨',
    center: { x: 100, z: -30 },
    radius: 10.8,
    hasBonfire: true,
    kind: 'bastion',
  },
  {
    id: 'route_crypt_bridge',
    name: '幽暗石廊哨所',
    center: { x: -86, z: -58 },
    radius: 10.5,
    hasChest: true,
    kind: 'bastion',
  },
  {
    id: 'route_core_south_gate',
    name: '黑暗核心南门哨台',
    center: { x: 0, z: 28 },
    radius: 10.2,
    kind: 'bastion',
  },
];

/**
 * 21 Interconnected Multi-Segment Arched Gothic Stone Bridges matching Reference Image 1:
 * Every Boss-to-Boss connection traverses long monster-guarded causeways & intermediate bastions!
 */
const RAW_DARK_ABYSS_BRIDGES: DarkAbyssBridgeDef[] = [
  // Main Golden Route (主线路程): Graveyard -> III -> Watch -> IV -> ChasmGate -> I -> ClockworkPass -> V -> MagmaOverlook -> II
  { id: 'b_grave_3', from: { x: -128, z: 92 }, to: { x: -76, z: 72 }, width: 7.4, isMainRoute: true },
  { id: 'b_3_watch', from: { x: -76, z: 72 }, to: { x: -38, z: 72 }, width: 7.4, isMainRoute: true },
  { id: 'b_watch_4', from: { x: -38, z: 72 }, to: { x: 0, z: 72 }, width: 7.4, isMainRoute: true },
  { id: 'b_4_chasm', from: { x: 0, z: 72 }, to: { x: 48, z: 78 }, width: 7.6, isMainRoute: true },
  { id: 'b_chasm_1', from: { x: 48, z: 78 }, to: { x: 96, z: 84 }, width: 7.6, isMainRoute: true },
  { id: 'b_1_clock', from: { x: 96, z: 84 }, to: { x: 88, z: 44 }, width: 7.4, isMainRoute: true },
  { id: 'b_clock_5', from: { x: 88, z: 44 }, to: { x: 80, z: 4 }, width: 7.4, isMainRoute: true },
  { id: 'b_5_magma', from: { x: 80, z: 4 }, to: { x: 100, z: -30 }, width: 7.4, isMainRoute: true },
  { id: 'b_magma_2', from: { x: 100, z: -30 }, to: { x: 120, z: -64 }, width: 7.4, isMainRoute: true },

  // Central Sanctuary Core (VI 堕落的圣殿守卫) E/W/N/S Grand Causeways through intermediate bastions
  { id: 'b_6_shadow', from: { x: 0, z: -16 }, to: { x: 40, z: -6 }, width: 7.8, isMainRoute: true },
  { id: 'b_shadow_5', from: { x: 40, z: -6 }, to: { x: 80, z: 4 }, width: 7.8, isMainRoute: true },
  { id: 'b_6_junc', from: { x: 0, z: -16 }, to: { x: -48, z: 24 }, width: 7.8, isMainRoute: true },
  { id: 'b_junc_3', from: { x: -48, z: 24 }, to: { x: -76, z: 72 }, width: 7.2, isMainRoute: false },
  { id: 'b_junc_7', from: { x: -48, z: 24 }, to: { x: -112, z: -24 }, width: 7.4, isMainRoute: true },
  { id: 'b_7_crypt', from: { x: -112, z: -24 }, to: { x: -86, z: -58 }, width: 7.4, isMainRoute: true },
  { id: 'b_crypt_8', from: { x: -86, z: -58 }, to: { x: -60, z: -92 }, width: 7.4, isMainRoute: true },

  // Upper Shattered Keep & Inner Connections (破碎要塞 / 火焰回廊 / 熔岩之路 / 核心南门)
  { id: 'b_8_keep', from: { x: -60, z: -92 }, to: { x: 16, z: -84 }, width: 7.2, isMainRoute: true },
  { id: 'b_keep_6', from: { x: 16, z: -84 }, to: { x: 0, z: -16 }, width: 7.2, isMainRoute: false },
  { id: 'b_keep_2', from: { x: 16, z: -84 }, to: { x: 120, z: -64 }, width: 7.0, isMainRoute: false },
  { id: 'b_4_southgate', from: { x: 0, z: 72 }, to: { x: 0, z: 28 }, width: 7.2, isMainRoute: false },
  { id: 'b_southgate_6', from: { x: 0, z: 28 }, to: { x: 0, z: -16 }, width: 7.2, isMainRoute: false },
];

/**
 * Patrolling Monster Packs & Elite Route Ambushers stationed along EVERY road and
 * intermediate bastion between the 8 Boss Sanctums (48 total route monsters!).
 */
const RAW_DARK_ABYSS_ROUTE_ENCOUNTERS: DarkAbyssRouteEncounter[] = [
  // Road: Graveyard -> III 遗忘墓地
  {
    id: 'enc_grave_3',
    routeName: '遗忘墓道',
    x: -102,
    z: 82,
    members: [
      { dx: -1.6, dz: -0.8, archetype: 'swarmer' },
      { dx: 1.4, dz: 0.6, archetype: 'swarmer' },
      { dx: 0.0, dz: 1.4, archetype: 'charger', isElite: true },
    ],
  },
  // Bastion: III -> IV (深渊断桥守望台)
  {
    id: 'enc_watch_3_4',
    routeName: '深渊断桥守望台',
    x: -38,
    z: 72,
    members: [
      { dx: -3.2, dz: -2.0, archetype: 'swarmer' },
      { dx: 3.0, dz: -1.8, archetype: 'kiter' },
      { dx: 0.0, dz: 2.8, archetype: 'juggernaut', isElite: true },
      { dx: -2.5, dz: 2.5, archetype: 'swarmer' },
    ],
  },
  // Bastion: IV -> I (无尽裂谷桥头堡)
  {
    id: 'enc_chasm_4_1',
    routeName: '无尽裂谷桥头堡',
    x: 48,
    z: 78,
    members: [
      { dx: -3.4, dz: -2.2, archetype: 'charger', isElite: true },
      { dx: 3.2, dz: -1.6, archetype: 'kiter' },
      { dx: 0.4, dz: 3.0, archetype: 'swarmer' },
      { dx: -2.0, dz: 2.6, archetype: 'swarmer' },
    ],
  },
  // Road Bridge Midpoint: ChasmGate -> Boss I
  {
    id: 'enc_bridge_chasm_1',
    routeName: '机械古城前桥',
    x: 70,
    z: 80.7,
    members: [
      { dx: -1.2, dz: -1.2, archetype: 'swarmer' },
      { dx: 1.4, dz: 1.0, archetype: 'kiter' },
      { dx: 0.0, dz: 0.0, archetype: 'charger' },
    ],
  },
  // Bastion: I -> V (机械古道哨卡)
  {
    id: 'enc_clock_1_5',
    routeName: '机械古道哨卡',
    x: 88,
    z: 44,
    members: [
      { dx: -3.2, dz: 2.2, archetype: 'juggernaut', isElite: true },
      { dx: 3.4, dz: 1.5, archetype: 'summoner' },
      { dx: 0.0, dz: -3.0, archetype: 'swarmer' },
      { dx: -2.6, dz: -2.4, archetype: 'kiter' },
    ],
  },
  // Road Bridge Midpoint: Boss I -> ClockworkPass
  {
    id: 'enc_bridge_1_clock',
    routeName: '齿轮悬桥',
    x: 92,
    z: 64,
    members: [
      { dx: -1.2, dz: 0.6, archetype: 'swarmer' },
      { dx: 1.2, dz: -0.8, archetype: 'charger' },
    ],
  },
  // Bastion: V -> II (熔岩之路岗哨)
  {
    id: 'enc_magma_5_2',
    routeName: '熔岩之路岗哨',
    x: 100,
    z: -30,
    members: [
      { dx: -3.0, dz: -2.5, archetype: 'juggernaut', isElite: true },
      { dx: 3.2, dz: -1.5, archetype: 'charger' },
      { dx: 0.2, dz: 3.2, archetype: 'kiter' },
      { dx: -2.4, dz: 2.4, archetype: 'swarmer' },
    ],
  },
  // Bastion: VI -> V (暗影迷宫回廊)
  {
    id: 'enc_shadow_6_5',
    routeName: '暗影迷宫回廊',
    x: 40,
    z: -6,
    members: [
      { dx: -3.2, dz: -2.0, archetype: 'summoner', isElite: true },
      { dx: 3.2, dz: 2.0, archetype: 'kiter' },
      { dx: -2.2, dz: 2.6, archetype: 'swarmer' },
      { dx: 2.6, dz: -2.4, archetype: 'swarmer' },
    ],
  },
  // Bastion: VI -> West Junction (墓穴石桥枢纽)
  {
    id: 'enc_west_junc',
    routeName: '墓穴石桥枢纽',
    x: -48,
    z: 24,
    members: [
      { dx: -3.6, dz: -2.2, archetype: 'charger', isElite: true },
      { dx: 3.4, dz: 2.0, archetype: 'summoner' },
      { dx: 0.0, dz: 3.6, archetype: 'swarmer' },
      { dx: -2.8, dz: 2.8, archetype: 'kiter' },
    ],
  },
  // Road Bridge Midpoint: West Junction -> Boss VII
  {
    id: 'enc_bridge_junc_7',
    routeName: '幽暗长桥',
    x: -80,
    z: 0,
    members: [
      { dx: -1.4, dz: 1.0, archetype: 'swarmer' },
      { dx: 1.2, dz: -1.0, archetype: 'kiter' },
      { dx: 0.0, dz: 0.2, archetype: 'summoner' },
    ],
  },
  // Bastion: VII -> VIII (幽暗石廊哨所)
  {
    id: 'enc_crypt_7_8',
    routeName: '幽暗石廊哨所',
    x: -86,
    z: -58,
    members: [
      { dx: -3.2, dz: -2.2, archetype: 'juggernaut', isElite: true },
      { dx: 3.0, dz: -2.0, archetype: 'summoner' },
      { dx: 0.2, dz: 3.0, archetype: 'swarmer' },
      { dx: -2.6, dz: 2.4, archetype: 'kiter' },
    ],
  },
  // Bastion: IV -> VI (黑暗核心南门哨台)
  {
    id: 'enc_southgate_4_6',
    routeName: '黑暗核心南门哨台',
    x: 0,
    z: 28,
    members: [
      { dx: -3.0, dz: -2.0, archetype: 'charger', isElite: true },
      { dx: 3.0, dz: -1.8, archetype: 'kiter' },
      { dx: 0.0, dz: 2.8, archetype: 'swarmer' },
    ],
  },
  // Landmark: 破碎要塞外围守卫
  {
    id: 'enc_shattered_keep',
    routeName: '破碎要塞守军',
    x: 16,
    z: -84,
    members: [
      { dx: -5.2, dz: 3.8, archetype: 'juggernaut', isElite: true },
      { dx: 5.2, dz: 3.4, archetype: 'charger' },
      { dx: 0.0, dz: 5.8, archetype: 'kiter' },
    ],
  },
  // Road Bridge Midpoint: Shattered Keep -> Boss II
  {
    id: 'enc_bridge_keep_2',
    routeName: '熔岩断崖北桥',
    x: 68,
    z: -74,
    members: [
      { dx: -1.5, dz: 0.4, archetype: 'charger' },
      { dx: 1.5, dz: -0.4, archetype: 'kiter' },
      { dx: 0.0, dz: 0.2, archetype: 'swarmer' },
    ],
  },
];

export const DARK_ABYSS_ZONES: DarkAbyssZoneDef[] = RAW_DARK_ABYSS_ZONES.map((z) => {
  const cx = Math.round(z.center.x * DARK_ABYSS_COOP_LINEAR_SCALE);
  const cz = Math.round(z.center.z * DARK_ABYSS_COOP_LINEAR_SCALE);
  const spawnDx = (z.playerSpawn.x - z.center.x) * 1.12;
  const spawnDz = (z.playerSpawn.z - z.center.z) * 1.12;
  const bossDx = (z.bossPos.x - z.center.x) * 1.12;
  const bossDz = (z.bossPos.z - z.center.z) * 1.12;
  return {
    ...z,
    center: { x: cx, z: cz },
    radius: Number((z.radius * 1.15).toFixed(1)),
    playerSpawn: { x: Number((cx + spawnDx).toFixed(1)), z: Number((cz + spawnDz).toFixed(1)) },
    bossPos: { x: Number((cx + bossDx).toFixed(1)), z: Number((cz + bossDz).toFixed(1)) },
    boss: {
      ...z.boss,
      hp: Math.round(z.boss.hp * DARK_ABYSS_BOSS_HP_MULT),
      damage: Math.round(z.boss.damage * DARK_ABYSS_BOSS_ATK_MULT),
    },
    guardSpawns: z.guardSpawns.map((g) => ({
      ...g,
      dx: Number((g.dx * 1.15).toFixed(1)),
      dz: Number((g.dz * 1.15).toFixed(1)),
    })),
  };
});

export const DARK_ABYSS_LANDMARKS: DarkAbyssLandmarkPad[] = RAW_DARK_ABYSS_LANDMARKS.map((p) => ({
  ...p,
  center: {
    x: Math.round(p.center.x * DARK_ABYSS_COOP_LINEAR_SCALE),
    z: Math.round(p.center.z * DARK_ABYSS_COOP_LINEAR_SCALE),
  },
  radius: Number((p.radius * 1.2).toFixed(1)),
}));

export const DARK_ABYSS_BRIDGES: DarkAbyssBridgeDef[] = RAW_DARK_ABYSS_BRIDGES.map((b) => ({
  ...b,
  from: {
    x: Math.round(b.from.x * DARK_ABYSS_COOP_LINEAR_SCALE),
    z: Math.round(b.from.z * DARK_ABYSS_COOP_LINEAR_SCALE),
  },
  to: {
    x: Math.round(b.to.x * DARK_ABYSS_COOP_LINEAR_SCALE),
    z: Math.round(b.to.z * DARK_ABYSS_COOP_LINEAR_SCALE),
  },
  width: Number((b.width + 1.4).toFixed(1)),
}));

const EXTRA_EXPANDED_ROUTE_ENCOUNTERS: DarkAbyssRouteEncounter[] = [
  {
    id: 'enc_long_3_watch',
    routeName: '失落古道伏兵',
    x: -114,
    z: 144,
    members: [
      { dx: -1.6, dz: -0.6, archetype: 'charger', isElite: true },
      { dx: 1.6, dz: 0.8, archetype: 'kiter' },
      { dx: 0.0, dz: 1.4, archetype: 'swarmer' },
    ],
  },
  {
    id: 'enc_long_watch_4',
    routeName: '深渊巨口前哨',
    x: -38,
    z: 144,
    members: [
      { dx: -1.5, dz: 0.5, archetype: 'juggernaut', isElite: true },
      { dx: 1.5, dz: -0.5, archetype: 'swarmer' },
      { dx: 0.0, dz: 1.2, archetype: 'kiter' },
    ],
  },
  {
    id: 'enc_long_4_chasm',
    routeName: '裂谷大桥拦截阵',
    x: 48,
    z: 150,
    members: [
      { dx: -1.6, dz: -0.5, archetype: 'charger' },
      { dx: 1.6, dz: 0.5, archetype: 'summoner', isElite: true },
      { dx: 0.0, dz: 1.2, archetype: 'swarmer' },
    ],
  },
  {
    id: 'enc_long_5_magma',
    routeName: '熔岩栈道巡逻队',
    x: 180,
    z: -26,
    members: [
      { dx: -1.4, dz: 0.8, archetype: 'charger', isElite: true },
      { dx: 1.4, dz: -0.8, archetype: 'kiter' },
      { dx: 0.2, dz: 1.2, archetype: 'swarmer' },
    ],
  },
  {
    id: 'enc_long_6_junc',
    routeName: '圣殿西桥重甲卫',
    x: -48,
    z: 8,
    members: [
      { dx: -1.5, dz: -0.6, archetype: 'juggernaut', isElite: true },
      { dx: 1.5, dz: 0.6, archetype: 'kiter' },
      { dx: 0.0, dz: 1.2, archetype: 'charger' },
    ],
  },
  {
    id: 'enc_long_7_crypt',
    routeName: '幽暗墓廊亡灵团',
    x: -198,
    z: -82,
    members: [
      { dx: -1.4, dz: -0.8, archetype: 'summoner', isElite: true },
      { dx: 1.4, dz: 0.8, archetype: 'swarmer' },
      { dx: 0.0, dz: 1.2, archetype: 'kiter' },
    ],
  },
];

export const DARK_ABYSS_ROUTE_ENCOUNTERS: DarkAbyssRouteEncounter[] = [
  ...RAW_DARK_ABYSS_ROUTE_ENCOUNTERS.map((enc) => ({
    ...enc,
    x: Number((enc.x * DARK_ABYSS_COOP_LINEAR_SCALE).toFixed(1)),
    z: Number((enc.z * DARK_ABYSS_COOP_LINEAR_SCALE).toFixed(1)),
  })),
  ...EXTRA_EXPANDED_ROUTE_ENCOUNTERS,
];

/** Distance from point (px, pz) to line segment (ax, az)-(bx, bz) */
function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Pure geometric walkability check for the complete 4x-expanded interconnected Dark Abyss 3D Dungeon.
 * Exact union of all 8 doubled-area Boss Sanctums, 10 Landmark/Route Bastions, and 21 arched bridges.
 */
export function isDarkAbyssWalkable(x: number, z: number): boolean {
  for (const zone of DARK_ABYSS_ZONES) {
    if (Math.hypot(x - zone.center.x, z - zone.center.z) <= zone.radius - 0.9) {
      return true;
    }
  }
  for (const pad of DARK_ABYSS_LANDMARKS) {
    if (Math.hypot(x - pad.center.x, z - pad.center.z) <= pad.radius - 0.9) {
      return true;
    }
  }
  for (const bridge of DARK_ABYSS_BRIDGES) {
    const halfW = bridge.width * 0.5 - 0.6;
    if (distToSegment(x, z, bridge.from.x, bridge.from.z, bridge.to.x, bridge.to.z) <= halfW) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the nearest Dark Abyss Zone (1..8) for dynamic HUD region name updates as the player explores!
 */
export function getNearestDarkAbyssZone(x: number, z: number): DarkAbyssZoneDef {
  let best = DARK_ABYSS_ZONES[0];
  let bestD = Infinity;
  for (const zone of DARK_ABYSS_ZONES) {
    const d = Math.hypot(x - zone.center.x, z - zone.center.z);
    if (d < bestD) {
      bestD = d;
      best = zone;
    }
  }
  return best;
}
