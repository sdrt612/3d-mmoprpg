import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  allocateSkill,
  applyExperience,
  calculateDamage,
  canAllocateSkill,
  computeAilmentDamageBonus,
  computeEffectiveSkillParams,
  computeHeroStats,
  createPlayerMarketListing,
  createSeededRng,
  executeCampDirectTrade,
  executeMarketPurchase,
  generateDungeonLayout,
  generateLootDrop,
  toggleSupportGem,
  verifyDungeonConnectivity,
  xpRequiredForLevel,
} from './rules';
import {
  ACTS,
  CLASS_LIST,
  createInitialCampTradeOffers,
  createInitialMarketListings,
  PINNACLE_BOSSES,
  SET_ITEMS,
  SKILLS,
} from './data';
import { CoopRoomManager } from './coopRooms';
import { getPartyScalingMultiplier, MAX_PLAYERS_PER_ROOM } from './coopProtocol';
import {
  DARK_ABYSS_BRIDGES,
  DARK_ABYSS_LANDMARKS,
  DARK_ABYSS_MAP_IMAGE,
  DARK_ABYSS_ROUTE_ENCOUNTERS,
  DARK_ABYSS_ZONES,
  getNearestDarkAbyssZone,
  isDarkAbyssWalkable,
} from './darkAbyssData';

test('every playable class has at least 10 active skills covering unique hotbar slots 0..9', () => {
  for (const cls of CLASS_LIST) {
    const actives = SKILLS.filter((s) => s.classId === cls.id && !s.isPassive);
    assert.ok(
      actives.length >= 10,
      `Class ${cls.id} expected >= 10 active skills, got ${actives.length}`
    );
    const slots = new Set(actives.map((s) => s.hotbarSlot));
    for (let i = 0; i < 10; i++) {
      assert.ok(slots.has(i as 0), `Class ${cls.id} missing hotbarSlot ${i}`);
    }
  }
});

test('skill tree enforces multi-tier prerequisites and max rank', () => {
  const initial: Record<string, number> = {};
  const blocked = canAllocateSkill('barbarian', 'barb_mastery', initial, 4);
  assert.equal(blocked.ok, false);

  // Tier 0 -> Tier 1 -> Tier 2 passive
  const step1 = allocateSkill('barbarian', 'barb_cleave', initial, 4);
  assert.equal(step1.upgraded, true);
  assert.equal(step1.availablePoints, 3);
  assert.equal(step1.skillRanks['barb_cleave'], 1);

  const step2 = allocateSkill(
    'barbarian',
    'barb_execute_slam',
    step1.skillRanks,
    step1.availablePoints
  );
  assert.equal(step2.upgraded, true);
  assert.equal(step2.availablePoints, 2);

  const unlocked = canAllocateSkill(
    'barbarian',
    'barb_mastery',
    step2.skillRanks,
    step2.availablePoints
  );
  assert.equal(unlocked.ok, true);
});

test('PoE2 support gems toggle cleanly with max-2 socket limit and modify skill output', () => {
  const skill = SKILLS.find((s) => s.id === 'sorc_fireball')!;
  let sockets = toggleSupportGem({}, skill.id, 'multishot');
  assert.deepEqual(sockets[skill.id], ['multishot']);

  sockets = toggleSupportGem(sockets, skill.id, 'ignite');
  assert.deepEqual(sockets[skill.id], ['multishot', 'ignite']);

  // Adding a 3rd gem replaces the oldest socket (max 2)
  sockets = toggleSupportGem(sockets, skill.id, 'aoe');
  assert.deepEqual(sockets[skill.id], ['ignite', 'aoe']);

  // Toggling an already socketed gem removes it
  sockets = toggleSupportGem(sockets, skill.id, 'ignite');
  assert.deepEqual(sockets[skill.id], ['aoe']);

  const base = computeEffectiveSkillParams(skill, 1, []);
  const linked = computeEffectiveSkillParams(skill, 1, ['multishot', 'ignite']);
  assert.equal(linked.extraProjectiles, 2);
  assert.ok(linked.damageMult > base.damageMult);
  assert.ok(linked.manaCost > base.manaCost);
  assert.ok(linked.ailments.includes('ignite'));
});

test('shock ailment and heavy-stun stagger stack burst damage bonus cleanly', () => {
  assert.equal(computeAilmentDamageBonus([], false), 1.0);
  assert.ok(Math.abs(computeAilmentDamageBonus(['shock'], false) - 1.3) < 0.001);
  assert.ok(Math.abs(computeAilmentDamageBonus([], true) - 1.35) < 0.001);
  assert.ok(
    Math.abs(computeAilmentDamageBonus(['shock', 'ignite'], true) - 1.755) < 0.001
  );
});

test('set gear activates 2-piece and 4-piece bonuses in computed hero stats', () => {
  const ikWeapon = SET_ITEMS.find((i) => i.id === 'set_ik_weapon')!;
  const ikHelm = SET_ITEMS.find((i) => i.id === 'set_ik_helm')!;
  const ikArmor = SET_ITEMS.find((i) => i.id === 'set_ik_armor')!;
  const ikOff = SET_ITEMS.find((i) => i.id === 'set_ik_offhand')!;

  const baseStats = computeHeroStats('barbarian', 1, {}, {});
  const twoPcStats = computeHeroStats(
    'barbarian',
    1,
    { weapon: ikWeapon, helm: ikHelm },
    {}
  );
  assert.equal(twoPcStats.activeSets[0]?.equippedCount, 2);
  assert.equal(twoPcStats.activeSets[0]?.activeBonuses.length, 1);
  // 2pc gives +120 hp plus helm +75 hp = +195 hp
  assert.equal(twoPcStats.maxHp, baseStats.maxHp + 195);

  const fourPcStats = computeHeroStats(
    'barbarian',
    1,
    { weapon: ikWeapon, helm: ikHelm, armor: ikArmor, offhand: ikOff },
    {}
  );
  assert.equal(fourPcStats.activeSets[0]?.equippedCount, 4);
  assert.equal(fourPcStats.activeSets[0]?.activeBonuses.length, 2);
  assert.ok(fourPcStats.skillPower >= 47);
  assert.ok(fourPcStats.lifeSteal >= 14);
});

test('experience leveling grants skill points and carries remainder xp', () => {
  const req1 = xpRequiredForLevel(1);
  const res = applyExperience(1, 0, 1, req1 + 35);
  assert.equal(res.level, 2);
  assert.equal(res.xp, 35);
  assert.equal(res.skillPoints, 3);
  assert.equal(res.leveledUp, true);
});

test('combat damage applies armor mitigation and critical strike multiplier', () => {
  const noCrit = calculateDamage({
    minDamage: 100,
    maxDamage: 100,
    critChance: 0,
    skillMultiplier: 1.5,
    skillPowerPct: 0,
    targetArmor: 0,
    rng: () => 0.5,
  });
  assert.equal(noCrit.isCrit, false);
  assert.equal(noCrit.damage, 150);

  const guaranteedCrit = calculateDamage({
    minDamage: 100,
    maxDamage: 100,
    critChance: 100,
    skillMultiplier: 1.0,
    skillPowerPct: 20,
    targetArmor: 0,
    rng: () => 0.1,
  });
  assert.equal(guaranteedCrit.isCrit, true);
  assert.equal(guaranteedCrit.damage, Math.round(100 * 1.2 * 1.75));
});

test('procedural dungeon layout guarantees walkable connectivity to boss and shrines', () => {
  for (let tier = 1; tier <= 5; tier++) {
    const grid = generateDungeonLayout(tier, tier * 997);
    assert.equal(verifyDungeonConnectivity(grid), true);
    assert.ok(grid.enemySpawns.length >= 12);
    assert.equal(grid.shrines.length, 2);
  }
});

test('boss loot drops produce high-tier rare, unique, or set equipment', () => {
  const rng = createSeededRng(42);
  const drops = Array.from({ length: 12 }, () =>
    generateLootDrop({
      level: 5,
      source: 'boss',
      classId: 'sorceress',
      dungeonTier: 2,
      rng,
    })
  );
  for (const d of drops) {
    assert.ok(['rare', 'unique', 'set'].includes(d.rarity));
    assert.ok(d.valueGold > 0);
  }
});

test('MMORPG market purchase, player listing, and camp direct trade update balances cleanly', () => {
  const listings = createInitialMarketListings();
  const target = listings[0];

  const poorAttempt = executeMarketPurchase({
    gold: 100,
    inventory: [],
    listings,
    listingId: target.id,
  });
  assert.equal(poorAttempt.ok, false);

  const buyOk = executeMarketPurchase({
    gold: 2000,
    inventory: [],
    listings,
    listingId: target.id,
  });
  assert.equal(buyOk.ok, true);
  assert.equal(buyOk.gold, 2000 - target.priceGold);
  assert.equal(buyOk.inventory.length, 1);
  assert.equal(buyOk.listings.length, listings.length - 1);

  const listOk = createPlayerMarketListing({
    inventory: buyOk.inventory,
    listings: buyOk.listings,
    itemId: buyOk.inventory[0].id,
    priceGold: 700,
    sellerName: '测试勇者',
  });
  assert.equal(listOk.ok, true);
  assert.equal(listOk.inventory.length, 0);
  assert.equal(listOk.listings[0].isPlayerListing, true);

  const offers = createInitialCampTradeOffers();
  const tradeOk = executeCampDirectTrade({
    gold: 1000,
    inventory: [],
    offers,
    offerId: offers[0].id,
  });
  assert.equal(tradeOk.ok, true);
  assert.equal(tradeOk.gold, 1000 - offers[0].askGold);
  assert.equal(tradeOk.inventory.length, 1);
  assert.equal(tradeOk.offers[0].completed, true);
});

test('pinnacle 3D skeletal bosses define demonfire and crab_rigged with 4 unique skills each', () => {
  assert.equal(PINNACLE_BOSSES.length, 2);
  const demon = PINNACLE_BOSSES.find((b) => b.id === 'boss_demonfire');
  const crab = PINNACLE_BOSSES.find((b) => b.id === 'boss_abyssal_crab');
  assert.ok(demon, 'boss_demonfire must be registered');
  assert.ok(crab, 'boss_abyssal_crab must be registered');

  for (const boss of [demon, crab]) {
    assert.equal(boss.abilities.length, 4);
    assert.equal(boss.skillsMeta?.length, 4);
    assert.equal(boss.boneCount, 22);
    assert.ok(boss.modelUrl?.startsWith('/models/'));
    for (const sk of boss.skillsMeta ?? []) {
      assert.ok(boss.abilities.includes(sk.id));
    }
  }
});

test('all 6 rigged boss GLB assets contain valid glTF 2.0 skins with JOINTS_0 and WEIGHTS_0', () => {
  const glbSpecs = [
    { file: 'public/models/hell_demon_rigged.glb', minBones: 22 },
    { file: 'public/models/crab_rigged.glb', minBones: 22 },
    { file: 'public/models/chaos_dragon_rigged.glb', minBones: 26 },
    { file: 'public/models/abyss_mother_rigged.glb', minBones: 26 },
    { file: 'public/models/crypt_king_rigged.glb', minBones: 24 },
    { file: 'public/models/fallen_lord_rigged.glb', minBones: 26 },
  ];

  for (const spec of glbSpecs) {
    const filePath = path.join(process.cwd(), spec.file);
    assert.ok(fs.existsSync(filePath), `Missing rigged GLB file: ${filePath}`);
    const buf = fs.readFileSync(filePath);
    assert.equal(buf.readUInt32LE(0), 0x46546c67, 'Invalid glTF magic header');
    assert.equal(buf.readUInt32LE(4), 2, 'Expected glTF 2.0 version');
    const jsonChunkLen = buf.readUInt32LE(12);
    const jsonChunkType = buf.readUInt32LE(16);
    assert.equal(jsonChunkType, 0x4e4f534a, 'First chunk must be JSON');
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonChunkLen).toString('utf8'));

    assert.ok(Array.isArray(gltf.skins) && gltf.skins.length >= 1, `${filePath} must have a skin`);
    assert.ok(
      gltf.skins[0].joints.length >= spec.minBones,
      `${filePath} expected >= ${spec.minBones} joints, got ${gltf.skins[0].joints.length}`
    );
    assert.ok(
      typeof gltf.skins[0].inverseBindMatrices === 'number',
      `${filePath} skin must include inverseBindMatrices`
    );

    const prim = gltf.meshes?.[0]?.primitives?.[0];
    assert.ok(prim?.attributes?.JOINTS_0 !== undefined, `${filePath} missing JOINTS_0`);
    assert.ok(prim?.attributes?.WEIGHTS_0 !== undefined, `${filePath} missing WEIGHTS_0`);
  }
});

test('playable Barbarian hero GLB contains valid glTF 2.0 21-bone skin and all 7 embedded animations', () => {
  const filePath = path.join(process.cwd(), 'public/models/barbarian_hero.glb');
  assert.ok(fs.existsSync(filePath), `Missing Barbarian hero GLB file: ${filePath}`);
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, 'Invalid glTF magic header');
  assert.equal(buf.readUInt32LE(4), 2, 'Expected glTF 2.0 version');
  const jsonChunkLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, 'First chunk must be JSON');
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonChunkLen).toString('utf8'));

  assert.ok(Array.isArray(gltf.skins) && gltf.skins.length >= 1, 'Barbarian hero must have a skin');
  assert.equal(gltf.skins[0].joints.length, 21, 'Expected 21 humanoid bones on Barbarian hero');
  const prim = gltf.meshes?.[0]?.primitives?.[0];
  assert.ok(prim?.attributes?.JOINTS_0 !== undefined, 'Barbarian hero missing JOINTS_0');
  assert.ok(prim?.attributes?.WEIGHTS_0 !== undefined, 'Barbarian hero missing WEIGHTS_0');

  const animNames = new Set((gltf.animations ?? []).map((a: { name?: string }) => a.name));
  for (const required of ['idle', 'slash', 'jump', 'roll', 'hit', 'charge', 'heavy_attack']) {
    assert.ok(animNames.has(required), `Barbarian hero GLB missing animation clip: ${required}`);
  }
});

test('Dark Abyss 8-Hell dungeon defines all 8 Bosses, 6 rigged GLB bosses, doubled arenas, and 4x map span', () => {
  assert.equal(DARK_ABYSS_ZONES.length, 8);
  assert.ok(
    fs.existsSync(path.join(process.cwd(), 'public', DARK_ABYSS_MAP_IMAGE)),
    'Overview map reference image must exist in public/'
  );

  const seenOrders = new Set<number>();
  const seenBossIds = new Set<string>();
  let riggedGlbBossCount = 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

  for (const z of DARK_ABYSS_ZONES) {
    assert.ok(z.order >= 1 && z.order <= 8);
    assert.equal(seenOrders.has(z.order), false);
    seenOrders.add(z.order);

    assert.equal(seenBossIds.has(z.boss.id), false);
    seenBossIds.add(z.boss.id);
    assert.equal(z.boss.abilities.length, 4);
    assert.equal(z.boss.skillsMeta?.length, 4);
    assert.ok(z.traits.length > 0);
    // Doubled Boss arena floor area (>= 21m radius vs original 14.5-15.5m)
    assert.ok(z.radius >= 21.0, `Zone ${z.order} radius expected >= 21m, got ${z.radius}`);

    minX = Math.min(minX, z.center.x);
    maxX = Math.max(maxX, z.center.x);
    minZ = Math.min(minZ, z.center.z);
    maxZ = Math.max(maxZ, z.center.z);

    if (z.boss.modelUrl) {
      riggedGlbBossCount++;
      assert.ok(
        fs.existsSync(path.join(process.cwd(), 'public', z.boss.modelUrl)),
        `Missing boss GLB: ${z.boss.modelUrl}`
      );
    }
    if (z.referenceImage) {
      assert.ok(
        fs.existsSync(path.join(process.cwd(), 'public', z.referenceImage)),
        `Missing reference image: ${z.referenceImage}`
      );
    }
  }

  assert.equal(riggedGlbBossCount, 6, 'Expected 6 rigged GLB bosses in Dark Abyss');
  // Expanded another 4x area (16x original => 2x additional linear span across X and Z)
  assert.ok(maxX - minX >= 440, `Expected 16x-area X span >= 440, got ${maxX - minX}`);
  assert.ok(maxZ - minZ >= 320, `Expected 16x-area Z span >= 320, got ${maxZ - minZ}`);
});

test('Dark Abyss walkability covers all 8 sanctums, 10 landmarks, 21 widened bridges, and 22 route mob packs', () => {
  for (const z of DARK_ABYSS_ZONES) {
    assert.equal(isDarkAbyssWalkable(z.center.x, z.center.z), true, `Zone ${z.order} center walkable`);
    assert.equal(isDarkAbyssWalkable(z.playerSpawn.x, z.playerSpawn.z), true, `Zone ${z.order} spawn walkable`);
    assert.equal(isDarkAbyssWalkable(z.bossPos.x, z.bossPos.z), true, `Zone ${z.order} bossPos walkable`);
    assert.equal(getNearestDarkAbyssZone(z.center.x, z.center.z).order, z.order);
  }
  assert.ok(DARK_ABYSS_LANDMARKS.length >= 10, 'Expected >= 10 landmarks & route bastions');
  for (const pad of DARK_ABYSS_LANDMARKS) {
    assert.equal(isDarkAbyssWalkable(pad.center.x, pad.center.z), true, `Landmark ${pad.id} walkable`);
  }
  assert.ok(DARK_ABYSS_BRIDGES.length >= 20, 'Expected >= 20 multi-segment connecting bridges');
  for (const b of DARK_ABYSS_BRIDGES) {
    assert.ok(b.width >= 8.4, `Expected widened co-op bridge width >= 8.4m on ${b.id}, got ${b.width}`);
    const mx = (b.from.x + b.to.x) * 0.5;
    const mz = (b.from.z + b.to.z) * 0.5;
    assert.equal(isDarkAbyssWalkable(mx, mz), true, `Bridge ${b.id} midpoint walkable`);
  }

  // Every route monster pack between Bosses must sit on valid walkable bridge/bastion stone!
  assert.ok(DARK_ABYSS_ROUTE_ENCOUNTERS.length >= 20, 'Expected >= 20 route monster packs');
  let totalRouteMobs = 0;
  for (const enc of DARK_ABYSS_ROUTE_ENCOUNTERS) {
    assert.equal(isDarkAbyssWalkable(enc.x, enc.z), true, `Route encounter ${enc.id} anchor walkable`);
    for (const m of enc.members) {
      totalRouteMobs++;
      assert.equal(
        isDarkAbyssWalkable(enc.x + m.dx, enc.z + m.dz),
        true,
        `Route mob in ${enc.id} (${enc.x + m.dx}, ${enc.z + m.dz}) must be walkable`
      );
    }
  }
  assert.ok(totalRouteMobs >= 64, `Expected >= 64 route monsters, got ${totalRouteMobs}`);

  // Open molten lava chasm voids must remain unwalkable
  assert.equal(isDarkAbyssWalkable(96, 76), false);
  assert.equal(isDarkAbyssWalkable(-290, -190), false);
  assert.equal(isDarkAbyssWalkable(290, 210), false);
});

test('all Act, Pinnacle, and Dark Abyss Bosses are scaled 10x HP and 2x Attack for 4-player co-op', () => {
  assert.equal(ACTS[0].boss.hp, 8200);
  assert.equal(ACTS[0].boss.damage, 48);
  assert.equal(ACTS[3].boss.hp, 32000);
  assert.equal(ACTS[3].boss.damage, 112);

  assert.equal(PINNACLE_BOSSES[0].hp, 26000);
  assert.equal(PINNACLE_BOSSES[0].damage, 84);
  assert.equal(PINNACLE_BOSSES[1].hp, 29000);
  assert.equal(PINNACLE_BOSSES[1].damage, 90);

  for (const z of DARK_ABYSS_ZONES) {
    assert.ok(z.boss.hp >= 29000, `Dark Abyss boss ${z.boss.id} expected 10x HP >= 29000, got ${z.boss.hp}`);
    assert.ok(z.boss.damage >= 84, `Dark Abyss boss ${z.boss.id} expected 2x ATK >= 84, got ${z.boss.damage}`);
  }
});

test('CoopRoomManager enforces strict 4-player room cap, host failover, shared Boss HP, and scene sync', () => {
  const mgr = new CoopRoomManager();
  assert.equal(MAX_PLAYERS_PER_ROOM, 4);

  const baseScene = {
    mode: 'dark_abyss' as const,
    actIndex: 0,
    dungeonTier: 1,
    abyssZoneOrder: 1,
    pinnacleBossId: 'boss_demonfire',
  };

  for (let i = 1; i <= 4; i++) {
    const res = mgr.joinRoom({
      playerId: `p${i}`,
      roomId: 'RAID4',
      playerName: `勇者${i}`,
      classId: i % 2 === 0 ? 'sorceress' : 'barbarian',
      level: 5,
      hp: 300,
      maxHp: 300,
      x: 192 + i * 2,
      z: 168,
      yaw: 0,
      zoneName: '黑暗深渊 · I 机械古城',
      scene: baseScene,
    });
    assert.equal(res.ok, true);
  }
  assert.equal(mgr.listRooms()[0]?.playerCount, 4);

  // 5th player must be rejected with ROOM_FULL
  const fifth = mgr.joinRoom({
    playerId: 'p5',
    roomId: 'RAID4',
    playerName: '第五人',
    classId: 'paladin',
    level: 5,
    hp: 300,
    maxHp: 300,
    x: 192,
    z: 168,
    yaw: 0,
    zoneName: '黑暗深渊 · I 机械古城',
    scene: baseScene,
  });
  assert.equal(fifth.ok, false);
  if (!fifth.ok) assert.equal(fifth.code, 'ROOM_FULL');

  // Shared server-authoritative Boss HP reconciliation across players
  const hit1 = mgr.applyEntityDamage('p1', {
    syncKey: 'boss:abyss_boss_1_chaos_dragon',
    damage: 12000,
    maxHp: 36000,
    isBoss: true,
    isCrit: false,
    x: 189,
    z: 164,
    abyssZoneOrder: 1,
  });
  assert.ok(hit1);
  assert.equal(hit1.update.hp, 24000);
  assert.equal(hit1.update.killed, false);

  const hit2 = mgr.applyEntityDamage('p2', {
    syncKey: 'boss:abyss_boss_1_chaos_dragon',
    damage: 25000,
    maxHp: 36000,
    isBoss: true,
    isCrit: true,
    x: 189,
    z: 164,
    abyssZoneOrder: 1,
  });
  assert.ok(hit2);
  assert.equal(hit2.update.hp, 0);
  assert.equal(hit2.update.killed, true);

  // Overkill after boss is dead must be ignored
  const hit3 = mgr.applyEntityDamage('p3', {
    syncKey: 'boss:abyss_boss_1_chaos_dragon',
    damage: 500,
    maxHp: 36000,
    isBoss: true,
    isCrit: false,
    x: 189,
    z: 164,
  });
  assert.equal(hit3, null);

  // Host failover when p1 disconnects
  const left1 = mgr.leaveRoom('p1');
  assert.ok(left1);
  assert.equal(left1.hostId, 'p2');
  assert.equal(mgr.listRooms()[0]?.playerCount, 3);

  // Intra-Dark-Abyss travel preserves 8-hell Boss progress
  const intra = mgr.changeScene('p2', { ...baseScene, abyssZoneOrder: 5 });
  assert.ok(intra);
  assert.equal(mgr.getRoom('RAID4')?.entities.size, 1);

  // Cross-mode scene change resets shared entity pool
  const cross = mgr.changeScene('p2', { ...baseScene, mode: 'dungeon', dungeonTier: 2 });
  assert.ok(cross);
  assert.equal(mgr.getRoom('RAID4')?.entities.size, 0);

  // Party chat trims empty & stores real messages
  assert.equal(mgr.sendChat('p2', '   '), null);
  const chat = mgr.sendChat('p2', '集火终焉混沌之龙！');
  assert.ok(chat);
  assert.equal(chat.message.text, '集火终焉混沌之龙！');
});

test('CoopRoomManager scales monster/boss HP dynamically (2p=1.5x, 3p=2x, 4p=3x) and syncs host world entities & actions', () => {
  assert.equal(getPartyScalingMultiplier(1), 1.0);
  assert.equal(getPartyScalingMultiplier(2), 1.5);
  assert.equal(getPartyScalingMultiplier(3), 2.0);
  assert.equal(getPartyScalingMultiplier(4), 3.0);
  assert.equal(getPartyScalingMultiplier(6), 3.0);

  const mgr = new CoopRoomManager();
  const baseScene = {
    mode: 'dark_abyss' as const,
    actIndex: 0,
    dungeonTier: 1,
    abyssZoneOrder: 1,
    pinnacleBossId: 'boss_demonfire',
  };

  const joinHelper = (id: string, x: number) =>
    mgr.joinRoom({
      playerId: id,
      roomId: 'SCALE4',
      playerName: id,
      classId: 'barbarian',
      level: 8,
      hp: 400,
      maxHp: 400,
      x,
      z: 168,
      yaw: 0,
      zoneName: '黑暗深渊 · I 机械古城',
      scene: baseScene,
    });

  // 1 player (host) joins and publishes Boss at 50% HP (18000 / 36000)
  const j1 = joinHelper('h1', 190);
  assert.equal(j1.ok, true);
  if (j1.ok) assert.equal(j1.room.partyScale, 1.0);

  const initSync = mgr.syncWorldEntities('h1', {
    stageKills: 0,
    bossSpawned: true,
    entities: [
      {
        syncKey: 'boss:abyss_boss_1_chaos_dragon',
        x: 185,
        z: 160,
        yaw: 1.2,
        arcY: 0,
        hp: 18000,
        maxHp: 36000,
        baseMaxHp: 36000,
        killed: false,
        isBoss: true,
        isElite: true,
        bossId: 'abyss_boss_1_chaos_dragon',
        abyssZoneOrder: 1,
        animState: 'walk',
        stunned: false,
      },
      {
        syncKey: 'guard:1:0',
        x: 188,
        z: 162,
        yaw: 0.4,
        hp: 980,
        maxHp: 980,
        baseMaxHp: 980,
        killed: false,
        isBoss: false,
        isElite: true,
        archetype: 'charger',
        animState: 'idle',
        stunned: false,
      },
    ],
  });
  assert.ok(initSync);
  assert.equal(initSync.entities.length, 2);

  // Non-host cannot overwrite world:sync or relay enemy:action
  const j2 = joinHelper('c2', 194);
  assert.equal(j2.ok, true);
  if (j2.ok) {
    assert.equal(j2.room.partyScale, 1.5);
    const boss2 = j2.room.entities.get('boss:abyss_boss_1_chaos_dragon');
    assert.equal(boss2?.maxHp, 54000);
    assert.equal(boss2?.hp, 27000); // 50% HP preserved cleanly
  }
  assert.equal(
    mgr.syncWorldEntities('c2', { entities: [] }),
    null
  );
  assert.equal(
    mgr.recordEnemyAction('c2', {
      syncKey: 'boss:abyss_boss_1_chaos_dragon',
      action: 'windup',
      windupKind: 'chaos_breath',
      duration: 0.72,
      x: 185,
      z: 160,
      dirX: 0,
      dirZ: 1,
      targetX: 190,
      targetZ: 168,
      damage: 100,
    }),
    null
  );

  // 3rd player -> 2.0x scaling (Boss maxHp = 72000, hp = 36000)
  const j3 = joinHelper('c3', 196);
  assert.equal(j3.ok, true);
  if (j3.ok) {
    assert.equal(j3.room.partyScale, 2.0);
    const boss3 = j3.room.entities.get('boss:abyss_boss_1_chaos_dragon');
    assert.equal(boss3?.maxHp, 72000);
    assert.equal(boss3?.hp, 36000);
  }

  // 4th player -> 3.0x scaling (Boss maxHp = 108000, hp = 54000)
  const j4 = joinHelper('c4', 198);
  assert.equal(j4.ok, true);
  if (j4.ok) {
    assert.equal(j4.room.partyScale, 3.0);
    const boss4 = j4.room.entities.get('boss:abyss_boss_1_chaos_dragon');
    assert.equal(boss4?.maxHp, 108000);
    assert.equal(boss4?.hp, 54000);
  }

  // Host relays enemy:action cleanly
  const actRelay = mgr.recordEnemyAction('h1', {
    syncKey: 'boss:abyss_boss_1_chaos_dragon',
    action: 'windup',
    windupKind: 'chaos_breath',
    duration: 0.72,
    x: 185,
    z: 160,
    dirX: 0,
    dirZ: 1,
    targetX: 194,
    targetZ: 168,
    damage: 342,
  });
  assert.ok(actRelay);
  assert.equal(actRelay.payload.windupKind, 'chaos_breath');

  // Player leaves (4 -> 3): scales back down to 2.0x while preserving 50% HP
  const left = mgr.leaveRoom('c4');
  assert.ok(left);
  assert.equal(left.partyScale, 2.0);
  const bossAfterLeave = left.entities.find((e) => e.syncKey === 'boss:abyss_boss_1_chaos_dragon');
  assert.equal(bossAfterLeave?.maxHp, 72000);
  assert.equal(bossAfterLeave?.hp, 36000);
});


