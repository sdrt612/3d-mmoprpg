import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  ACTS,
  CLASSES,
  HOTBAR_KEY_LABELS,
  PINNACLE_BOSSES,
  RARITY_META,
  SKILLS,
} from './data';
import {
  calculateDamage,
  computeAilmentDamageBonus,
  computeEffectiveSkillParams,
  computeHeroStats,
  generateDungeonLayout,
  generateLootDrop,
  xpRequiredForLevel,
} from './rules';
import {
  buildAlliedSkeletonModel,
  buildAncestralTotem,
  buildBarrelCluster,
  buildBossModel,
  buildEnemyModel,
  buildGnarledTree,
  buildGothicLandmark,
  buildHeroModel,
  buildIronBrazier,
  buildLootDropMesh,
  buildPortalPad,
  buildSanctuaryBonfire,
  buildStoneSarcophagus,
  type CharacterRig,
} from './models';
import {
  createBiomeTextures,
  createContactShadowTexture,
  createRuneCircleTexture,
} from './textures';
import { ArpgVfxManager, createVolumetricOrbMesh } from './vfx';
import {
  instantiateGlbBoss,
  type BossAnimState,
  type QuadrupedBossAnimator,
} from './glbBosses';
import {
  instantiateBarbarianHero,
  preloadBarbarianHero,
  type GlbHeroAnimator,
} from './glbHero';
import {
  DARK_ABYSS_LANDMARKS,
  DARK_ABYSS_ROUTE_ENCOUNTERS,
  DARK_ABYSS_ZONES,
  getNearestDarkAbyssZone,
  isDarkAbyssWalkable,
} from './darkAbyssData';
import {
  buildDarkAbyssWorld,
  type DarkAbyssWorldHandle,
} from './darkAbyssWorld';
import {
  buildAbyssBossRig,
  type AbyssBossAnimState,
  type AbyssBossRigHandle,
} from './darkAbyssBosses';
import { GothicAudioEngine } from './audio';
import type {
  ActiveSkillHudSlot,
  AilmentType,
  BossAbilityId,
  BossDefinition,
  ClassId,
  ComputedHeroStats,
  DamageNumberEvent,
  DungeonTileGrid,
  EnemyArchetypeId,
  EquipmentItem,
  GameScreenState,
  HeroSaveState,
  MinimapEntity,
  RuntimeHudSnapshot,
  SkillDefinition,
} from './types';
import type {
  CoopDamageBroadcast,
  CoopEnemyActionPayload,
  CoopEnemyAnimState,
  CoopEnemySyncInput,
  CoopEntityState,
  CoopPlayerState,
  CoopSceneState,
  CoopSkillCastPayload,
} from './coopProtocol';

interface RemoteHeroActor {
  id: string;
  name: string;
  classId: ClassId;
  colorHex: string;
  rig: CharacterRig;
  ring: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTex: THREE.CanvasTexture;
  lastLabelKey: string;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  targetYaw: number;
  hp: number;
  maxHp: number;
  level: number;
  anim: CoopPlayerState['anim'];
  alive: boolean;
  walkPhase: number;
  glbAnimator?: GlbHeroAnimator;
  lastGlbAnim?: CoopPlayerState['anim'];
}

interface ActiveEnemy {
  id: number;
  syncKey?: string;
  archetype: EnemyArchetypeId;
  name: string;
  isElite: boolean;
  isBoss: boolean;
  bossDef?: BossDefinition;
  mesh: THREE.Group;
  body: THREE.Group;
  flashMats: THREE.MeshStandardMaterial[];
  glbAnimator?: QuadrupedBossAnimator;
  glbLoading?: boolean;
  abyssRig?: AbyssBossRigHandle;
  abyssZoneOrder?: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  stagger: number;
  maxStagger: number;
  stunTimer: number;
  damage: number;
  baseDamage: number;
  armor: number;
  speed: number;
  attackCooldown: number;
  windupTimer: number;
  windupDuration: number;
  windupKind: 'melee' | 'charge' | 'nova' | 'volley' | 'none' | BossAbilityId;
  telegraphMesh?: THREE.Mesh;
  chargeDirX: number;
  chargeDirZ: number;
  chargeTime: number;
  hitFlashTimer: number;
  ailments: Partial<Record<AilmentType, number>>;
  ailmentTickTimer: number;
  koTimer: number;
  radius: number;
  // Rigged GLB boss skill runtime state
  castAnimTimer: number;
  castAnimState: BossAnimState;
  targetX: number;
  targetZ: number;
  leapTimer: number;
  leapDuration: number;
  leapStartX: number;
  leapStartZ: number;
  breathTimer: number;
  breathTickTimer: number;
  breathBaseYaw: number;
  abilityIndex: number;
  // Multiplayer shared-world interpolation state (non-host clients)
  netTargetX: number;
  netTargetZ: number;
  netTargetYaw: number;
  netArcY: number;
  netAnimState: CoopEnemyAnimState;
}

interface ActiveProjectile {
  mesh: THREE.Object3D;
  shaderMat?: THREE.ShaderMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  fromPlayer: boolean;
  damage: number;
  isCrit: boolean;
  radius: number;
  life: number;
  pierce: boolean;
  hitIds: Set<number>;
  aoeOnHit: number;
  ailments: AilmentType[];
  staggerPower: number;
  colorHex: number;
  zapInterval?: number;
  zapTimer?: number;
  spawnFireOnHit?: boolean;
}

interface OrbitingHammer {
  mesh: THREE.Object3D;
  angle: number;
  radius: number;
  life: number;
  damage: number;
  isCrit: boolean;
  ailments: AilmentType[];
  staggerPower: number;
  hitCooldown: Map<number, number>;
}

interface AlliedSkeleton {
  mesh: THREE.Group;
  x: number;
  z: number;
  life: number;
  attackCd: number;
  damage: number;
}

interface ActiveTotem {
  mesh: THREE.Group;
  x: number;
  z: number;
  life: number;
  pulseTimer: number;
  radius: number;
  damageMult: number;
  colorHex: number;
  ailments: AilmentType[];
}

interface GroundLoot {
  id: string;
  item: EquipmentItem;
  mesh: THREE.Group;
  x: number;
  z: number;
  age: number;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface ShrineEntity {
  x: number;
  z: number;
  used: boolean;
  mesh: THREE.Group;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: RuntimeHudSnapshot) => void;
  onDamageNumber: (evt: DamageNumberEvent) => void;
  onLootPickedUp: (item: EquipmentItem) => void;
  onGoldGained: (amount: number) => void;
  onXpGained: (amount: number) => void;
  onPotionUsed: (kind: 'hp' | 'mana') => void;
  onActBossDefeated: (actIndex: number, bossId: string) => void;
  onDungeonCleared: (tier: number) => void;
  onGameStateChange: (state: GameScreenState) => void;
  onLocalPlayerState?: (state: {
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
  }) => void;
  onLocalSkillCast?: (payload: {
    skillId: string;
    x: number;
    z: number;
    targetX: number;
    targetZ: number;
    accentColor: string;
    radius: number;
    kind: string;
  }) => void;
  onLocalEntityDamage?: (payload: {
    syncKey: string;
    damage: number;
    maxHp: number;
    baseMaxHp?: number;
    isBoss: boolean;
    isCrit: boolean;
    x: number;
    z: number;
    abyssZoneOrder?: number;
  }) => void;
  onLocalWorldSync?: (payload: {
    stageKills: number;
    bossSpawned: boolean;
    entities: CoopEnemySyncInput[];
  }) => void;
  onLocalEnemyAction?: (payload: CoopEnemyActionPayload) => void;
}

const PARTICLE_POOL_SIZE = 280;
const DODGE_COOLDOWN_TOTAL = 1.35;
const DODGE_DURATION = 0.34;

// Reusable scratch math objects (zero GC in tick loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class SanctumArpgEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public audio = new GothicAudioEngine();

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private heroLight!: THREE.PointLight;
  private bonfireLight!: THREE.PointLight;

  private shadowTex!: THREE.CanvasTexture;
  private worldGroup = new THREE.Group();
  private entityGroup = new THREE.Group();
  private remoteGroup = new THREE.Group();
  private vfxGroup = new THREE.Group();
  private vfx!: ArpgVfxManager;
  private remoteHeroes = new Map<string, RemoteHeroActor>();
  private coopConnected = false;
  private coopIsHost = false;
  private coopPartyScale = 1.0;
  private coopWorldSyncAccum = 0;
  private coopSummonSeq = 0;
  private coopStateEmitAccum = 0;
  private lastHeroX = 0;
  private lastHeroZ = 8;
  private lastZoneLabel = '第一幕 · 堕落修道院';

  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Game & Hero state
  private saveState: HeroSaveState;
  private heroStats: ComputedHeroStats;
  private screenState: GameScreenState = 'title';
  private mode: 'campaign' | 'dungeon' | 'boss_arena' | 'dark_abyss' = 'campaign';
  private currentPinnacleBossId = 'boss_demonfire';
  private abyssWorldHandle: DarkAbyssWorldHandle | null = null;
  private abyssDefeatedOrders = new Set<number>();
  private abyssLastZoneOrder = 1;
  private sceneGen = 0;
  private actIndex = 0;
  private dungeonTier = 1;
  private dungeonGrid: DungeonTileGrid | null = null;
  private dungeonWalls: { x: number; z: number; size: number }[] = [];
  private worldRadius = 56;

  // Hero spatial & PoE2 combat runtime
  private heroRig!: CharacterRig;
  private heroGlbAnimator: GlbHeroAnimator | null = null;
  private heroRigGen = 0;
  private heroX = 0;
  private heroZ = 8;
  private heroYaw = Math.PI;
  private heroHp = 200;
  private heroMana = 100;
  private heroAttackCd = 0;
  private heroSwingAnim = 0;
  private heroWalkPhase = 0;
  private heroHitFlash = 0;
  private heroInvuln = 0;
  private moveTarget: { x: number; z: number } | null = null;
  private skillCooldowns: Record<string, number> = {};
  private whirlwindTimer = 0;
  private boneStormTimer = 0;
  private heroFuryBuffTimer = 0;

  // PoE2 Dodge Roll state
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = -1;
  private dodgeAfterimageTimer = 0;

  // Encounter state
  private enemies: ActiveEnemy[] = [];
  private nextEnemyId = 1;
  private projectiles: ActiveProjectile[] = [];
  private hammers: OrbitingHammer[] = [];
  private skeletons: AlliedSkeleton[] = [];
  private totems: ActiveTotem[] = [];
  private groundLoot: GroundLoot[] = [];
  private shrines: ShrineEntity[] = [];
  private campNpcs: { mesh: THREE.Group; baseX: number; baseZ: number; phase: number }[] = [];
  private animatedFlames: THREE.Object3D[] = [];

  private stageKills = 0;
  private stageKillGoal = 10;
  private bossSpawned = false;
  private runTimeSec = 0;
  private comboCount = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private highTierLootThisRun = 0;
  private runOutcome: RuntimeHudSnapshot['runOutcome'] = null;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private dmgSeq = 1;

  // Camera & Juice
  private camPos = new THREE.Vector3(0, 14, 20);
  private camLook = new THREE.Vector3(0, 1, 0);
  private titleOrbitAngle = 0.14;
  private hitstopTimer = 0;
  private shakeTrauma = 0;

  // Input state
  private keysHeld = new Set<string>();
  private keysJustPressed = new Set<string>();
  private mouseDown = false;
  private pointerClientX = 0;
  private pointerClientY = 0;
  private attackBufferTimer = 0;

  // Loop & Throttling
  private disposed = false;
  private frameId = 0;
  private lastTimeMs = 0;
  private hudEmitAccum = 0;
  private spawnAccum = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSave: HeroSaveState,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.saveState = initialSave;
    this.callbacks = callbacks;
    this.heroStats = computeHeroStats(
      initialSave.classId,
      initialSave.level,
      initialSave.equipped,
      initialSave.skillRanks
    );
    this.heroHp = this.heroStats.maxHp;
    this.heroMana = this.heroStats.maxMana;

    this.initRendererAndScene();
    this.vfx = new ArpgVfxManager(this.scene);
    this.initParticlePool();
    preloadBarbarianHero();
    this.rebuildHeroMesh();
    this.loadCampaignAct(0, false);
    this.bindEvents();

    // Render frame 0 immediately so Title Screen 3D Sanctuary showcase is crisp on first paint
    this.updateTitleScene(0.016);
    this.renderFrame();

    this.lastTimeMs = performance.now();
    this.emitHudSnapshot();
    this.scheduleNextFrame();
  }

  private renderFrame() {
    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private initRendererAndScene() {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x110c0f);
    this.scene.fog = new THREE.FogExp2(0x110c0f, 0.0165);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.56;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 420);
    this.camera.position.copy(this.camPos);

    this.hemiLight = new THREE.HemisphereLight(0x60769e, 0x261812, 0.56);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffb874, 1.62);
    this.keyLight.position.set(22, 34, 18);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // 2 capped dynamic unshadowed point lights
    this.heroLight = new THREE.PointLight(0xffaa56, 3.4, 20, 1.45);
    this.heroLight.position.set(0, 3.4, 6);
    this.scene.add(this.heroLight);

    this.bonfireLight = new THREE.PointLight(0xff631c, 6.8, 26, 1.35);
    this.bonfireLight.position.set(0, 2.3, 2.2);
    this.scene.add(this.bonfireLight);

    this.shadowTex = createContactShadowTexture();

    this.scene.add(this.worldGroup);
    this.scene.add(this.entityGroup);
    this.scene.add(this.remoteGroup);
    this.scene.add(this.vfxGroup);

    // Real-GPU selective UnrealBloomPass (skipped on software WebGL for crisp speed)
    if (!this.isSoftwareGl) {
      try {
        const composer = new EffectComposer(this.renderer);
        composer.addPass(new RenderPass(this.scene, this.camera));
        const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.55, 0.88);
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
        this.composer = composer;
      } catch {
        this.composer = null;
      }
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private initParticlePool() {
    const geo = new THREE.OctahedronGeometry(0.18, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(0xffaa44),
      });
      this.particleMesh.setMatrixAt(i, zeroMat);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffaa44));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.vfxGroup.add(this.particleMesh);
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed = 5.5,
    size = 1.0
  ) {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.45;
      slot.y = y + Math.random() * 0.45;
      slot.z = z + (Math.random() - 0.5) * 0.45;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = 2.1 + Math.random() * 4.5;
      slot.vz = Math.sin(angle) * spd;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.36;
      slot.size = size * (0.65 + Math.random() * 0.72);
      slot.color.setHex(colorHex);
    }
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private rebuildHeroMesh() {
    this.heroRigGen += 1;
    const rigGen = this.heroRigGen;
    if (this.heroGlbAnimator) {
      this.heroGlbAnimator.dispose();
      this.heroGlbAnimator = null;
    }
    if (this.heroRig) {
      this.entityGroup.remove(this.heroRig.root);
    }
    const nextRig = buildHeroModel(this.saveState.classId, this.shadowTex);
    this.heroRig = nextRig;
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    this.heroRig.root.rotation.y = this.heroYaw;
    this.entityGroup.add(this.heroRig.root);

    if (this.saveState.classId === 'barbarian') {
      instantiateBarbarianHero()
        .then((anim) => {
          if (this.disposed || rigGen !== this.heroRigGen || this.heroRig !== nextRig) {
            anim.dispose();
            return;
          }
          nextRig.body.visible = false;
          nextRig.root.add(anim.root);
          this.heroGlbAnimator = anim;
          anim.update(0.001);
        })
        .catch(() => {
          // Keep procedural Barbarian fallback rig if GLB fails to load
        });
    }
  }

  public syncSaveState(newSave: HeroSaveState, rebuildModelIfClassChanged = false) {
    const classChanged = newSave.classId !== this.saveState.classId;
    const prevMaxHp = this.heroStats.maxHp;
    this.saveState = newSave;
    this.heroStats = computeHeroStats(
      newSave.classId,
      newSave.level,
      newSave.equipped,
      newSave.skillRanks
    );
    if (this.heroStats.maxHp > prevMaxHp) {
      this.heroHp = Math.min(
        this.heroStats.maxHp,
        this.heroHp + (this.heroStats.maxHp - prevMaxHp)
      );
    } else {
      this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp);
    }
    this.heroMana = Math.min(this.heroStats.maxMana, this.heroMana);

    if (classChanged || rebuildModelIfClassChanged) {
      this.rebuildHeroMesh();
    }
    this.emitHudSnapshot();
  }

  public setScreenState(next: GameScreenState) {
    const prev = this.screenState;
    this.screenState = next;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }

    if (next === 'playing') {
      this.keysHeld.clear();
      this.keysJustPressed.clear();
      this.mouseDown = false;
      this.moveTarget = null;
      this.audio.startAmbient();
      this.audio.pauseAmbient(false);
      if (prev === 'title' && this.mode === 'campaign') {
        this.heroX = 0;
        this.heroZ = 8;
        this.heroYaw = Math.PI;
        this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
        this.heroRig.root.rotation.y = this.heroYaw;
        this.heroHp = this.heroStats.maxHp;
        this.heroMana = this.heroStats.maxMana;
        this.runOutcome = null;
        this.runTimeSec = 0;
      }
    } else if (next === 'paused' || next === 'gameover') {
      this.keysHeld.clear();
      this.mouseDown = false;
      this.audio.pauseAmbient(true);
    } else if (next === 'title') {
      this.keysHeld.clear();
      this.mouseDown = false;
      this.audio.pauseAmbient(true);
      this.loadCampaignAct(0, false);
    }

    this.callbacks.onGameStateChange(next);
    this.emitHudSnapshot();
  }

  public showToast(msg: string) {
    this.toastMessage = msg;
    this.toastTimer = 3.2;
    this.emitHudSnapshot();
  }

  public loadCampaignAct(actIdx: number, notify = true) {
    const act = ACTS[Math.max(0, Math.min(ACTS.length - 1, actIdx))];
    this.mode = 'campaign';
    this.actIndex = act.index;
    this.dungeonGrid = null;
    this.dungeonWalls = [];
    this.worldRadius = 56;
    this.stageKills = 0;
    this.stageKillGoal = act.killObjective;
    this.bossSpawned = false;
    this.runOutcome = null;
    this.runTimeSec = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.highTierLootThisRun = 0;
    this.clearCombatEntities();

    this.scene.background = new THREE.Color(act.skyColor);
    this.scene.fog = new THREE.FogExp2(act.fogColor, 0.015);
    this.keyLight.color.setHex(act.keyLightColor);
    this.hemiLight.color.setHex(act.hemiSkyColor);
    this.hemiLight.groundColor.setHex(act.hemiGroundColor);
    this.vfx.buildAtmosphere(act.biome);

    this.clearGroup(this.worldGroup);
    this.animatedFlames = [];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const tex = createBiomeTextures(act.biome, maxAniso);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.albedo,
        bumpMap: tex.bump,
        bumpScale: 0.3,
        roughnessMap: tex.roughness,
        roughness: 0.88,
        metalness: 0.06,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // Central Sanctuary Campfire at (0, 0, 2.2)
    const bonfire = buildSanctuaryBonfire();
    bonfire.group.position.set(0, 0, 2.2);
    this.worldGroup.add(bonfire.group);
    this.animatedFlames.push(bonfire.flame);
    this.bonfireLight.position.set(0, 2.3, 2.2);
    this.bonfireLight.visible = true;

    // Town Waypoint Portal Pad on left of Sanctuary Camp
    const runeTex = createRuneCircleTexture('#5bb4ff');
    const portal = buildPortalPad(runeTex, 0x4ca8ff);
    portal.position.set(-7.5, 0, 5.5);
    this.worldGroup.add(portal);

    // Camp storytelling props: Wooden Barrel Clusters + Forged Iron Braziers flanking the road
    const barrelsA = buildBarrelCluster();
    barrelsA.position.set(5.4, 0, 5.4);
    barrelsA.rotation.y = 0.6;
    this.worldGroup.add(barrelsA);

    const barrelsB = buildBarrelCluster();
    barrelsB.position.set(-5.8, 0, -1.6);
    barrelsB.rotation.y = 2.1;
    this.worldGroup.add(barrelsB);

    const brazierHex =
      act.biome === 'swamp' ? 0x4ef57b : act.biome === 'desert' ? 0x5cc9ff : 0xff641a;
    const brazierCoords = [
      [-4.6, -12.8],
      [4.6, -12.8],
      [-5.6, -37.2],
      [5.6, -37.2],
      [-5.2, 6.2],
      [5.2, 1.0],
    ];
    for (const [bx, bz] of brazierCoords) {
      const bzObj = buildIronBrazier(brazierHex);
      bzObj.group.position.set(bx, 0, bz);
      this.worldGroup.add(bzObj.group);
      this.animatedFlames.push(bzObj.flame);
    }

    // Prominent Pointed Gothic Cathedral Ruin Arch directly ahead in spawn vista
    const heroArch = buildGothicLandmark(act.biome, true);
    heroArch.position.set(0, 0, -14);
    this.worldGroup.add(heroArch);

    // Secondary Boss Altar Arch in the northern sanctum
    const bossAltar = buildGothicLandmark(act.biome, true);
    bossAltar.position.set(0, 0, -39);
    bossAltar.scale.setScalar(1.25);
    this.worldGroup.add(bossAltar);

    // Ruined Crypt Sarcophagi & Gnarled Dead Trees for PoE2 gothic world density
    const sarcCoords = [
      [-11, -18, 0.4],
      [12, -21, -0.5],
      [-15, -34, 1.2],
      [14, -33, -1.1],
    ];
    for (const [sx, sz, rot] of sarcCoords) {
      const tomb = buildStoneSarcophagus(act.biome);
      tomb.position.set(sx, 0, sz);
      tomb.rotation.y = rot;
      this.worldGroup.add(tomb);
    }

    const treeCoords = [
      [-14, -3, 0.3],
      [15, -2, 2.2],
      [-23, -12, 1.1],
      [24, -14, 4.1],
      [-19, -30, 0.8],
      [21, -31, 3.0],
      [-12, 13, 1.8],
      [13, 12, 5.1],
    ];
    for (const [tx, tz, rot] of treeCoords) {
      const tree = buildGnarledTree(act.biome);
      tree.position.set(tx, 0, tz);
      tree.rotation.y = rot;
      this.worldGroup.add(tree);
    }

    // Micro-vignette Obelisks
    const obeliskCoords = [
      [-17, -9],
      [17, -9],
      [-24, -25],
      [24, -25],
    ];
    for (const [ox, oz] of obeliskCoords) {
      const ob = buildGothicLandmark(act.biome, false);
      ob.position.set(ox, 0, oz);
      this.worldGroup.add(ob);
    }

    // Natural outdoor perimeter ring via InstancedMesh
    const rockGeo = new THREE.DodecahedronGeometry(2.6, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: act.groundTint,
      roughness: 0.88,
      metalness: 0.08,
    });
    const rockCount = 44;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2;
      const dist = this.worldRadius + 2.5 + (i % 3) * 2.2;
      const sx = 1.0 + ((i * 37) % 10) * 0.14;
      const sy = 1.2 + ((i * 53) % 10) * 0.22;
      const sz = 1.0 + ((i * 19) % 10) * 0.14;
      _v3A.set(Math.cos(a) * dist, sy * 0.9, Math.sin(a) * dist);
      _quat.setFromEuler(new THREE.Euler(0, a * 2.1, 0));
      _scale.set(sx, sy, sz);
      _mat4.compose(_v3A, _quat, _scale);
      rocks.setMatrixAt(i, _mat4);
      tmpColor.setHex(act.groundTint).offsetHSL(0, 0, ((i % 5) - 2) * 0.03);
      rocks.setColorAt(i, tmpColor);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.worldGroup.add(rocks);

    this.spawnShrine(-20, -16);
    this.spawnShrine(20, -16);
    this.spawnCampRealmPlayers();

    this.heroX = 0;
    this.heroZ = 8;
    this.heroYaw = Math.PI;
    this.heroHp = this.heroStats.maxHp;
    this.heroMana = this.heroStats.maxMana;
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    this.heroRig.root.rotation.y = this.heroYaw;

    const archetypes: EnemyArchetypeId[] = [
      'swarmer',
      'kiter',
      'charger',
      'summoner',
      'juggernaut',
    ];
    for (let i = 0; i < 12; i++) {
      const angle = Math.PI * 0.15 + (i / 11) * Math.PI * 0.7;
      const dist = 16 + (i % 3) * 9;
      const ex = Math.cos(angle) * dist * (i % 2 === 0 ? 1 : -1) * 0.9;
      const ez = -Math.abs(Math.sin(angle) * dist) - 4;
      this.spawnEnemy(
        archetypes[i % archetypes.length],
        ex,
        ez,
        i === 4 || i === 9,
        `mob:campaign:${this.actIndex}:${i}`
      );
    }

    if (notify) {
      this.showToast(`已传送至 ${act.roman}：${act.name}`);
    }
    this.emitHudSnapshot();
  }

  public enterDungeonRift(tier: number) {
    this.mode = 'dungeon';
    this.dungeonTier = Math.max(1, Math.min(10, tier));
    const grid = generateDungeonLayout(this.dungeonTier);
    this.dungeonGrid = grid;
    this.worldRadius = 46;
    this.stageKills = 0;
    this.stageKillGoal = Math.max(10, grid.enemySpawns.length - 2);
    this.bossSpawned = false;
    this.runOutcome = null;
    this.runTimeSec = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.highTierLootThisRun = 0;
    this.clearCombatEntities();

    this.scene.background = new THREE.Color(0x0b0a12);
    this.scene.fog = new THREE.FogExp2(0x0b0a12, 0.02);
    this.keyLight.color.setHex(0xcab5ff);
    this.hemiLight.color.setHex(0x525f85);
    this.hemiLight.groundColor.setHex(0x211920);
    this.bonfireLight.visible = false;
    this.vfx.buildAtmosphere('dungeon');

    this.clearGroup(this.worldGroup);
    this.animatedFlames = [];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const tex = createBiomeTextures('dungeon', maxAniso);

    const floorSize = grid.width * grid.tileSize;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(floorSize + 12, floorSize + 12),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.albedo,
        bumpMap: tex.bump,
        bumpScale: 0.3,
        roughnessMap: tex.roughness,
        roughness: 0.85,
        metalness: 0.1,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.worldGroup.add(floor);

    const wallCells: { x: number; z: number; size: number }[] = [];
    for (let gy = 0; gy < grid.height; gy++) {
      for (let gx = 0; gx < grid.width; gx++) {
        if (grid.cells[gy][gx] === 0) {
          let nearFloor = false;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const ny = gy + dy;
              const nx = gx + dx;
              if (
                ny >= 0 &&
                ny < grid.height &&
                nx >= 0 &&
                nx < grid.width &&
                grid.cells[ny][nx] > 0
              ) {
                nearFloor = true;
              }
            }
          }
          if (nearFloor) {
            const wx = (gx - Math.floor(grid.width / 2)) * grid.tileSize;
            const wz = (gy - Math.floor(grid.height / 2)) * grid.tileSize;
            wallCells.push({ x: wx, z: wz, size: grid.tileSize });
          }
        }
      }
    }
    this.dungeonWalls = wallCells;

    const wallGeo = new THREE.BoxGeometry(grid.tileSize, 5.4, grid.tileSize);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x3b3540,
      roughness: 0.8,
      metalness: 0.16,
    });
    const wallsInst = new THREE.InstancedMesh(wallGeo, wallMat, wallCells.length);
    wallsInst.castShadow = !this.isSoftwareGl;
    wallsInst.receiveShadow = true;
    const wColor = new THREE.Color();
    wallCells.forEach((wc, idx) => {
      _v3A.set(wc.x, 2.7, wc.z);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_v3A, _quat, _scale);
      wallsInst.setMatrixAt(idx, _mat4);
      wColor.setHex(0x3b3540).offsetHSL(0, 0, ((idx % 5) - 2) * 0.025);
      wallsInst.setColorAt(idx, wColor);
    });
    wallsInst.instanceMatrix.needsUpdate = true;
    if (wallsInst.instanceColor) wallsInst.instanceColor.needsUpdate = true;
    wallsInst.computeBoundingSphere();
    this.worldGroup.add(wallsInst);

    // Return Portal + Arcane Braziers in Dungeon Spawn & Central Hall
    const portal = buildPortalPad(createRuneCircleTexture('#b66eff'), 0xa05cff);
    portal.position.set(grid.spawnPos.x - 3.5, 0, grid.spawnPos.z + 2.5);
    this.worldGroup.add(portal);

    const dungBraziers = [
      [grid.spawnPos.x - 4.2, grid.spawnPos.z - 3.5],
      [grid.spawnPos.x + 4.2, grid.spawnPos.z - 3.5],
      [-5, -4],
      [5, -4],
      [grid.bossPos.x - 5, grid.bossPos.z + 4],
      [grid.bossPos.x + 5, grid.bossPos.z + 4],
    ];
    for (const [bx, bz] of dungBraziers) {
      const bzObj = buildIronBrazier(0xa65eff);
      bzObj.group.position.set(bx, 0, bz);
      this.worldGroup.add(bzObj.group);
      this.animatedFlames.push(bzObj.flame);
    }

    for (const s of grid.shrines) {
      this.spawnShrine(s.x, s.z);
    }

    this.heroX = grid.spawnPos.x;
    this.heroZ = grid.spawnPos.z;
    this.heroYaw = Math.PI;
    this.heroHp = this.heroStats.maxHp;
    this.heroMana = this.heroStats.maxMana;
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    this.heroRig.root.rotation.y = this.heroYaw;

    grid.enemySpawns.forEach((sp, idx) => {
      this.spawnEnemy(
        sp.archetype,
        sp.x,
        sp.z,
        sp.isElite,
        `mob:dungeon:${this.dungeonTier}:${idx}`
      );
    });

    this.showToast(`已开启第 ${this.dungeonTier} 层秘境地下城！按 Shift 翻滚闪避强敌重击`);
    this.emitHudSnapshot();
  }

  public getCurrentPinnacleBossId(): string {
    return this.currentPinnacleBossId;
  }

  public enterBossArena(bossId: string) {
    const bossDef =
      PINNACLE_BOSSES.find((b) => b.id === bossId) ?? PINNACLE_BOSSES[0];
    this.mode = 'boss_arena';
    this.currentPinnacleBossId = bossDef.id;
    this.dungeonGrid = null;
    this.dungeonWalls = [];
    this.worldRadius = 32;
    this.stageKills = 0;
    this.stageKillGoal = 1;
    this.bossSpawned = false;
    this.runOutcome = null;
    this.runTimeSec = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.highTierLootThisRun = 0;
    this.clearCombatEntities();

    const isDemon = bossDef.modelType === 'demonfire';
    const biome = bossDef.biome ?? (isDemon ? 'hell' : 'swamp');

    // Dramatic colosseum lighting tailored so dark obsidian / armored carapace reads clearly
    this.scene.background = new THREE.Color(isDemon ? 0x160908 : 0x091318);
    this.scene.fog = new THREE.FogExp2(isDemon ? 0x160908 : 0x091318, 0.015);
    this.keyLight.color.setHex(isDemon ? 0xffcaa0 : 0xc2ecff);
    this.keyLight.intensity = isDemon ? 2.55 : 2.65;
    this.hemiLight.color.setHex(isDemon ? 0x995848 : 0x628fa8);
    this.hemiLight.groundColor.setHex(isDemon ? 0x3b1812 : 0x182b33);
    this.hemiLight.intensity = 1.15;
    this.bonfireLight.visible = true;
    this.bonfireLight.color.setHex(isDemon ? 0xff6224 : 0x38d8ff);
    this.bonfireLight.position.set(0, 4.8, -2.5);
    this.bonfireLight.intensity = 7.5;
    this.vfx.buildAtmosphere(biome);

    this.clearGroup(this.worldGroup);
    this.animatedFlames = [];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const tex = createBiomeTextures(biome, maxAniso);

    // Circular Gothic Arena Floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 40),
      new THREE.MeshStandardMaterial({
        color: isDemon ? 0xd9b8ad : 0xb8d4de,
        map: tex.albedo,
        bumpMap: tex.bump,
        bumpScale: 0.34,
        roughnessMap: tex.roughness,
        roughness: 0.84,
        metalness: 0.14,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.worldGroup.add(floor);

    // Glowing Summoning Rune Seal under the Boss center
    const sealTex = createRuneCircleTexture(isDemon ? '#ff5b26' : '#38d9ff');
    const seal = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({
        map: sealTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    seal.rotation.x = -Math.PI / 2;
    seal.position.set(0, 0.04, -2.5);
    this.worldGroup.add(seal);

    // 6 Encircling Iron Braziers with GLSL Flames
    const flameColor = isDemon ? 0xff5a22 : 0x3ad8ff;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const bz = buildIronBrazier(flameColor);
      bz.group.position.set(Math.cos(a) * 16.5, 0, Math.sin(a) * 16.5 - 1.5);
      this.worldGroup.add(bz.group);
      this.animatedFlames.push(bz.flame);
    }

    // 4 Towering Gothic Arches & Obelisks framing the arena
    const archPositions: [number, number, boolean][] = [
      [-15, -16, true],
      [15, -16, true],
      [-21, 5, false],
      [21, 5, false],
    ];
    for (const [ax, az, isArch] of archPositions) {
      const lm = buildGothicLandmark(biome, isArch);
      lm.position.set(ax, 0, az);
      this.worldGroup.add(lm);
    }

    // Perimeter Obsidian / Abyssal Monolith Ring
    const rockGeo = new THREE.DodecahedronGeometry(2.8, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: isDemon ? 0x38201e : 0x1b2e38,
      roughness: 0.86,
      metalness: 0.16,
    });
    const rockCount = 32;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2;
      const dist = this.worldRadius + 1.8 + (i % 3) * 1.4;
      const sx = 1.0 + ((i * 31) % 9) * 0.14;
      const sy = 1.6 + ((i * 47) % 10) * 0.25;
      const sz = 1.0 + ((i * 17) % 9) * 0.14;
      _v3A.set(Math.cos(a) * dist, sy * 0.9, Math.sin(a) * dist);
      _quat.setFromEuler(new THREE.Euler(0, a * 1.7, 0));
      _scale.set(sx, sy, sz);
      _mat4.compose(_v3A, _quat, _scale);
      rocks.setMatrixAt(i, _mat4);
      tmpColor.setHex(isDemon ? 0x3a201d : 0x1e333d).offsetHSL(0, 0, ((i % 5) - 2) * 0.03);
      rocks.setColorAt(i, tmpColor);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.worldGroup.add(rocks);

    // Flank Recovery Shrines & Return Portal Pad
    this.spawnShrine(-17, 2);
    this.spawnShrine(17, 2);
    const portal = buildPortalPad(
      createRuneCircleTexture(isDemon ? '#ff9345' : '#4ce0ff'),
      flameColor
    );
    portal.position.set(0, 0, 18);
    this.worldGroup.add(portal);

    // Position Hero facing the 3D Skeletal Boss directly ahead
    this.heroX = 0;
    this.heroZ = 7.8;
    this.heroYaw = Math.PI;
    this.heroHp = this.heroStats.maxHp;
    this.heroMana = this.heroStats.maxMana;
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    this.heroRig.root.rotation.y = this.heroYaw;

    // Snap camera immediately so Hero + 3D Skeletal Boss are framed together on first paint
    this.camPos.set(this.heroX + 9.5, 17.5, this.heroZ + 14.5);
    this.camLook.set(0, 1.5, 2.5);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.bossSpawned = true;
    this.spawnBossEntity(bossDef, 0, -2.2);
    this.emitHudSnapshot();
  }

  public enterDarkAbyss(startZoneOrder?: number) {
    this.mode = 'dark_abyss';
    this.dungeonGrid = null;
    this.dungeonWalls = [];
    this.worldRadius = 300;
    this.abyssDefeatedOrders.clear();
    this.stageKills = 0;
    this.stageKillGoal = DARK_ABYSS_ZONES.length;
    this.bossSpawned = true;
    this.runOutcome = null;
    this.runTimeSec = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.highTierLootThisRun = 0;
    this.clearCombatEntities();

    // Gothic Ash-and-Molten-Lava Atmosphere matching Reference Images 1-4 (wide clarity for 16x map & 4-player co-op)
    this.scene.background = new THREE.Color(0x121015);
    this.scene.fog = new THREE.FogExp2(0x121015, 0.0038);
    this.keyLight.color.setHex(0xffe0c2);
    this.keyLight.intensity = 2.75;
    this.hemiLight.color.setHex(0x8e99b2);
    this.hemiLight.groundColor.setHex(0x522112);
    this.hemiLight.intensity = 1.32;
    this.bonfireLight.visible = true;
    this.bonfireLight.color.setHex(0xff7224);
    this.bonfireLight.intensity = 5.8;
    this.vfx.buildAtmosphere('hell');

    this.clearGroup(this.worldGroup);
    this.animatedFlames = [];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.abyssWorldHandle = buildDarkAbyssWorld(maxAniso, this.isSoftwareGl);
    this.worldGroup.add(this.abyssWorldHandle.group);

    // Determine player starting location (either chosen Hell I-VIII or 16x-scaled Forgotten Graveyard entrance)
    const targetZone =
      startZoneOrder && startZoneOrder >= 1 && startZoneOrder <= 8
        ? DARK_ABYSS_ZONES.find((z) => z.order === startZoneOrder) ?? DARK_ABYSS_ZONES[0]
        : null;

    if (targetZone) {
      this.heroX = targetZone.playerSpawn.x;
      this.heroZ = targetZone.playerSpawn.z;
      this.heroYaw = Math.atan2(
        targetZone.bossPos.x - this.heroX,
        targetZone.bossPos.z - this.heroZ
      );
      this.abyssLastZoneOrder = targetZone.order;
    } else {
      // Full Dungeon Entrance: Forgotten Graveyard Bonfire (-256, 184) facing Golden Route Bridge -> Hell III (-152, 144)
      const graveyard = DARK_ABYSS_LANDMARKS[0];
      this.heroX = graveyard.center.x;
      this.heroZ = graveyard.center.z + 4.0;
      this.heroYaw = Math.atan2(-152 - this.heroX, 144 - this.heroZ);
      this.abyssLastZoneOrder = 3;
    }

    this.heroHp = this.heroStats.maxHp;
    this.heroMana = this.heroStats.maxMana;
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    this.heroRig.root.rotation.y = this.heroYaw;

    // Snap camera cleanly so Hero + 6m Rigged Boss + Expanded Arena + Monument Backdrop frame together!
    const lookTargetX = targetZone
      ? this.heroX * 0.45 + targetZone.bossPos.x * 0.55
      : this.heroX;
    const lookTargetZ = targetZone
      ? this.heroZ * 0.45 + targetZone.bossPos.z * 0.55
      : this.heroZ;
    this.camPos.set(this.heroX + 11.2, 16.0, this.heroZ + 17.5);
    this.camLook.set(lookTargetX, 2.4, lookTargetZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.bonfireLight.position.set(lookTargetX, 5.5, lookTargetZ);

    // Spawn all 8 Hell Bosses (lazy-loading distant GLBs by proximity for instant entry & smooth FPS!)
    for (const zone of DARK_ABYSS_ZONES) {
      const deferGlb =
        Math.hypot(zone.bossPos.x - this.heroX, zone.bossPos.z - this.heroZ) > 95;
      this.spawnBossEntity(zone.boss, zone.bossPos.x, zone.bossPos.z, zone.order, deferGlb);
      zone.guardSpawns.forEach((gs, gIdx) => {
        const gx = zone.center.x + gs.dx;
        const gz = zone.center.z + gs.dz;
        if (isDarkAbyssWalkable(gx, gz)) {
          this.spawnEnemy(
            gs.archetype,
            gx,
            gz,
            Boolean(gs.isElite),
            `guard:${zone.order}:${gIdx}`
          );
        }
      });
    }

    // Spawn all 22 intermediate route monster packs guarding every bridge & bastion between Bosses!
    for (const enc of DARK_ABYSS_ROUTE_ENCOUNTERS) {
      enc.members.forEach((m, mIdx) => {
        const ex = enc.x + m.dx;
        const ez = enc.z + m.dz;
        if (isDarkAbyssWalkable(ex, ez)) {
          this.spawnEnemy(
            m.archetype,
            ex,
            ez,
            Boolean(m.isElite),
            `route:${enc.id}:${mIdx}`
          );
        }
      });
    }

    this.showToast(
      targetZone
        ? `已踏入黑暗深渊 · ${targetZone.roman} ${targetZone.regionName}：${targetZone.boss.name}（10倍首领血量 · 按 U 联机协作 / 按 N 地图）`
        : '已踏入超大黑暗深渊 · 八狱之序（10倍强敌血量 · 2倍攻击 · 支持最多4人联机共斗）'
    );
    this.emitHudSnapshot();
  }

  private spawnShrine(x: number, z: number) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 1.15, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x454144, roughness: 0.7, metalness: 0.3 })
    );
    base.position.y = 0.25;
    g.add(base);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.38, 2.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c5559, roughness: 0.65, metalness: 0.35 })
    );
    pillar.position.y = 1.55;
    g.add(pillar);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffd252,
        emissive: 0xffa824,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      })
    );
    orb.position.y = 3.1;
    g.add(orb);
    g.position.set(x, 0, z);
    this.worldGroup.add(g);
    this.shrines.push({ x, z, used: false, mesh: g });
  }

  private spawnCampRealmPlayers() {
    this.campNpcs = [];
    const npcConfigs: { cls: ClassId; x: number; z: number }[] = [
      { cls: 'paladin', x: -4.2, z: 3.4 },
      { cls: 'sorceress', x: 4.5, z: 2.8 },
      { cls: 'necromancer', x: 3.2, z: -2.4 },
    ];
    npcConfigs.forEach((cfg, idx) => {
      const rig = buildHeroModel(cfg.cls, this.shadowTex);
      rig.root.position.set(cfg.x, 0, cfg.z);
      rig.root.rotation.y = Math.atan2(-cfg.x, 2.2 - cfg.z);
      this.worldGroup.add(rig.root);
      this.campNpcs.push({
        mesh: rig.root,
        baseX: cfg.x,
        baseZ: cfg.z,
        phase: idx * 2.1,
      });
    });
  }

  private clearCombatEntities() {
    this.sceneGen += 1;
    for (const e of this.enemies) {
      this.entityGroup.remove(e.mesh);
      if (e.telegraphMesh) this.vfxGroup.remove(e.telegraphMesh);
    }
    this.enemies = [];

    for (const p of this.projectiles) this.vfxGroup.remove(p.mesh);
    this.projectiles = [];

    for (const h of this.hammers) this.vfxGroup.remove(h.mesh);
    this.hammers = [];

    for (const s of this.skeletons) this.entityGroup.remove(s.mesh);
    this.skeletons = [];

    for (const t of this.totems) this.entityGroup.remove(t.mesh);
    this.totems = [];

    for (const l of this.groundLoot) this.entityGroup.remove(l.mesh);
    this.groundLoot = [];

    this.vfx?.clearAll();
    this.shrines = [];
    if (this.abyssWorldHandle) {
      this.worldGroup.remove(this.abyssWorldHandle.group);
      this.abyssWorldHandle.dispose();
      this.abyssWorldHandle = null;
    }
  }

  private spawnEnemy(
    archetype: EnemyArchetypeId,
    x: number,
    z: number,
    isElite: boolean,
    syncKey?: string
  ) {
    const act = ACTS[this.actIndex];
    const tierScale =
      this.mode === 'dungeon'
        ? 1 + (this.dungeonTier - 1) * 0.34
        : 1 + this.actIndex * 0.45;
    const eliteMult = isElite ? 2.1 : 1.0;

    // Scaled 10x HP and 2x Attack for 4-player co-op raid challenge!
    const baseHpByType: Record<EnemyArchetypeId, number> = {
      swarmer: 640,
      kiter: 560,
      charger: 980,
      summoner: 800,
      juggernaut: 1500,
    };
    const speedByType: Record<EnemyArchetypeId, number> = {
      swarmer: 5.4,
      kiter: 4.1,
      charger: 4.2,
      summoner: 3.4,
      juggernaut: 3.0,
    };
    const dmgByType: Record<EnemyArchetypeId, number> = {
      swarmer: 22,
      kiter: 26,
      charger: 38,
      summoner: 30,
      juggernaut: 48,
    };

    const baseMaxHp = Math.round(baseHpByType[archetype] * tierScale * eliteMult);
    const baseDamage = Math.round(
      dmgByType[archetype] * (0.85 + tierScale * 0.32) * (isElite ? 1.3 : 1)
    );
    const scale = this.coopPartyScale || 1;
    const maxHp = Math.max(1, Math.round(baseMaxHp * scale));
    const damage = Math.max(1, Math.round(baseDamage * scale));

    const model = buildEnemyModel(archetype, act.biome, isElite, this.shadowTex);
    model.root.position.set(x, 0, z);
    this.entityGroup.add(model.root);

    const eid = this.nextEnemyId++;
    this.enemies.push({
      id: eid,
      syncKey: syncKey ?? `mob:${this.mode}:${this.actIndex}:${this.dungeonTier}:${eid}`,
      archetype,
      name: (isElite ? '精英·' : '') + act.enemyNames[archetype],
      isElite,
      isBoss: false,
      mesh: model.root,
      body: model.body,
      flashMats: model.flashMats,
      x,
      z,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: maxHp,
      maxHp,
      baseMaxHp,
      stagger: 0,
      maxStagger: isElite ? 120 : 65,
      stunTimer: 0,
      damage,
      baseDamage,
      armor: Math.round((archetype === 'juggernaut' ? 28 : 10) * tierScale),
      speed: speedByType[archetype],
      attackCooldown: 0.6 + Math.random() * 0.8,
      windupTimer: 0,
      windupDuration: 0,
      windupKind: 'none',
      chargeDirX: 0,
      chargeDirZ: 1,
      chargeTime: 0,
      hitFlashTimer: 0,
      ailments: {},
      ailmentTickTimer: 0.5,
      koTimer: 0,
      radius: isElite || archetype === 'juggernaut' ? 1.15 : 0.78,
      castAnimTimer: 0,
      castAnimState: 'idle',
      targetX: x,
      targetZ: z,
      leapTimer: 0,
      leapDuration: 0.65,
      leapStartX: x,
      leapStartZ: z,
      breathTimer: 0,
      breathTickTimer: 0,
      breathBaseYaw: 0,
      abilityIndex: 0,
      netTargetX: x,
      netTargetZ: z,
      netTargetYaw: 0,
      netArcY: 0,
      netAnimState: 'idle',
    });
  }

  private spawnStageBoss(overrideBossId?: string, overrideX?: number, overrideZ?: number) {
    if (this.bossSpawned && !overrideBossId) return;
    if (this.enemies.some((e) => e.isBoss && e.koTimer === 0)) {
      this.bossSpawned = true;
      return;
    }
    this.bossSpawned = true;

    const act = ACTS[this.actIndex];
    const baseBoss = act.boss;
    const tierMult = this.mode === 'dungeon' ? 1 + (this.dungeonTier - 1) * 0.42 : 1;

    let bossDef: BossDefinition = baseBoss;
    if (this.mode === 'dungeon') {
      if (this.dungeonTier >= 2 && PINNACLE_BOSSES.length > 0) {
        // Tier 2+ Dungeon Rifts feature our custom rigged 3D Skeletal Bosses as Rift Guardians!
        const pinnacle = PINNACLE_BOSSES[(this.dungeonTier - 2) % PINNACLE_BOSSES.length];
        bossDef = {
          ...pinnacle,
          title: `第 ${this.dungeonTier} 层裂隙魔神 · ${pinnacle.title}`,
          hp: Math.round(pinnacle.hp * (0.78 + (this.dungeonTier - 1) * 0.28)),
          damage: Math.round(pinnacle.damage * (0.9 + (this.dungeonTier - 1) * 0.16)),
        };
      } else {
        bossDef = {
          ...ACTS[(this.dungeonTier - 1) % ACTS.length].boss,
          name: `秘境守护者·${ACTS[(this.dungeonTier - 1) % ACTS.length].boss.name}`,
          title: `第 ${this.dungeonTier} 层裂隙领主`,
          hp: Math.round(10500 * tierMult),
          damage: Math.round(56 * (1 + (this.dungeonTier - 1) * 0.2)),
        };
      }
    }

    if (overrideBossId) {
      const pinnacleMatch = PINNACLE_BOSSES.find((b) => b.id === overrideBossId);
      const actMatch = ACTS.find((a) => a.boss.id === overrideBossId)?.boss;
      if (pinnacleMatch && this.mode === 'dungeon') {
        bossDef = {
          ...pinnacleMatch,
          title: `第 ${this.dungeonTier} 层裂隙魔神 · ${pinnacleMatch.title}`,
          hp: Math.round(pinnacleMatch.hp * (0.78 + (this.dungeonTier - 1) * 0.28)),
          damage: Math.round(pinnacleMatch.damage * (0.9 + (this.dungeonTier - 1) * 0.16)),
        };
      } else if (pinnacleMatch) {
        bossDef = pinnacleMatch;
      } else if (actMatch && this.mode === 'dungeon') {
        bossDef = {
          ...actMatch,
          name: `秘境守护者·${actMatch.name}`,
          title: `第 ${this.dungeonTier} 层裂隙领主`,
          hp: Math.round(10500 * tierMult),
          damage: Math.round(56 * (1 + (this.dungeonTier - 1) * 0.2)),
        };
      } else if (actMatch) {
        bossDef = actMatch;
      }
    }

    const spawnX =
      overrideX ?? (this.mode === 'dungeon' && this.dungeonGrid ? this.dungeonGrid.bossPos.x : 0);
    const spawnZ =
      overrideZ ??
      (this.mode === 'dungeon' && this.dungeonGrid
        ? this.dungeonGrid.bossPos.z
        : Math.max(-36, this.heroZ - 14));

    const bossSyncKey = `boss:${bossDef.id}`;
    this.spawnBossEntity(bossDef, spawnX, spawnZ, undefined, false, bossSyncKey);

    if (!overrideBossId && this.isCoopAuthoritative()) {
      this.callbacks.onLocalEnemyAction?.({
        syncKey: bossSyncKey,
        action: 'stage_boss',
        x: spawnX,
        z: spawnZ,
        dirX: 0,
        dirZ: 1,
        targetX: spawnX,
        targetZ: spawnZ,
        damage: Math.round(bossDef.damage * (this.coopPartyScale || 1)),
        bossId: bossDef.id,
      });
    }
  }

  private spawnBossEntity(
    bossDef: BossDefinition,
    spawnX: number,
    spawnZ: number,
    abyssZoneOrder?: number,
    deferGlbLoad = false,
    syncKeyOverride?: string
  ) {
    const abyssRig =
      bossDef.abyssVisualKind && !bossDef.modelUrl
        ? buildAbyssBossRig(bossDef.abyssVisualKind, this.shadowTex)
        : undefined;
    const model = abyssRig ?? buildBossModel(bossDef, this.shadowTex);
    model.root.position.set(spawnX, 0, spawnZ);
    this.entityGroup.add(model.root);

    const initialYaw = abyssZoneOrder
      ? Math.atan2(9.5, 14.5)
      : Math.atan2(this.heroX - spawnX, this.heroZ - spawnZ);

    const baseMaxHp = Math.max(1, Math.round(bossDef.hp));
    const baseDamage = Math.max(1, Math.round(bossDef.damage));
    const scale = this.coopPartyScale || 1;
    const scaledMaxHp = Math.max(1, Math.round(baseMaxHp * scale));
    const scaledDamage = Math.max(1, Math.round(baseDamage * scale));

    const enemy: ActiveEnemy = {
      id: this.nextEnemyId++,
      syncKey: syncKeyOverride ?? `boss:${bossDef.id}`,
      archetype: 'juggernaut',
      name: bossDef.name,
      isElite: true,
      isBoss: true,
      bossDef,
      mesh: model.root,
      body: model.body,
      flashMats: model.flashMats,
      abyssRig,
      abyssZoneOrder,
      x: spawnX,
      z: spawnZ,
      vx: 0,
      vz: 0,
      yaw: initialYaw,
      hp: scaledMaxHp,
      maxHp: scaledMaxHp,
      baseMaxHp,
      stagger: 0,
      maxStagger: bossDef.modelUrl || abyssRig ? 220 : 160 + this.actIndex * 45,
      stunTimer: 0,
      damage: scaledDamage,
      baseDamage,
      armor: 30 + this.actIndex * 12,
      speed: bossDef.moveSpeed,
      attackCooldown: bossDef.modelUrl || abyssRig ? 1.9 : 1.5,
      windupTimer: 0,
      windupDuration: 0,
      windupKind: 'none',
      chargeDirX: 0,
      chargeDirZ: 1,
      chargeTime: 0,
      hitFlashTimer: 0,
      ailments: {},
      ailmentTickTimer: 0.5,
      koTimer: 0,
      radius: bossDef.modelUrl || abyssRig ? 2.65 : 1.9,
      castAnimTimer: 0,
      castAnimState: 'idle',
      targetX: this.heroX,
      targetZ: this.heroZ,
      leapTimer: 0,
      leapDuration: 0.65,
      leapStartX: spawnX,
      leapStartZ: spawnZ,
      breathTimer: 0,
      breathTickTimer: 0,
      breathBaseYaw: 0,
      abilityIndex: 0,
      netTargetX: spawnX,
      netTargetZ: spawnZ,
      netTargetYaw: initialYaw,
      netArcY: 0,
      netAnimState: 'idle',
    };

    enemy.mesh.rotation.y = enemy.yaw;
    this.enemies.push(enemy);

    // If this Boss uses a custom rigged 3D GLB skeleton, load immediately or defer until player approaches
    if (bossDef.modelUrl && !deferGlbLoad) {
      this.attachGlbBossModel(enemy);
    }

    if (abyssZoneOrder === undefined) {
      this.vfx.spawnSkyBeam({
        x: spawnX,
        z: spawnZ,
        radius: 2.6,
        colorA: bossDef.emissiveColor,
        colorB: 0xffffff,
        duration: 0.85,
      });
      this.vfx.spawnShockwave({
        x: spawnX,
        z: spawnZ,
        radius: 10.5,
        colorA: bossDef.emissiveColor,
        colorB: 0xffffff,
        duration: 0.72,
      });
      this.spawnParticles(spawnX, 1.5, spawnZ, 32, bossDef.emissiveColor, 8.8, 1.5);
      this.audio.playBossTelegraph();
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.6);
      this.showToast(`${bossDef.name} 降临！${bossDef.introQuote}`);
    }
  }

  private attachGlbBossModel(enemy: ActiveEnemy) {
    const bossDef = enemy.bossDef;
    if (!bossDef?.modelUrl || enemy.glbAnimator || enemy.glbLoading) return;
    enemy.glbLoading = true;
    const gen = this.sceneGen;
    const targetHeight = bossDef.modelTargetHeight ?? 5.4;
    const modelType = bossDef.modelType ?? 'demonfire';
    instantiateGlbBoss(bossDef.modelUrl, modelType, targetHeight)
      .then((animator) => {
        if (this.disposed || gen !== this.sceneGen || enemy.hp <= 0 || enemy.koTimer > 0) {
          return;
        }
        enemy.mesh.remove(enemy.body);
        enemy.body = animator.root;
        enemy.glbAnimator = animator;
        enemy.flashMats = [];
        enemy.mesh.add(animator.root);

        // Dramatic arrival burst as the rigged 3D skeleton materializes near the hero
        if (Math.hypot(enemy.x - this.heroX, enemy.z - this.heroZ) < 42) {
          this.vfx.spawnShockwave({
            x: enemy.x,
            z: enemy.z,
            radius: 10.5,
            colorA: bossDef.emissiveColor,
            colorB: 0xffffff,
            duration: 0.65,
          });
          this.vfx.spawnRuneSeal({
            x: enemy.x,
            z: enemy.z,
            radius: 6.4,
            colorA: bossDef.emissiveColor,
            colorB: 0xffffff,
            duration: 1.4,
          });
          this.spawnParticles(enemy.x, 2.0, enemy.z, 26, bossDef.emissiveColor, 8.2, 1.4);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.4);
        }
      })
      .catch(() => {
        enemy.glbLoading = false;
      });
  }

  public triggerBasicAttack() {
    this.attackBufferTimer = 0.14;
  }

  public triggerDodgeRoll() {
    if (this.screenState !== 'playing') return;
    if (this.dodgeCooldown > 0 || this.dodgeTimer > 0) return;

    let dx = 0;
    let dz = 0;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) dz -= 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) dz += 1;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) dx -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) dx += 1;

    if (dx === 0 && dz === 0) {
      dx = Math.sin(this.heroYaw);
      dz = Math.cos(this.heroYaw);
    } else {
      const len = Math.hypot(dx, dz);
      dx /= len;
      dz /= len;
    }

    this.dodgeDirX = dx;
    this.dodgeDirZ = dz;
    this.heroYaw = Math.atan2(dx, dz);
    this.dodgeTimer = DODGE_DURATION;
    this.dodgeCooldown = DODGE_COOLDOWN_TOTAL;
    this.heroInvuln = Math.max(this.heroInvuln, DODGE_DURATION + 0.08);
    this.moveTarget = null;
    this.dodgeAfterimageTimer = 0;

    if (this.heroGlbAnimator) {
      const rollDur = this.heroGlbAnimator.getClipDuration('roll');
      this.heroGlbAnimator.triggerAction('roll', {
        timeScale: rollDur / DODGE_DURATION,
        fadeIn: 0.05,
        forceRestart: true,
      });
    }

    const accentHex = parseInt(CLASSES[this.saveState.classId].accentHex.slice(1), 16);
    this.audio.playSwing(false);
    this.vfx.spawnAfterimage(this.heroX, this.heroZ, this.heroYaw, accentHex);
    this.vfx.spawnShockwave({
      x: this.heroX,
      z: this.heroZ,
      radius: 2.2,
      colorA: accentHex,
      colorB: 0xffffff,
      duration: 0.25,
    });
    this.spawnParticles(this.heroX, 0.35, this.heroZ, 12, 0xc7bfb2, 4.8, 0.8);
    this.emitHudSnapshot();
  }

  public triggerSkillBySlot(slotIndex: number) {
    if (this.screenState !== 'playing') return;
    const skill = SKILLS.find(
      (s) => s.classId === this.saveState.classId && s.hotbarSlot === slotIndex
    );
    if (!skill) return;
    this.castSkill(skill);
  }

  public usePotion(kind: 'hp' | 'mana') {
    if (this.screenState !== 'playing') return;
    if (kind === 'hp') {
      if (this.saveState.hpPotions <= 0 || this.heroHp >= this.heroStats.maxHp) return;
      const heal = Math.round(this.heroStats.maxHp * 0.48);
      this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp + heal);
      this.audio.playPotion();
      this.vfx.spawnRuneSeal({
        x: this.heroX,
        z: this.heroZ,
        radius: 2.1,
        colorA: 0xd92638,
        colorB: 0xffa6ad,
        duration: 0.55,
      });
      this.spawnParticles(this.heroX, 1.1, this.heroZ, 14, 0xff3d4d, 3.8, 0.9);
      this.emitDamageNumber(this.heroX, 2.2, this.heroZ, `+${heal}`, 'heal');
      this.callbacks.onPotionUsed('hp');
    } else {
      if (this.saveState.manaPotions <= 0 || this.heroMana >= this.heroStats.maxMana) return;
      const gain = Math.round(this.heroStats.maxMana * 0.58);
      this.heroMana = Math.min(this.heroStats.maxMana, this.heroMana + gain);
      this.audio.playPotion();
      this.vfx.spawnRuneSeal({
        x: this.heroX,
        z: this.heroZ,
        radius: 2.1,
        colorA: 0x2675ff,
        colorB: 0xb3d9ff,
        duration: 0.55,
      });
      this.spawnParticles(this.heroX, 1.1, this.heroZ, 14, 0x4ca6ff, 3.8, 0.9);
      this.callbacks.onPotionUsed('mana');
    }
    this.emitHudSnapshot();
  }

  public pickupNearestLoot(): boolean {
    let bestIdx = -1;
    let bestDist = 5.0;
    for (let i = 0; i < this.groundLoot.length; i++) {
      const l = this.groundLoot[i];
      const d = Math.hypot(l.x - this.heroX, l.z - this.heroZ);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return false;

    const picked = this.groundLoot[bestIdx];
    this.entityGroup.remove(picked.mesh);
    this.groundLoot.splice(bestIdx, 1);

    const isHigh = picked.item.rarity === 'unique' || picked.item.rarity === 'set';
    if (isHigh) this.highTierLootThisRun += 1;
    this.audio.playLootDrop(isHigh);
    this.spawnParticles(picked.x, 0.6, picked.z, 12, RARITY_META[picked.item.rarity].beamHex, 4.4, 0.85);
    this.emitDamageNumber(picked.x, 1.6, picked.z, `+${picked.item.name}`, 'loot');
    this.callbacks.onLootPickedUp(picked.item);
    this.emitHudSnapshot();
    return true;
  }

  private getAimDirection(): { dx: number; dz: number; targetEnemy: ActiveEnemy | null } {
    let nearest: ActiveEnemy | null = null;
    let bestD = 18;
    for (const e of this.enemies) {
      if (e.koTimer > 0) continue;
      const d = Math.hypot(e.x - this.heroX, e.z - this.heroZ);
      if (d < bestD) {
        bestD = d;
        nearest = e;
      }
    }
    if (nearest) {
      const len = Math.max(0.001, Math.hypot(nearest.x - this.heroX, nearest.z - this.heroZ));
      return {
        dx: (nearest.x - this.heroX) / len,
        dz: (nearest.z - this.heroZ) / len,
        targetEnemy: nearest,
      };
    }
    return { dx: Math.sin(this.heroYaw), dz: Math.cos(this.heroYaw), targetEnemy: null };
  }

  private executeBasicAttack() {
    const cls = CLASSES[this.saveState.classId];
    this.heroAttackCd = cls.basicAttackType === 'melee' ? 0.34 : 0.38;
    this.heroSwingAnim = 0.24;

    if (this.heroGlbAnimator) {
      this.heroGlbAnimator.triggerAction('slash', {
        timeScale: 1.85,
        fadeIn: 0.06,
        forceRestart: true,
      });
    }

    const { dx, dz } = this.getAimDirection();
    this.heroYaw = Math.atan2(dx, dz);
    const accentHex = parseInt(cls.accentHex.slice(1), 16);

    if (cls.basicAttackType === 'melee') {
      this.audio.playSwing(false);
      this.vfx.spawnSlashArc({
        x: this.heroX,
        z: this.heroZ,
        yaw: this.heroYaw,
        radius: cls.basicAttackRange,
        arcAngle: Math.PI * 0.92,
        colorHex: accentHex,
        hotHex: 0xfff5d6,
        duration: 0.24,
      });
      this.damageEnemiesInArea(
        this.heroX + dx * 1.6,
        this.heroZ + dz * 1.6,
        cls.basicAttackRange,
        1.0,
        true,
        [],
        10
      );
    } else {
      const colorHex = this.saveState.classId === 'sorceress' ? 0x5cc4ff : 0x62f295;
      this.audio.playSpell(this.saveState.classId === 'sorceress' ? 'ice' : 'poison');
      const roll = this.rollPlayerDamage(1.0, false);
      this.spawnProjectile({
        x: this.heroX + dx * 0.9,
        z: this.heroZ + dz * 0.9,
        vx: dx * 22,
        vz: dz * 22,
        fromPlayer: true,
        damage: roll.damage,
        isCrit: roll.isCrit,
        radius: 0.44,
        life: 1.15,
        pierce: false,
        aoeOnHit: 1.4,
        ailments: [],
        staggerPower: 6,
        colorHex,
      });
    }
  }

  private rollPlayerDamage(skillMultiplier: number, useSkillPower = true): { damage: number; isCrit: boolean } {
    const furyBoost = this.heroFuryBuffTimer > 0 ? 1.28 : 1.0;
    return calculateDamage({
      minDamage: this.heroStats.minDamage,
      maxDamage: this.heroStats.maxDamage,
      critChance: this.heroStats.critChance,
      skillMultiplier: skillMultiplier * furyBoost,
      skillPowerPct: useSkillPower ? this.heroStats.skillPower : 0,
      targetArmor: 0,
    });
  }

  private castSkill(skill: SkillDefinition) {
    const rank = this.saveState.skillRanks[skill.id] ?? (skill.tier === 0 ? 1 : 0);
    if (rank <= 0) {
      this.showToast(`尚未在技能树 [K] 中学习「${skill.name}」`);
      return;
    }
    const cd = this.skillCooldowns[skill.id] ?? 0;
    if (cd > 0) return;

    const gems = this.saveState.skillGems?.[skill.id] ?? [];
    const eff = computeEffectiveSkillParams(skill, rank, gems);

    if (this.heroMana < eff.manaCost) {
      this.showToast('法力值不足！按 [X] 饮用法力药水');
      return;
    }

    this.heroMana -= eff.manaCost;
    this.skillCooldowns[skill.id] = eff.cooldown;
    this.heroSwingAnim = 0.3;

    if (this.heroGlbAnimator) {
      if (
        skill.kind === 'execute_slam' ||
        skill.kind === 'earthshatter' ||
        skill.kind === 'sunder_quake'
      ) {
        this.heroGlbAnimator.triggerAction('heavy_attack', {
          timeScale: 1.65,
          fadeIn: 0.06,
          forceRestart: true,
        });
      } else if (skill.kind === 'leap') {
        this.heroGlbAnimator.triggerAction('jump', {
          timeScale: 1.6,
          fadeIn: 0.05,
          forceRestart: true,
        });
      } else if (
        skill.kind === 'furious_charge' ||
        skill.kind === 'ancestral_totem' ||
        skill.kind === 'warcry'
      ) {
        this.heroGlbAnimator.triggerAction('charge', {
          timeScale: 1.55,
          fadeIn: 0.07,
          forceRestart: true,
        });
      } else {
        this.heroGlbAnimator.triggerAction('slash', {
          timeScale: 1.7,
          fadeIn: 0.06,
          forceRestart: true,
        });
      }
    }

    const { dx, dz, targetEnemy } = this.getAimDirection();
    this.heroYaw = Math.atan2(dx, dz);
    const baseAngle = Math.atan2(dx, dz);
    const colorHex = parseInt(skill.accentColor.slice(1), 16);
    const targetX = targetEnemy ? targetEnemy.x : this.heroX + dx * 6.8;
    const targetZ = targetEnemy ? targetEnemy.z : this.heroZ + dz * 6.8;

    this.callbacks.onLocalSkillCast?.({
      skillId: skill.id,
      x: this.heroX,
      z: this.heroZ,
      targetX,
      targetZ,
      accentColor: skill.accentColor,
      radius: eff.radius,
      kind: skill.kind,
    });

    switch (skill.kind) {
      // === MELEE CRESCENT SLASHES & HEAVY SLAMS ===
      case 'cleave':
      case 'soul_reap':
      case 'execute_slam':
      case 'smite': {
        this.audio.playSwing(true);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.32);
        const arc =
          skill.kind === 'execute_slam'
            ? Math.PI * 0.85
            : Math.PI * (1.15 + eff.extraProjectiles * 0.14);
        this.vfx.spawnSlashArc({
          x: this.heroX,
          z: this.heroZ,
          yaw: this.heroYaw,
          radius: eff.radius,
          arcAngle: arc,
          colorHex,
          hotHex: 0xfff0cc,
          duration: 0.36,
          tiltZ: skill.kind === 'execute_slam' ? 0.55 : 0.08,
        });
        if (eff.extraProjectiles > 0 || skill.kind === 'execute_slam') {
          this.vfx.spawnSlashArc({
            x: this.heroX,
            z: this.heroZ,
            yaw: this.heroYaw,
            radius: eff.radius * 1.12,
            arcAngle: arc * 0.9,
            colorHex,
            hotHex: 0xffffff,
            duration: 0.42,
            tiltZ: -0.45,
          });
        }
        const cx = this.heroX + dx * (eff.radius * 0.45);
        const cz = this.heroZ + dz * (eff.radius * 0.45);
        this.vfx.spawnShockwave({
          x: cx,
          z: cz,
          radius: eff.radius * 0.85,
          colorA: colorHex,
          duration: 0.36,
        });
        this.spawnParticles(cx, 1.0, cz, 22, colorHex, 7.5, 1.15);

        const hits = this.damageEnemiesInArea(
          cx,
          cz,
          eff.radius,
          eff.damageMult,
          true,
          eff.ailments,
          eff.staggerPower,
          skill.kind === 'execute_slam'
        );
        if (skill.kind === 'soul_reap' && hits > 0) {
          const heal = Math.round(this.heroStats.maxHp * 0.15);
          this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp + heal);
          this.emitDamageNumber(this.heroX, 2.3, this.heroZ, `+${heal}`, 'heal');
        }
        break;
      }

      // === WHIRLWIND & BONE STORM ===
      case 'whirlwind':
      case 'bone_storm': {
        const isBone = skill.kind === 'bone_storm';
        if (isBone) this.boneStormTimer = 1.65;
        else this.whirlwindTimer = 1.3;
        this.audio.playSwing(true);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.38);
        this.vfx.spawnSlashArc({
          x: this.heroX,
          z: this.heroZ,
          yaw: this.heroYaw,
          radius: eff.radius,
          arcAngle: Math.PI * 1.95,
          colorHex,
          hotHex: 0xffffff,
          duration: 0.55,
        });
        this.vfx.spawnShockwave({
          x: this.heroX,
          z: this.heroZ,
          radius: eff.radius,
          colorA: colorHex,
          duration: 0.55,
        });
        if (isBone) {
          this.vfx.spawnRuneSeal({
            x: this.heroX,
            z: this.heroZ,
            radius: eff.radius * 0.95,
            colorA: 0x26bf66,
            colorB: 0xd9ffe8,
            duration: 1.5,
          });
        }
        this.damageEnemiesInArea(
          this.heroX,
          this.heroZ,
          eff.radius,
          eff.damageMult,
          true,
          eff.ailments,
          eff.staggerPower
        );
        break;
      }

      // === MOVEMENT DASH / LEAP / BLINK SKILLS ===
      case 'leap':
      case 'furious_charge':
      case 'shield_charge':
      case 'arcane_blink':
      case 'shadow_step': {
        const isBlink = skill.kind === 'arcane_blink' || skill.kind === 'shadow_step';
        this.audio.playSpell(isBlink ? 'lightning' : 'fire');
        const oldX = this.heroX;
        const oldZ = this.heroZ;
        const dashDist = isBlink ? 8.2 : 7.0;

        if (isBlink) {
          this.vfx.spawnRuneSeal({
            x: oldX,
            z: oldZ,
            radius: eff.radius * 0.72,
            colorA: colorHex,
            duration: 0.6,
          });
          this.damageEnemiesInArea(oldX, oldZ, eff.radius * 0.75, eff.damageMult * 0.65, false, eff.ailments, eff.staggerPower * 0.5);
        }

        // Step cleanly along walkable line leaving spectral afterimages
        const steps = 6;
        for (let s = 1; s <= steps; s++) {
          const sx = oldX + dx * (dashDist * (s / steps));
          const sz = oldZ + dz * (dashDist * (s / steps));
          if (this.isWalkable(sx, sz)) {
            this.heroX = sx;
            this.heroZ = sz;
            if (s % 2 === 0) {
              this.vfx.spawnAfterimage(sx, sz, this.heroYaw, colorHex);
            }
          } else {
            break;
          }
        }
        this.heroInvuln = Math.max(this.heroInvuln, 0.3);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.42);
        this.vfx.spawnShockwave({
          x: this.heroX,
          z: this.heroZ,
          radius: eff.radius,
          colorA: colorHex,
          colorB: 0xffffff,
          duration: 0.46,
        });
        if (skill.kind === 'leap') {
          this.vfx.spawnGroundHazard({
            kind: 'fire',
            x: this.heroX,
            z: this.heroZ,
            radius: eff.radius * 0.65,
            duration: 3.2,
            damagePerTick: Math.round(this.heroStats.maxDamage * 0.45),
          });
        }
        this.spawnParticles(this.heroX, 0.7, this.heroZ, 24, colorHex, 8.2, 1.25);
        this.damageEnemiesInArea(
          this.heroX,
          this.heroZ,
          eff.radius,
          eff.damageMult,
          true,
          eff.ailments,
          eff.staggerPower
        );
        break;
      }

      // === POE2 TECTONIC FISSURES & WAVE SPIKES ===
      case 'earthshatter':
      case 'judgment_wave':
      case 'sunder_quake': {
        this.audio.playSwing(true);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.58);
        const lanes = skill.kind === 'sunder_quake' ? 5 : 3 + eff.extraProjectiles;
        const spread = skill.kind === 'sunder_quake' ? 0.42 : 0.3;
        const spikePts: { x: number; z: number; scale: number }[] = [];

        for (let l = 0; l < lanes; l++) {
          const ang = baseAngle + (l - (lanes - 1) / 2) * spread;
          for (let step = 1; step <= 4; step++) {
            const dist = step * (eff.radius * 0.38);
            const px = this.heroX + Math.sin(ang) * dist;
            const pz = this.heroZ + Math.cos(ang) * dist;
            spikePts.push({ x: px, z: pz, scale: 0.8 + step * 0.22 });
          }
        }
        this.vfx.spawnSpikeEruption({
          points: spikePts,
          colorHex: skill.kind === 'judgment_wave' ? 0xf2c94c : 0x3b221e,
          emissiveHex: colorHex,
          duration: 1.35,
        });

        const cx = this.heroX + dx * (eff.radius * 0.65);
        const cz = this.heroZ + dz * (eff.radius * 0.65);
        this.vfx.spawnShockwave({
          x: cx,
          z: cz,
          radius: eff.radius,
          colorA: colorHex,
          colorB: 0xfff0a6,
          duration: 0.55,
        });
        this.vfx.spawnGroundHazard({
          kind: skill.kind === 'judgment_wave' ? 'holy' : 'fire',
          x: cx,
          z: cz,
          radius: eff.radius * 0.72,
          duration: 4.0,
          damagePerTick: Math.round(this.heroStats.maxDamage * 0.52),
          healPerTick: skill.kind === 'judgment_wave' ? Math.round(this.heroStats.maxHp * 0.04) : 0,
        });
        this.damageEnemiesInArea(cx, cz, eff.radius, eff.damageMult, true, eff.ailments, eff.staggerPower);
        break;
      }

      // === MOLTEN STRIKE (5 ARCING MAGMA BALLS) ===
      case 'molten_strike': {
        this.audio.playSpell('fire');
        this.vfx.spawnSlashArc({
          x: this.heroX,
          z: this.heroZ,
          yaw: this.heroYaw,
          radius: 4.0,
          colorHex,
          duration: 0.28,
        });
        const count = 5 + eff.extraProjectiles;
        for (let i = 0; i < count; i++) {
          const ang = baseAngle + (i - (count - 1) / 2) * 0.26;
          const roll = this.rollPlayerDamage(eff.damageMult * 0.58);
          this.spawnProjectile({
            x: this.heroX + Math.sin(ang) * 1.0,
            z: this.heroZ + Math.cos(ang) * 1.0,
            vx: Math.sin(ang) * (14 + (i % 2) * 3),
            vz: Math.cos(ang) * (14 + (i % 2) * 3),
            fromPlayer: true,
            damage: roll.damage,
            isCrit: roll.isCrit,
            radius: 0.52,
            life: 0.95,
            pierce: false,
            aoeOnHit: 2.8,
            ailments: eff.ailments,
            staggerPower: eff.staggerPower * 0.45,
            colorHex,
            spawnFireOnHit: i === Math.floor(count / 2),
          });
        }
        break;
      }

      // === ANCESTRAL WAR TOTEM (BARBARIAN Q) ===
      case 'ancestral_totem': {
        this.audio.playSpell('holy');
        while (this.totems.length >= 2) {
          const old = this.totems.shift()!;
          this.entityGroup.remove(old.mesh);
        }
        const tx = this.heroX + dx * 2.8;
        const tz = this.heroZ + dz * 2.8;
        const mesh = buildAncestralTotem();
        mesh.position.set(tx, 0, tz);
        this.entityGroup.add(mesh);
        this.vfx.spawnRuneSeal({
          x: tx,
          z: tz,
          radius: 2.8,
          colorA: colorHex,
          duration: 1.0,
        });
        this.totems.push({
          mesh,
          x: tx,
          z: tz,
          life: 11.0,
          pulseTimer: 0.2,
          radius: eff.radius,
          damageMult: eff.damageMult,
          colorHex,
          ailments: eff.ailments,
        });
        break;
      }

      // === WARCRY / HOLY AURA / SERAPH NOVA / FROST NOVA / POISON NOVA ===
      case 'warcry':
      case 'holy_aura':
      case 'seraph_nova':
      case 'frost_nova':
      case 'poison_nova': {
        const audioKind =
          skill.kind === 'frost_nova'
            ? 'ice'
            : skill.kind === 'poison_nova'
              ? 'poison'
              : 'holy';
        this.audio.playSpell(audioKind);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.36);

        if (skill.kind === 'warcry' || skill.kind === 'holy_aura') {
          const pct = skill.kind === 'holy_aura' ? 0.32 : 0.28;
          const healAmt = Math.round(this.heroStats.maxHp * pct);
          this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp + healAmt);
          this.heroFuryBuffTimer = 8.0;
          this.emitDamageNumber(this.heroX, 2.3, this.heroZ, `+${healAmt}`, 'heal');
        }

        this.vfx.spawnShockwave({
          x: this.heroX,
          z: this.heroZ,
          radius: eff.radius,
          colorA: colorHex,
          colorB: 0xffffff,
          duration: 0.58,
        });
        this.vfx.spawnRuneSeal({
          x: this.heroX,
          z: this.heroZ,
          radius: eff.radius * 0.85,
          colorA: colorHex,
          duration: 0.85,
        });

        if (skill.kind === 'poison_nova' || skill.kind === 'frost_nova') {
          this.vfx.spawnGroundHazard({
            kind: skill.kind === 'frost_nova' ? 'frost' : 'poison',
            x: this.heroX,
            z: this.heroZ,
            radius: eff.radius * 0.72,
            duration: 4.5,
            damagePerTick: Math.round(this.heroStats.maxDamage * 0.45),
          });
        }

        this.spawnParticles(this.heroX, 1.2, this.heroZ, 28, colorHex, 7.6, 1.15);
        this.damageEnemiesInArea(
          this.heroX,
          this.heroZ,
          eff.radius,
          eff.damageMult,
          true,
          eff.ailments,
          eff.staggerPower
        );
        break;
      }

      // === PROJECTILE SPELLS (FIREBALL, BONE SPEAR, HOLY JAVELIN, BALL LIGHTNING, FROZEN ORB) ===
      case 'fireball':
      case 'bone_spear':
      case 'holy_javelin':
      case 'ball_lightning':
      case 'frozen_orb': {
        const audioKind =
          skill.kind === 'fireball'
            ? 'fire'
            : skill.kind === 'frozen_orb'
              ? 'ice'
              : skill.kind === 'ball_lightning'
                ? 'lightning'
                : skill.kind === 'holy_javelin'
                  ? 'holy'
                  : 'poison';
        this.audio.playSpell(audioKind);

        const baseCount = skill.kind === 'frozen_orb' ? 5 : 1;
        const count = baseCount + eff.extraProjectiles;
        const spread = skill.kind === 'frozen_orb' ? 0.22 : 0.16;
        const speed =
          skill.kind === 'ball_lightning'
            ? 8.5
            : skill.kind === 'frozen_orb'
              ? 16
              : 24;

        for (let i = 0; i < count; i++) {
          const ang = baseAngle + (i - (count - 1) / 2) * spread;
          const perMult = baseCount > 1 ? eff.damageMult * 0.62 : eff.damageMult;
          const roll = this.rollPlayerDamage(perMult);
          this.spawnProjectile({
            x: this.heroX + Math.sin(ang) * 1.0,
            z: this.heroZ + Math.cos(ang) * 1.0,
            vx: Math.sin(ang) * speed,
            vz: Math.cos(ang) * speed,
            fromPlayer: true,
            damage: roll.damage,
            isCrit: roll.isCrit,
            radius:
              skill.kind === 'ball_lightning'
                ? 0.85
                : skill.kind === 'fireball'
                  ? 0.68
                  : 0.56,
            life: skill.kind === 'ball_lightning' ? 2.8 : 1.5,
            pierce:
              skill.kind === 'bone_spear' ||
              skill.kind === 'holy_javelin' ||
              skill.kind === 'frozen_orb' ||
              skill.kind === 'ball_lightning',
            aoeOnHit: skill.kind === 'fireball' ? eff.radius : 1.8,
            ailments: eff.ailments,
            staggerPower: eff.staggerPower,
            colorHex,
            zapInterval: skill.kind === 'ball_lightning' ? 0.34 : undefined,
            zapTimer: 0.1,
            spawnFireOnHit: skill.kind === 'fireball',
          });
        }
        break;
      }

      // === JAGGED 3D CHAIN LIGHTNING ===
      case 'lightning': {
        this.audio.playSpell('lightning');
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.28);
        const maxBounces = 5 + Math.floor(rank / 2) + eff.extraProjectiles;
        const hitIds = new Set<number>();
        let prevPos = new THREE.Vector3(this.heroX, 1.45, this.heroZ);

        for (let b = 0; b < maxBounces; b++) {
          let best: ActiveEnemy | null = null;
          let bestD = eff.radius;
          for (const e of this.enemies) {
            if (e.koTimer > 0 || hitIds.has(e.id)) continue;
            const d = Math.hypot(e.x - prevPos.x, e.z - prevPos.z);
            if (d < bestD) {
              bestD = d;
              best = e;
            }
          }
          if (!best) {
            if (b === 0) {
              // Dramatic forward bolt even if cast into open ground
              const end = new THREE.Vector3(
                this.heroX + dx * eff.radius,
                1.1,
                this.heroZ + dz * eff.radius
              );
              this.vfx.spawnLightningBolt({
                from: prevPos,
                to: end,
                colorHex,
                thickness: 0.11,
                duration: 0.3,
              });
              this.vfx.spawnShockwave({
                x: end.x,
                z: end.z,
                radius: 2.8,
                colorA: colorHex,
                duration: 0.32,
              });
            }
            break;
          }
          hitIds.add(best.id);
          const nextPos = new THREE.Vector3(best.x, best.isBoss ? 2.2 : 1.25, best.z);
          this.vfx.spawnLightningBolt({
            from: prevPos,
            to: nextPos,
            colorHex,
            thickness: 0.12,
            duration: 0.3,
          });
          this.vfx.spawnHitImpact(nextPos.x, nextPos.y, nextPos.z, colorHex, true);
          const roll = this.rollPlayerDamage(eff.damageMult * Math.pow(0.92, b));
          this.applyDamageToEnemy(best, roll.damage, roll.isCrit, false, eff.ailments, eff.staggerPower);
          prevPos = nextPos;
        }
        break;
      }

      // === FLAME WALL / INCINERATE BEAM ===
      case 'flame_wall':
      case 'incinerate_beam': {
        this.audio.playSpell('fire');
        const cx = this.heroX + dx * 4.5;
        const cz = this.heroZ + dz * 4.5;
        this.vfx.spawnFlameWall({
          x: cx,
          z: cz,
          yaw:
            skill.kind === 'flame_wall'
              ? this.heroYaw
              : this.heroYaw + Math.PI / 2,
          width: eff.radius * 1.45,
          height: skill.kind === 'incinerate_beam' ? 2.4 : 3.2,
          duration: skill.kind === 'flame_wall' ? 5.2 : 1.1,
          colorA: 0xff4512,
          colorB: 0xffe478,
        });
        this.vfx.spawnGroundHazard({
          kind: 'fire',
          x: cx,
          z: cz,
          radius: eff.radius * 0.72,
          duration: skill.kind === 'flame_wall' ? 5.2 : 2.5,
          damagePerTick: Math.round(this.heroStats.maxDamage * eff.damageMult * 0.38),
        });
        this.damageEnemiesInArea(cx, cz, eff.radius * 0.85, eff.damageMult * 0.75, false, eff.ailments, eff.staggerPower);
        break;
      }

      // === SKY STRIKE ULTIMATES (METEOR, GLACIAL COMET, HEAVEN'S FIST, CATACLYSM LIGHT) ===
      case 'meteor':
      case 'glacial_comet':
      case 'heavens_fist':
      case 'cataclysm_light': {
        const isIce = skill.kind === 'glacial_comet';
        const isHoly = skill.kind === 'heavens_fist' || skill.kind === 'cataclysm_light';
        this.audio.playSpell(isIce ? 'ice' : isHoly ? 'holy' : 'fire');
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.65);

        const strikes = skill.kind === 'cataclysm_light' ? 5 : 1 + Math.min(2, eff.extraProjectiles);
        for (let s = 0; s < strikes; s++) {
          const sx = s === 0 ? targetX : targetX + (Math.random() - 0.5) * 9.5;
          const sz = s === 0 ? targetZ : targetZ + (Math.random() - 0.5) * 9.5;
          this.vfx.spawnSkyBeam({
            x: sx,
            z: sz,
            radius: isHoly ? 1.8 : 2.2,
            colorA: colorHex,
            colorB: 0xffffff,
            duration: 0.68,
          });
          this.vfx.spawnRuneSeal({
            x: sx,
            z: sz,
            radius: eff.radius * 0.9,
            colorA: colorHex,
            duration: 1.15,
          });
          this.vfx.spawnShockwave({
            x: sx,
            z: sz,
            radius: eff.radius,
            colorA: colorHex,
            colorB: 0xffffff,
            duration: 0.62,
          });
          this.spawnParticles(sx, 1.4, sz, 26, colorHex, 9.2, 1.4);
          this.damageEnemiesInArea(
            sx,
            sz,
            eff.radius * (s === 0 ? 1.0 : 0.72),
            eff.damageMult * (s === 0 ? 1.0 : 0.65),
            true,
            eff.ailments,
            eff.staggerPower
          );
        }

        if (skill.kind === 'meteor' || isIce) {
          this.vfx.spawnGroundHazard({
            kind: isIce ? 'frost' : 'fire',
            x: targetX,
            z: targetZ,
            radius: eff.radius * 0.78,
            duration: 5.0,
            damagePerTick: Math.round(this.heroStats.maxDamage * 0.62),
          });
        }
        if (skill.kind === 'heavens_fist') {
          // 8-way holy bolt burst
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const roll = this.rollPlayerDamage(eff.damageMult * 0.42);
            this.spawnProjectile({
              x: targetX,
              z: targetZ,
              vx: Math.sin(a) * 18,
              vz: Math.cos(a) * 18,
              fromPlayer: true,
              damage: roll.damage,
              isCrit: roll.isCrit,
              radius: 0.42,
              life: 0.8,
              pierce: true,
              aoeOnHit: 1.2,
              ailments: eff.ailments,
              staggerPower: 6,
              colorHex,
            });
          }
        }
        break;
      }

      // === PERSISTENT ZONES (CONSECRATION, BLIGHT POOL, DECREPIFY CURSE) ===
      case 'consecration':
      case 'blight_pool':
      case 'decrepify_curse': {
        const isHoly = skill.kind === 'consecration';
        const isCurse = skill.kind === 'decrepify_curse';
        this.audio.playSpell(isHoly ? 'holy' : 'poison');
        const cx = isHoly ? this.heroX : targetX;
        const cz = isHoly ? this.heroZ : targetZ;
        this.vfx.spawnGroundHazard({
          kind: isHoly ? 'holy' : isCurse ? 'curse' : 'poison',
          x: cx,
          z: cz,
          radius: eff.radius,
          duration: 6.5,
          damagePerTick: Math.round(this.heroStats.maxDamage * eff.damageMult * 0.44),
          healPerTick: isHoly ? Math.round(this.heroStats.maxHp * 0.055) : 0,
        });
        this.vfx.spawnShockwave({
          x: cx,
          z: cz,
          radius: eff.radius,
          colorA: colorHex,
          duration: 0.5,
        });
        this.damageEnemiesInArea(cx, cz, eff.radius, eff.damageMult * 0.6, false, eff.ailments, eff.staggerPower);
        break;
      }

      // === BONE PRISON & CORPSE BLAST ===
      case 'bone_prison':
      case 'corpse_blast': {
        this.audio.playSpell(skill.kind === 'corpse_blast' ? 'fire' : 'poison');
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.45);
        if (skill.kind === 'bone_prison') {
          const ringPts: { x: number; z: number; scale: number }[] = [];
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            ringPts.push({
              x: targetX + Math.cos(a) * (eff.radius * 0.65),
              z: targetZ + Math.sin(a) * (eff.radius * 0.65),
              scale: 1.15,
            });
          }
          this.vfx.spawnSpikeEruption({
            points: ringPts,
            colorHex: 0xd9d3c3,
            emissiveHex: 0x4ef588,
            duration: 2.2,
          });
        } else {
          // Chain blood-flame detonations
          for (let k = 0; k < 3; k++) {
            const ox = k === 0 ? 0 : (Math.random() - 0.5) * 6.5;
            const oz = k === 0 ? 0 : (Math.random() - 0.5) * 6.5;
            this.vfx.spawnShockwave({
              x: targetX + ox,
              z: targetZ + oz,
              radius: eff.radius * 0.82,
              colorA: 0xd92647,
              colorB: 0xffa652,
              duration: 0.48,
            });
          }
        }
        this.spawnParticles(targetX, 1.3, targetZ, 28, colorHex, 8.6, 1.35);
        this.damageEnemiesInArea(targetX, targetZ, eff.radius, eff.damageMult, true, eff.ailments, eff.staggerPower);
        break;
      }

      // === SUMMON SKELETON ===
      case 'summon_skeleton': {
        this.audio.playSpell('poison');
        const maxSkels = 2 + rank;
        while (this.skeletons.length >= maxSkels) {
          const old = this.skeletons.shift()!;
          this.entityGroup.remove(old.mesh);
        }
        const sx = this.heroX + (Math.random() - 0.5) * 3.2;
        const sz = this.heroZ + (Math.random() - 0.5) * 3.2;
        const skelMesh = buildAlliedSkeletonModel(this.shadowTex);
        skelMesh.position.set(sx, 0, sz);
        this.entityGroup.add(skelMesh);
        this.skeletons.push({
          mesh: skelMesh,
          x: sx,
          z: sz,
          life: 32,
          attackCd: 0.4,
          damage: Math.round(this.heroStats.maxDamage * (0.7 + rank * 0.16)),
        });
        this.vfx.spawnRuneSeal({
          x: sx,
          z: sz,
          radius: 2.4,
          colorA: colorHex,
          duration: 0.65,
        });
        this.spawnParticles(sx, 0.8, sz, 16, colorHex, 4.8, 0.9);
        break;
      }

      // === BLESSED HAMMER ===
      case 'blessed_hammer': {
        this.audio.playSpell('holy');
        const count = 2 + Math.min(2, Math.floor(rank / 2)) + eff.extraProjectiles;
        for (let i = 0; i < count; i++) {
          const hammerMesh = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.48, 0),
            new THREE.MeshBasicMaterial({ color: colorHex })
          );
          hammerMesh.position.set(this.heroX, 1.25, this.heroZ);
          this.vfxGroup.add(hammerMesh);
          const roll = this.rollPlayerDamage(eff.damageMult);
          this.hammers.push({
            mesh: hammerMesh,
            angle: (i / count) * Math.PI * 2,
            radius: 1.5,
            life: 3.6,
            damage: roll.damage,
            isCrit: roll.isCrit,
            ailments: eff.ailments,
            staggerPower: eff.staggerPower,
            hitCooldown: new Map(),
          });
        }
        break;
      }

      default:
        break;
    }

    this.emitHudSnapshot();
  }

  private spawnProjectile(
    cfg: Omit<ActiveProjectile, 'mesh' | 'shaderMat' | 'y' | 'hitIds'>
  ) {
    let mesh: THREE.Object3D;
    let shaderMat: THREE.ShaderMaterial | undefined;

    if (cfg.fromPlayer && cfg.radius >= 0.5) {
      const orb = createVolumetricOrbMesh(cfg.radius * 0.78, cfg.colorHex, 0xffffff, 1.15);
      mesh = orb.mesh;
      shaderMat = orb.material;
    } else {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.radius * 0.68, 9, 8),
        new THREE.MeshBasicMaterial({ color: cfg.colorHex })
      );
    }

    mesh.position.set(cfg.x, 1.25, cfg.z);
    this.vfxGroup.add(mesh);
    this.projectiles.push({
      ...cfg,
      mesh,
      shaderMat,
      y: 1.25,
      hitIds: new Set(),
    });
  }

  private damageEnemiesInArea(
    cx: number,
    cz: number,
    radius: number,
    skillMultiplier: number,
    applyKnockback: boolean,
    ailments: AilmentType[] = [],
    staggerPower = 14,
    executeBonus = false
  ): number {
    let anyCrit = false;
    let hitCount = 0;
    const furyBoost = this.heroFuryBuffTimer > 0 ? 1.28 : 1.0;

    for (const enemy of this.enemies) {
      if (enemy.koTimer > 0) continue;
      const dist = Math.hypot(enemy.x - cx, enemy.z - cz);
      if (dist <= radius + enemy.radius) {
        let execMult = 1.0;
        if (executeBonus && (enemy.hp / enemy.maxHp < 0.55 || enemy.stunTimer > 0)) {
          execMult = 1.6;
        }
        const res = calculateDamage({
          minDamage: this.heroStats.minDamage,
          maxDamage: this.heroStats.maxDamage,
          critChance: this.heroStats.critChance,
          skillMultiplier: skillMultiplier * furyBoost * execMult,
          skillPowerPct: this.heroStats.skillPower,
          targetArmor: enemy.armor,
        });
        this.applyDamageToEnemy(
          enemy,
          res.damage,
          res.isCrit,
          applyKnockback,
          ailments,
          staggerPower
        );
        if (res.isCrit) anyCrit = true;
        hitCount++;
      }
    }
    if (hitCount > 0) {
      this.audio.playHit(anyCrit);
      if (anyCrit) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.24);
      }
    }
    return hitCount;
  }

  private applyDamageToEnemy(
    enemy: ActiveEnemy,
    rawDamage: number,
    isCrit: boolean,
    knockback: boolean,
    ailments: AilmentType[] = [],
    staggerPower = 12
  ) {
    if (enemy.koTimer > 0) return;

    // Apply PoE2 Ailment & Stunned damage amplification (Shock +30%, Heavy Stun +35%)
    const activeAilments = Object.keys(enemy.ailments).filter(
      (k) => (enemy.ailments[k as AilmentType] ?? 0) > 0
    ) as AilmentType[];
    const amp = computeAilmentDamageBonus(activeAilments, enemy.stunTimer > 0);
    // Apply Dark Abyss Boss passive resistances (e.g. Boss I All-Resist, Boss VI Physical Reduction)
    let resistMult = 1;
    if (enemy.bossDef?.allResistPct) {
      resistMult *= 1 - enemy.bossDef.allResistPct;
    }
    if (enemy.bossDef?.physicalDamageReduction && ailments.length === 0) {
      resistMult *= 1 - enemy.bossDef.physicalDamageReduction;
    }
    const damage = Math.max(1, Math.round(rawDamage * amp * resistMult));

    enemy.hp -= damage;
    enemy.hitFlashTimer = 0.075;

    // Apply new elemental ailments
    for (const a of ailments) {
      enemy.ailments[a] = Math.max(enemy.ailments[a] ?? 0, a === 'shock' ? 4.5 : 4.0);
    }

    // PoE2 Heavy-Stun / Stagger accumulation
    if (enemy.stunTimer <= 0 && staggerPower > 0) {
      enemy.stagger += staggerPower * (isCrit ? 1.35 : 1.0);
      if (enemy.stagger >= enemy.maxStagger) {
        enemy.stagger = 0;
        enemy.stunTimer = enemy.isBoss ? 3.2 : 1.8;
        enemy.windupTimer = 0;
        enemy.chargeTime = 0;
        if (enemy.telegraphMesh) {
          this.vfxGroup.remove(enemy.telegraphMesh);
          enemy.telegraphMesh = undefined;
        }
        this.vfx.spawnShockwave({
          x: enemy.x,
          z: enemy.z,
          radius: enemy.isBoss ? 5.5 : 2.8,
          colorA: 0xffd24d,
          colorB: 0xffffff,
          duration: 0.5,
        });
        this.emitDamageNumber(
          enemy.x,
          enemy.isBoss ? 4.2 : 2.5,
          enemy.z,
          '重击失衡！',
          'crit'
        );
      }
    }

    if (this.heroStats.lifeSteal > 0) {
      const leach = Math.max(1, Math.round(damage * (this.heroStats.lifeSteal / 100)));
      this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp + leach);
    }

    if (knockback && !enemy.isBoss) {
      const len = Math.max(0.1, Math.hypot(enemy.x - this.heroX, enemy.z - this.heroZ));
      enemy.vx += ((enemy.x - this.heroX) / len) * 6.5;
      enemy.vz += ((enemy.z - this.heroZ) / len) * 6.5;
    }

    this.vfx.spawnHitImpact(
      enemy.x,
      enemy.isBoss ? 2.0 : 1.25,
      enemy.z,
      isCrit ? 0xffd24d : 0xff5a33,
      isCrit
    );
    this.spawnParticles(
      enemy.x,
      1.2,
      enemy.z,
      isCrit ? 14 : 6,
      isCrit ? 0xffd24d : 0xd93829,
      isCrit ? 7.2 : 4.4,
      isCrit ? 1.15 : 0.78
    );
    this.emitDamageNumber(
      enemy.x,
      enemy.isBoss ? 3.8 : 2.1,
      enemy.z,
      isCrit ? `${damage}!` : `${damage}`,
      isCrit ? 'crit' : 'normal'
    );

    if (enemy.syncKey) {
      this.callbacks.onLocalEntityDamage?.({
        syncKey: enemy.syncKey,
        damage,
        maxHp: enemy.maxHp,
        baseMaxHp: enemy.baseMaxHp,
        isBoss: enemy.isBoss,
        isCrit,
        x: enemy.x,
        z: enemy.z,
        abyssZoneOrder: enemy.abyssZoneOrder,
      });
    }

    if (enemy.hp <= 0) {
      this.handleEnemyKilled(enemy);
    }
  }

  private handleEnemyKilled(enemy: ActiveEnemy) {
    enemy.hp = 0;
    enemy.koTimer = 0.38;
    if (enemy.telegraphMesh) {
      this.vfxGroup.remove(enemy.telegraphMesh);
      enemy.telegraphMesh = undefined;
    }

    this.comboCount += 1;
    this.maxCombo = Math.max(this.maxCombo, this.comboCount);
    this.comboTimer = 4.5;

    const xpBase = enemy.isBoss ? 340 : enemy.isElite ? 98 : 36;
    const goldBase = enemy.isBoss ? 520 : enemy.isElite ? 115 : 30;
    const mult =
      this.mode === 'dungeon'
        ? 1 + this.dungeonTier * 0.28
        : 1 + this.actIndex * 0.4;

    this.callbacks.onXpGained(Math.round(xpBase * mult));
    this.callbacks.onGoldGained(Math.round(goldBase * mult));

    this.hitstopTimer = Math.max(this.hitstopTimer, enemy.isBoss ? 0.085 : 0.035);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + (enemy.isBoss ? 0.78 : 0.18));
    this.spawnParticles(
      enemy.x,
      1.1,
      enemy.z,
      enemy.isBoss ? 40 : 16,
      enemy.isBoss ? 0xff9838 : 0xb32424,
      enemy.isBoss ? 10.0 : 5.8,
      enemy.isBoss ? 1.55 : 1.0
    );

    const dropChance = enemy.isBoss ? 1.0 : enemy.isElite ? 0.85 : 0.34;
    const dropCount = enemy.isBoss ? 3 : 1;
    for (let i = 0; i < dropCount; i++) {
      if (Math.random() <= dropChance) {
        const item = generateLootDrop({
          level: this.saveState.level,
          source: enemy.isBoss ? 'boss' : enemy.isElite ? 'elite' : 'normal',
          classId: this.saveState.classId,
          dungeonTier: this.mode === 'dungeon' ? this.dungeonTier : 0,
        });
        const ox = (Math.random() - 0.5) * 2.4;
        const oz = (Math.random() - 0.5) * 2.4;
        this.spawnGroundLoot(item, enemy.x + ox, enemy.z + oz);
      }
    }

    if (enemy.isBoss) {
      this.audio.playLevelUp();
      this.vfx.spawnShockwave({
        x: enemy.x,
        z: enemy.z,
        radius: 12,
        colorA: enemy.bossDef?.emissiveColor ?? 0xffaa33,
        colorB: 0xffffff,
        duration: 0.85,
      });
      if (this.mode === 'campaign') {
        this.callbacks.onActBossDefeated(this.actIndex, enemy.bossDef?.id ?? 'boss');
        const act = ACTS[this.actIndex];
        this.runOutcome = {
          victory: true,
          headline: `${act.roman}通关 · ${act.boss.name}已伏诛`,
          subtitle: act.boss.defeatQuote,
          clearTimeSec: Math.round(this.runTimeSec),
          kills: this.stageKills + 1,
          maxCombo: this.maxCombo,
          highTierLoot: this.highTierLootThisRun,
        };
      } else if (this.mode === 'boss_arena') {
        this.callbacks.onActBossDefeated(this.actIndex, enemy.bossDef?.id ?? 'pinnacle_boss');
        this.runOutcome = {
          victory: true,
          headline: `魔神试炼胜利 · ${enemy.name}已伏诛`,
          subtitle:
            enemy.bossDef?.defeatQuote ?? '远古骨骼魔神在你的圣火之下轰然崩解！',
          clearTimeSec: Math.round(this.runTimeSec),
          kills: 1,
          maxCombo: this.maxCombo,
          highTierLoot: Math.max(1, this.highTierLootThisRun),
        };
      } else if (this.mode === 'dark_abyss') {
        const order = enemy.abyssZoneOrder ?? 1;
        this.abyssDefeatedOrders.add(order);
        this.stageKills = this.abyssDefeatedOrders.size;
        this.callbacks.onActBossDefeated(this.actIndex, enemy.bossDef?.id ?? `abyss_boss_${order}`);
        const zone = DARK_ABYSS_ZONES.find((z) => z.order === order);
        if (this.abyssDefeatedOrders.size >= DARK_ABYSS_ZONES.length) {
          this.runOutcome = {
            victory: true,
            headline: '黑暗深渊征服 · 八狱锁链全碎',
            subtitle: '深渊终将铭记挑战者的名字。你已打破八位主宰的枷锁！',
            clearTimeSec: Math.round(this.runTimeSec),
            kills: this.abyssDefeatedOrders.size,
            maxCombo: this.maxCombo,
            highTierLoot: Math.max(3, this.highTierLootThisRun),
          };
          window.setTimeout(() => {
            if (!this.disposed && this.runOutcome?.victory) {
              this.setScreenState('gameover');
            }
          }, 1100);
        } else {
          this.showToast(
            `第 ${zone?.roman ?? order} 狱锁链已碎！${enemy.name}伏诛（已征服 ${this.abyssDefeatedOrders.size}/8，沿石桥继续深入或按 N 传送）`
          );
        }
      } else {
        this.callbacks.onDungeonCleared(this.dungeonTier);
        this.runOutcome = {
          victory: true,
          headline: `第 ${this.dungeonTier} 层秘境地下城征服`,
          subtitle: '裂隙守护者已化为灰烬，更深层的宝藏等待开启！',
          clearTimeSec: Math.round(this.runTimeSec),
          kills: this.stageKills + 1,
          maxCombo: this.maxCombo,
          highTierLoot: this.highTierLootThisRun,
        };
      }
      if (this.mode !== 'dark_abyss') {
        window.setTimeout(() => {
          if (!this.disposed && this.runOutcome?.victory) {
            this.setScreenState('gameover');
          }
        }, 950);
      }
    } else {
      if (this.mode !== 'dark_abyss') {
        this.stageKills += 1;
        if (this.isCoopAuthoritative() && !this.bossSpawned && this.stageKills >= this.stageKillGoal) {
          this.spawnStageBoss();
        }
      }
    }
  }

  private spawnGroundLoot(item: EquipmentItem, x: number, z: number) {
    const meta = RARITY_META[item.rarity];
    const isHigh = item.rarity === 'unique' || item.rarity === 'set';
    const mesh = buildLootDropMesh(meta.beamHex, isHigh);
    mesh.position.set(x, 0, z);
    this.entityGroup.add(mesh);
    this.groundLoot.push({ id: item.id, item, mesh, x, z, age: 0 });
    this.audio.playLootDrop(isHigh);
  }

  private damageHero(rawDamage: number) {
    if (this.screenState !== 'playing' || this.heroInvuln > 0) return;
    const armorFactor = 100 / (100 + this.heroStats.armor * 0.85);
    const resistFactor = 1 - this.heroStats.resistAll / 100;
    const dmg = Math.max(1, Math.round(rawDamage * armorFactor * resistFactor));

    this.heroHp = Math.max(0, this.heroHp - dmg);
    this.heroHitFlash = 0.08;
    this.heroInvuln = 0.25;
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.34);
    this.audio.playHit(true);
    if (this.heroGlbAnimator) {
      this.heroGlbAnimator.triggerAction('hit', {
        timeScale: 1.4,
        fadeIn: 0.06,
        forceRestart: false,
      });
    }
    this.spawnParticles(this.heroX, 1.1, this.heroZ, 12, 0xff2233, 5.2, 0.9);
    this.emitDamageNumber(this.heroX, 2.2, this.heroZ, `-${dmg}`, 'enemyHit');

    if (this.heroHp <= 0) {
      const boss = this.enemies.find((e) => e.isBoss && e.koTimer === 0);
      this.runOutcome = {
        victory: false,
        headline: '英雄陨落 · 黑暗笼罩庇护之地',
        subtitle: '在篝火旁重整装备与药水，善用 Shift 翻滚躲避魔神重击。',
        clearTimeSec: Math.round(this.runTimeSec),
        kills: this.stageKills,
        maxCombo: this.maxCombo,
        highTierLoot: this.highTierLootThisRun,
        bossHpPctRemaining: boss ? Math.round((boss.hp / boss.maxHp) * 100) : undefined,
      };
      this.setScreenState('gameover');
    }
  }

  private emitDamageNumber(
    wx: number,
    wy: number,
    wz: number,
    value: string,
    kind: DamageNumberEvent['kind']
  ) {
    _v3B.set(wx, wy, wz).project(this.camera);
    if (_v3B.z < -1 || _v3B.z > 1) return;
    const xPct = (_v3B.x * 0.5 + 0.5) * 100;
    const yPct = (-_v3B.y * 0.5 + 0.5) * 100;
    if (xPct < 5 || xPct > 95 || yPct < 5 || yPct > 90) return;
    this.callbacks.onDamageNumber({
      id: this.dmgSeq++,
      x: xPct,
      y: yPct,
      value,
      kind,
    });
  }

  private isWalkable(x: number, z: number): boolean {
    if (this.mode === 'dark_abyss') {
      return isDarkAbyssWalkable(x, z);
    }
    if (this.mode === 'campaign' || this.mode === 'boss_arena') {
      return Math.hypot(x, z) <= this.worldRadius - 1.5;
    }
    if (!this.dungeonGrid) return true;
    const { width, height, tileSize, cells } = this.dungeonGrid;
    const gx = Math.round(x / tileSize + Math.floor(width / 2));
    const gy = Math.round(z / tileSize + Math.floor(height / 2));
    if (gx < 0 || gx >= width || gy < 0 || gy >= height) return false;
    return cells[gy][gx] > 0;
  }

  private bindEvents() {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      if (!this.keysHeld.has(code)) {
        this.keysJustPressed.add(code);
      }
      this.keysHeld.add(code);

      if (this.screenState === 'playing') {
        if (code === 'Space') {
          e.preventDefault();
          this.attackBufferTimer = 0.14;
        } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
          e.preventDefault();
          this.triggerDodgeRoll();
        } else if (code === 'Digit1') this.triggerSkillBySlot(0);
        else if (code === 'Digit2') this.triggerSkillBySlot(1);
        else if (code === 'Digit3') this.triggerSkillBySlot(2);
        else if (code === 'Digit4') this.triggerSkillBySlot(3);
        else if (code === 'Digit5') this.triggerSkillBySlot(4);
        else if (code === 'KeyQ') this.triggerSkillBySlot(5);
        else if (code === 'KeyE') this.triggerSkillBySlot(6);
        else if (code === 'KeyR') this.triggerSkillBySlot(7);
        else if (code === 'KeyF') this.triggerSkillBySlot(8);
        else if (code === 'KeyV') this.triggerSkillBySlot(9);
        else if (code === 'KeyZ') this.usePotion('hp');
        else if (code === 'KeyX') this.usePotion('mana');
        else if (code === 'KeyC') this.pickupNearestLoot();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keysHeld.delete(e.code);
    };

    const onBlur = () => {
      this.keysHeld.clear();
      this.keysJustPressed.clear();
      this.mouseDown = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (this.screenState !== 'playing') return;
      if (e.button !== 0) return;
      this.mouseDown = true;
      this.pointerClientX = e.clientX;
      this.pointerClientY = e.clientY;
      this.handleCanvasClick(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      this.pointerClientX = e.clientX;
      this.pointerClientY = e.clientY;
    };

    const onPointerUp = () => {
      this.mouseDown = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
    this.renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer?.setSize(w, h);
      this.renderFrame();
    });
    this.resizeObserver.observe(this.container);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
      this.renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      this.resizeObserver?.disconnect();
    };
  }

  private cleanupListeners: () => void = () => {};

  private screenToGround(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_groundPlane, _v3A);
    return hit ? hit.clone() : null;
  }

  private handleCanvasClick(clientX: number, clientY: number) {
    const pt = this.screenToGround(clientX, clientY);
    if (!pt) return;

    for (const l of this.groundLoot) {
      if (Math.hypot(l.x - pt.x, l.z - pt.z) < 2.2) {
        if (Math.hypot(l.x - this.heroX, l.z - this.heroZ) < 5.0) {
          this.pickupNearestLoot();
          return;
        }
        this.moveTarget = { x: l.x, z: l.z };
        return;
      }
    }

    for (const e of this.enemies) {
      if (e.koTimer > 0) continue;
      if (Math.hypot(e.x - pt.x, e.z - pt.z) < e.radius + 1.8) {
        this.heroYaw = Math.atan2(e.x - this.heroX, e.z - this.heroZ);
        const range = CLASSES[this.saveState.classId].basicAttackRange;
        if (Math.hypot(e.x - this.heroX, e.z - this.heroZ) <= range + e.radius + 0.8) {
          this.attackBufferTimer = 0.14;
          this.moveTarget = null;
        } else {
          this.moveTarget = { x: e.x, z: e.z };
        }
        return;
      }
    }

    this.moveTarget = { x: pt.x, z: pt.z };
    this.vfx.spawnShockwave({
      x: pt.x,
      z: pt.z,
      radius: 1.15,
      colorA: 0xd4b26a,
      duration: 0.26,
    });
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick() {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.screenState === 'title') {
      this.updateTitleScene(dt);
    } else if (this.screenState === 'playing') {
      this.updateGameplay(dt);
    }

    this.vfx.update(dt, this.heroX, this.heroZ);
    this.updateParticles(dt);
    this.keysJustPressed.clear();

    this.renderFrame();
    this.scheduleNextFrame();
  }

  private updateTitleScene(dt: number) {
    this.titleOrbitAngle += dt * 0.18;
    const r = 10.6;
    const targetX = Math.sin(this.titleOrbitAngle) * r + 3.2;
    const targetZ = Math.cos(this.titleOrbitAngle) * r + 4.4;
    this.camera.position.set(targetX, 5.7 + Math.sin(this.titleOrbitAngle * 0.7) * 0.45, targetZ);
    this.camera.lookAt(-0.9, 1.85, 3.6);

    // Frame the selected hero clearly beside the crackling bonfire (never overlapping the flame behind his head)
    this.heroRig.root.position.set(2.55, 0, 4.45);
    this.heroRig.root.rotation.y = Math.sin(this.titleOrbitAngle * 0.8) * 0.3 + 0.15;
    this.heroLight.position.set(2.55, 3.4, 5.2);
    if (this.heroGlbAnimator) {
      this.heroGlbAnimator.setLocomotion(false);
      this.heroGlbAnimator.setStatusGlow(0, false);
      this.heroGlbAnimator.update(dt);
    }

    const tSec = performance.now() * 0.001;
    this.animatedFlames.forEach((fl, idx) => {
      const mat = fl.userData?.flameMaterial as THREE.ShaderMaterial | undefined;
      if (mat?.uniforms?.uTime) {
        mat.uniforms.uTime.value = tSec + idx * 1.37;
      } else {
        fl.scale.set(1, 0.88 + Math.sin(tSec * 15 + idx * 1.7) * 0.16, 1);
      }
    });
    this.bonfireLight.intensity = 7.2 + Math.sin(tSec * 16) * 1.3;

    if (Math.random() < 0.45) {
      this.spawnParticles(0, 1.3, 2.2, 1, 0xff7a29, 1.35, 0.62);
    }
  }

  private updateGameplay(dt: number) {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    this.runTimeSec += dt;
    this.heroInvuln = Math.max(0, this.heroInvuln - dt);
    this.heroAttackCd = Math.max(0, this.heroAttackCd - dt);
    this.heroSwingAnim = Math.max(0, this.heroSwingAnim - dt);
    this.heroHitFlash = Math.max(0, this.heroHitFlash - dt);
    this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.heroFuryBuffTimer = Math.max(0, this.heroFuryBuffTimer - dt);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }

    // Dark Abyss World Animations, Dark Bonfires (黑暗篝火), & Treasure Chests (宝箱)
    if (this.mode === 'dark_abyss' && this.abyssWorldHandle) {
      this.abyssWorldHandle.update(this.runTimeSec, dt);
      const nearZone = getNearestDarkAbyssZone(this.heroX, this.heroZ);
      this.abyssLastZoneOrder = nearZone.order;
      this.bonfireLight.color.setHex(nearZone.accentColor);
      this.bonfireLight.position.set(this.heroX, 5.2, this.heroZ - 2.0);

      for (const bf of this.abyssWorldHandle.bonfires) {
        if (!bf.lit && Math.hypot(this.heroX - bf.x, this.heroZ - bf.z) < 3.4) {
          bf.lit = true;
          this.heroHp = this.heroStats.maxHp;
          this.heroMana = this.heroStats.maxMana;
          this.audio.playLevelUp();
          this.vfx.spawnShockwave({
            x: bf.x,
            z: bf.z,
            radius: 6.2,
            colorA: 0xffa638,
            colorB: 0xfff0b3,
            duration: 0.65,
          });
          this.showToast(`已点燃 ${bf.name} · 生命与法力完全恢复！`);
        }
      }

      for (const ch of this.abyssWorldHandle.chests) {
        if (!ch.opened && Math.hypot(this.heroX - ch.x, this.heroZ - ch.z) < 3.2) {
          ch.opened = true;
          ch.lidGroup.rotation.x = -1.15;
          ch.glowMesh.visible = false;
          this.audio.playLevelUp();
          this.callbacks.onGoldGained(420);
          this.spawnParticles(ch.x, 1.1, ch.z, 24, 0xffd24d, 7.5, 1.2);
          for (let k = 0; k < 2; k++) {
            const item = generateLootDrop({
              level: this.saveState.level + 2,
              source: 'boss',
              classId: this.saveState.classId,
              dungeonTier: 4,
            });
            this.spawnGroundLoot(item, ch.x + (k === 0 ? -1.1 : 1.1), ch.z + 1.1);
          }
          this.showToast(`已开启 ${ch.name} · 获得金币与高阶暗金/套装战利品！`);
        }
      }
    }

    this.heroMana = Math.min(
      this.heroStats.maxMana,
      this.heroMana + (7.5 + this.saveState.level * 0.75) * dt
    );
    this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp + 2.4 * dt);

    for (const k of Object.keys(this.skillCooldowns)) {
      if (this.skillCooldowns[k] > 0) {
        this.skillCooldowns[k] = Math.max(0, this.skillCooldowns[k] - dt);
      }
    }

    // Hero Movement vs PoE2 Dodge Roll
    let moveX = 0;
    let moveZ = 0;

    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      const rollSpeed = this.heroStats.moveSpeed * 2.45;
      const nx = this.heroX + this.dodgeDirX * rollSpeed * dt;
      const nz = this.heroZ + this.dodgeDirZ * rollSpeed * dt;
      if (this.isWalkable(nx, this.heroZ)) this.heroX = nx;
      if (this.isWalkable(this.heroX, nz)) this.heroZ = nz;

      // Forward tumble tilt during dodge roll
      const progress = 1 - this.dodgeTimer / DODGE_DURATION;
      this.heroRig.body.rotation.x = progress * Math.PI * 2;
      this.heroRig.body.position.y = Math.sin(progress * Math.PI) * 0.35;

      this.dodgeAfterimageTimer -= dt;
      if (this.dodgeAfterimageTimer <= 0) {
        this.dodgeAfterimageTimer = 0.09;
        const accentHex = parseInt(CLASSES[this.saveState.classId].accentHex.slice(1), 16);
        this.vfx.spawnAfterimage(this.heroX, this.heroZ, this.heroYaw, accentHex);
      }
    } else {
      this.heroRig.body.rotation.x = 0;
      this.heroRig.body.position.y = 0;

      if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) moveZ -= 1;
      if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) moveZ += 1;
      if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) moveX -= 1;
      if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) moveX += 1;

      if (moveX !== 0 || moveZ !== 0) {
        this.moveTarget = null;
        const len = Math.hypot(moveX, moveZ);
        moveX /= len;
        moveZ /= len;
      } else if (this.moveTarget) {
        const dx = this.moveTarget.x - this.heroX;
        const dz = this.moveTarget.z - this.heroZ;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.45) {
          moveX = dx / dist;
          moveZ = dz / dist;
        } else {
          this.moveTarget = null;
        }
      }

      if (moveX !== 0 || moveZ !== 0) {
        const spd = this.heroStats.moveSpeed * (this.whirlwindTimer > 0 ? 1.18 : 1);
        const nextX = this.heroX + moveX * spd * dt;
        const nextZ = this.heroZ + moveZ * spd * dt;
        if (this.isWalkable(nextX, this.heroZ)) this.heroX = nextX;
        if (this.isWalkable(this.heroX, nextZ)) this.heroZ = nextZ;
        this.heroYaw = Math.atan2(moveX, moveZ);
        this.heroWalkPhase += spd * dt * 2.4;
      }
    }

    // Active Whirlwind / Bone Storm Vortex
    if (this.whirlwindTimer > 0) {
      this.whirlwindTimer -= dt;
      this.heroRig.root.rotation.y += dt * 19;
      if (Math.random() < 0.45) {
        this.spawnParticles(this.heroX, 1.0, this.heroZ, 2, 0xff7b47, 6.2, 0.9);
      }
    } else if (this.boneStormTimer > 0) {
      this.boneStormTimer -= dt;
      this.heroRig.root.rotation.y += dt * 15;
      if (Math.random() < 0.45) {
        this.spawnParticles(this.heroX, 1.2, this.heroZ, 3, 0x5ef29e, 7.0, 0.95);
      }
    } else {
      this.heroRig.root.rotation.y = this.heroYaw;
    }

    if (this.attackBufferTimer > 0 && this.heroAttackCd <= 0 && this.dodgeTimer <= 0) {
      this.attackBufferTimer = 0;
      this.executeBasicAttack();
    }

    // Animate Hero Rig
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    if (this.heroGlbAnimator) {
      const isMoving = this.dodgeTimer <= 0 && (moveX !== 0 || moveZ !== 0);
      this.heroGlbAnimator.setLocomotion(isMoving, this.whirlwindTimer > 0 ? 1.25 : 1.05);
      this.heroGlbAnimator.setStatusGlow(this.heroHitFlash, this.heroFuryBuffTimer > 0);
      this.heroGlbAnimator.update(dt);
    } else {
      const stride = moveX !== 0 || moveZ !== 0 ? Math.sin(this.heroWalkPhase) * 0.45 : 0;
      this.heroRig.leftLeg.rotation.x = stride;
      this.heroRig.rightLeg.rotation.x = -stride;
      this.heroRig.rightArm.rotation.x =
        this.heroSwingAnim > 0
          ? -1.45 * Math.sin((this.heroSwingAnim / 0.24) * Math.PI)
          : -stride * 0.4;
      this.heroRig.leftArm.rotation.x = stride * 0.35;

      for (const m of this.heroRig.hitFlashMaterials) {
        m.emissive.setHex(
          this.heroHitFlash > 0 ? 0xcc2222 : this.heroFuryBuffTimer > 0 ? 0x4a2a06 : 0x000000
        );
        m.emissiveIntensity = this.heroHitFlash > 0 ? 0.95 : this.heroFuryBuffTimer > 0 ? 0.45 : 0;
      }
    }

    this.heroLight.position.set(this.heroX, 3.4, this.heroZ);

    // Tick persistent Ground Hazards (burn/frost/poison/holy/curse)
    for (const h of this.vfx.hazards) {
      h.tickTimer -= dt;
      if (h.tickTimer <= 0) {
        h.tickTimer = h.tickInterval;
        if (h.fromEnemy) {
          if (Math.hypot(this.heroX - h.x, this.heroZ - h.z) <= h.radius) {
            this.damageHero(h.damagePerTick);
          }
          continue;
        }
        if (h.healPerTick > 0 && Math.hypot(this.heroX - h.x, this.heroZ - h.z) <= h.radius) {
          this.heroHp = Math.min(this.heroStats.maxHp, this.heroHp + h.healPerTick);
        }
        const ailmentByHazard: Record<typeof h.kind, AilmentType> = {
          fire: 'ignite',
          frost: 'chill',
          poison: 'poison',
          holy: 'ignite',
          curse: 'shock',
        };
        for (const e of this.enemies) {
          if (e.koTimer > 0) continue;
          if (Math.hypot(e.x - h.x, e.z - h.z) <= h.radius + e.radius) {
            this.applyDamageToEnemy(e, h.damagePerTick, false, false, [ailmentByHazard[h.kind]], 5);
          }
        }
      }
    }

    // Update Ancestral War Totems
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const t = this.totems[i];
      t.life -= dt;
      t.pulseTimer -= dt;
      t.mesh.children[2].rotation.y += dt * 3.2;
      if (t.pulseTimer <= 0) {
        t.pulseTimer = 1.6;
        this.vfx.spawnShockwave({
          x: t.x,
          z: t.z,
          radius: t.radius,
          colorA: t.colorHex,
          duration: 0.44,
        });
        this.damageEnemiesInArea(t.x, t.z, t.radius, t.damageMult, true, t.ailments, 16);
      }
      if (t.life <= 0) {
        this.entityGroup.remove(t.mesh);
        this.totems.splice(i, 1);
      }
    }

    // Check Shrine interaction
    for (const shrine of this.shrines) {
      if (!shrine.used && Math.hypot(shrine.x - this.heroX, shrine.z - this.heroZ) < 2.6) {
        shrine.used = true;
        this.heroHp = this.heroStats.maxHp;
        this.heroMana = this.heroStats.maxMana;
        this.audio.playLevelUp();
        this.vfx.spawnShockwave({
          x: shrine.x,
          z: shrine.z,
          radius: 6.0,
          colorA: 0xffd252,
          duration: 0.6,
        });
        this.showToast('激活远古圣坛！生命与法力完全恢复并掉落装备');
        const drop = generateLootDrop({
          level: this.saveState.level,
          source: 'shrine',
          classId: this.saveState.classId,
          dungeonTier: this.mode === 'dungeon' ? this.dungeonTier : 0,
        });
        this.spawnGroundLoot(drop, shrine.x + 1.4, shrine.z + 1.2);
      }
    }

    // Auto-pickup loot on direct walkover
    for (let i = this.groundLoot.length - 1; i >= 0; i--) {
      const l = this.groundLoot[i];
      l.age += dt;
      l.mesh.children[0].rotation.y += dt * 2.2;
      if (l.age > 0.65 && Math.hypot(l.x - this.heroX, l.z - this.heroZ) < 1.7) {
        this.pickupNearestLoot();
        break;
      }
    }

    // Animate Volumetric GLSL Flames & Camp Adventurers
    this.animatedFlames.forEach((fl, idx) => {
      const mat = fl.userData?.flameMaterial as THREE.ShaderMaterial | undefined;
      if (mat?.uniforms?.uTime) {
        mat.uniforms.uTime.value = this.runTimeSec + idx * 1.37;
      } else {
        fl.scale.set(1, 0.88 + Math.sin(this.runTimeSec * 14 + idx * 1.9) * 0.14, 1);
      }
    });
    if (this.bonfireLight.visible) {
      this.bonfireLight.intensity = 4.2 + Math.sin(this.runTimeSec * 16) * 0.75;
    }
    for (const npc of this.campNpcs) {
      npc.mesh.position.y = Math.abs(Math.sin(this.runTimeSec * 2 + npc.phase)) * 0.06;
    }

    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateHammers(dt);
    this.updateSkeletons(dt);

    if (this.mode === 'campaign' && !this.bossSpawned && this.isCoopAuthoritative()) {
      this.spawnAccum += dt;
      const alive = this.enemies.filter((e) => e.koTimer === 0).length;
      if (this.spawnAccum > 3.4 && alive < 10) {
        this.spawnAccum = 0;
        const archetypes: EnemyArchetypeId[] = [
          'swarmer',
          'kiter',
          'charger',
          'summoner',
          'juggernaut',
        ];
        const a = Math.random() * Math.PI * 2;
        const dist = 20 + Math.random() * 14;
        const sx = THREE.MathUtils.clamp(this.heroX + Math.cos(a) * dist, -44, 44);
        const sz = THREE.MathUtils.clamp(this.heroZ + Math.sin(a) * dist, -44, 34);
        if (Math.hypot(sx, sz - 2) > 12) {
          this.spawnEnemy(
            archetypes[Math.floor(Math.random() * archetypes.length)],
            sx,
            sz,
            Math.random() < 0.22,
            `mob:wave:${this.actIndex}:${++this.coopSummonSeq}`
          );
        }
      }
    }

    this.updateRemoteHeroes(dt);
    this.updateCamera(dt);

    if (this.coopConnected && this.coopIsHost) {
      this.coopWorldSyncAccum += dt;
      if (this.coopWorldSyncAccum >= 0.095) {
        this.coopWorldSyncAccum = 0;
        this.emitHostWorldSync();
      }
    }

    this.coopStateEmitAccum += dt;
    if (this.coopStateEmitAccum >= 0.075) {
      this.coopStateEmitAccum = 0;
      const moved = Math.hypot(this.heroX - this.lastHeroX, this.heroZ - this.lastHeroZ) > 0.025;
      this.lastHeroX = this.heroX;
      this.lastHeroZ = this.heroZ;
      const anim: CoopPlayerState['anim'] =
        this.dodgeTimer > 0
          ? 'dodge'
          : this.heroSwingAnim > 0
            ? 'attack'
            : moved
              ? 'run'
              : 'idle';
      this.callbacks.onLocalPlayerState?.({
        x: Number(this.heroX.toFixed(2)),
        z: Number(this.heroZ.toFixed(2)),
        yaw: Number(this.heroYaw.toFixed(3)),
        hp: Math.round(this.heroHp),
        maxHp: this.heroStats.maxHp,
        level: this.saveState.level,
        classId: this.saveState.classId,
        anim,
        zoneName: this.lastZoneLabel,
        alive: this.heroHp > 0,
      });
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.11) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private updateEnemies(dt: number) {
    let activeAttackTokens = 0;
    const maxAttackTokens = 4;
    const isAuth = this.isCoopAuthoritative();

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (e.koTimer > 0) {
        e.koTimer -= dt;
        const t = 1 - Math.max(0, e.koTimer / 0.38);
        e.body.rotation.x = t * (Math.PI * 0.48);
        const baseScale = e.glbAnimator ? 1 : e.isBoss ? e.bossDef!.scale : 1;
        e.body.scale.setScalar(baseScale * (1 - t * 0.55));
        if (e.koTimer <= 0) {
          this.entityGroup.remove(e.mesh);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Tick Elemental Ailments & DoT (Host-authoritative or Solo)
      let hasDot = false;
      for (const key of Object.keys(e.ailments) as AilmentType[]) {
        const rem = e.ailments[key] ?? 0;
        if (rem > 0) {
          e.ailments[key] = Math.max(0, rem - dt);
          if (key === 'ignite' || key === 'poison' || key === 'bleed') hasDot = true;
        }
      }
      if (isAuth && hasDot) {
        e.ailmentTickTimer -= dt;
        if (e.ailmentTickTimer <= 0) {
          e.ailmentTickTimer = 0.65;
          const dotDmg = Math.max(
            4,
            Math.round(this.heroStats.maxDamage * 0.32 * (1 + this.heroStats.skillPower / 100))
          );
          e.hp -= dotDmg;
          const dotColor =
            (e.ailments.ignite ?? 0) > 0
              ? 0xff6933
              : (e.ailments.poison ?? 0) > 0
                ? 0x4be864
                : 0xd93848;
          this.spawnParticles(e.x, 1.3, e.z, 3, dotColor, 2.5, 0.65);
          this.emitDamageNumber(e.x, e.isBoss ? 3.5 : 1.9, e.z, `${dotDmg}`, 'ailment');
          if (e.syncKey) {
            this.callbacks.onLocalEntityDamage?.({
              syncKey: e.syncKey,
              damage: dotDmg,
              maxHp: e.maxHp,
              baseMaxHp: e.baseMaxHp,
              isBoss: e.isBoss,
              isCrit: false,
              x: e.x,
              z: e.z,
              abyssZoneOrder: e.abyssZoneOrder,
            });
          }
          if (e.hp <= 0) {
            this.handleEnemyKilled(e);
            continue;
          }
        }
      }

      // Hit flash + elemental tint / telegraph glow feedback
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      }
      if (e.glbAnimator) {
        const telegraphStrength =
          e.windupTimer > 0
            ? 0.35 + (1 - Math.max(0, e.windupTimer / Math.max(0.05, e.windupDuration))) * 0.65
            : e.breathTimer > 0 || e.leapTimer > 0 || e.chargeTime > 0
              ? 0.72
              : 0;
        const glowHex =
          e.stunTimer > 0
            ? 0xffd24d
            : telegraphStrength > 0
              ? (e.bossDef?.emissiveColor ?? 0xff4b1a)
              : null;
        e.glbAnimator.setFlashAndGlow(
          e.hitFlashTimer > 0 ? Math.min(1, e.hitFlashTimer / 0.12) : 0,
          glowHex,
          e.stunTimer > 0 ? 0.55 : telegraphStrength
        );
      } else if (e.hitFlashTimer > 0) {
        for (const m of e.flashMats) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.9;
        }
      } else {
        const tint =
          e.stunTimer > 0
            ? 0x6b520c
            : (e.ailments.chill ?? 0) > 0
              ? 0x164a78
              : (e.ailments.ignite ?? 0) > 0
                ? 0x6b2209
                : (e.ailments.shock ?? 0) > 0
                  ? 0x3b2c85
                  : (e.ailments.poison ?? 0) > 0
                    ? 0x134a1f
                    : 0x000000;
        for (const m of e.flashMats) {
          m.emissive.setHex(tint);
          m.emissiveIntensity = tint === 0 ? 0 : 0.6;
        }
      }

      const localDist = Math.hypot(this.heroX - e.x, this.heroZ - e.z);

      // Proximity lazy-loading of rigged GLB Bosses on every client as hero approaches
      if (
        this.mode === 'dark_abyss' &&
        e.isBoss &&
        e.bossDef?.modelUrl &&
        !e.glbAnimator &&
        !e.glbLoading &&
        localDist < 82
      ) {
        this.attachGlbBossModel(e);
      }

      // Non-host clients mirror Host's shared world state & replay remote actions smoothly
      if (!isAuth) {
        const interp = Math.min(1, dt * 13);
        const ndx = e.netTargetX - e.x;
        const ndz = e.netTargetZ - e.z;
        const ndist = Math.hypot(ndx, ndz);
        if (ndist > 18) {
          e.x = e.netTargetX;
          e.z = e.netTargetZ;
        } else {
          e.x += ndx * interp;
          e.z += ndz * interp;
        }

        let dyaw = e.netTargetYaw - e.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        e.yaw += dyaw * Math.min(1, dt * 14);

        // Tick local telegraph fade & active Boss cast effects triggered by Host enemy:action
        if (e.windupTimer > 0) {
          e.windupTimer = Math.max(0, e.windupTimer - dt);
          if (e.telegraphMesh) {
            const pct = 1 - Math.max(0, e.windupTimer / Math.max(0.05, e.windupDuration));
            (e.telegraphMesh.material as THREE.MeshBasicMaterial).opacity = 0.25 + pct * 0.58;
            if (e.windupTimer <= 0) {
              this.vfxGroup.remove(e.telegraphMesh);
              e.telegraphMesh = undefined;
            }
          }
        }
        if (e.leapTimer > 0) {
          e.leapTimer = Math.max(0, e.leapTimer - dt);
          if (e.leapTimer <= 0) {
            this.vfx.spawnShockwave({
              x: e.x,
              z: e.z,
              radius: 6.8,
              colorA: 0xff4d1a,
              colorB: 0xffe27a,
              duration: 0.55,
            });
            this.vfx.spawnGroundHazard({
              kind: 'fire',
              x: e.x,
              z: e.z,
              radius: 4.2,
              duration: 4.5,
              damagePerTick: Math.round(e.damage * 0.42),
              fromEnemy: true,
            });
            this.spawnParticles(e.x, 1.2, e.z, 26, 0xff6222, 8.8, 1.4);
            if (Math.hypot(this.heroX - e.x, this.heroZ - e.z) <= 6.5) {
              this.damageHero(e.damage * 1.45);
            }
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2;
              this.spawnProjectile({
                x: e.x + Math.sin(a) * 1.4,
                z: e.z + Math.cos(a) * 1.4,
                vx: Math.sin(a) * 12.5,
                vz: Math.cos(a) * 12.5,
                fromPlayer: false,
                damage: Math.round(e.damage * 0.85),
                isCrit: false,
                radius: 0.48,
                life: 1.8,
                pierce: false,
                aoeOnHit: 0,
                ailments: [],
                staggerPower: 0,
                colorHex: 0xff5418,
              });
            }
            e.castAnimState = 'cast_slam';
            e.castAnimTimer = 0.35;
          }
        }
        if (e.breathTimer > 0) {
          e.breathTimer = Math.max(0, e.breathTimer - dt);
          const progress = 1 - e.breathTimer / 1.35;
          const sweepYaw = e.breathBaseYaw + (progress - 0.5) * 1.22;
          e.breathTickTimer -= dt;
          if (e.breathTickTimer <= 0) {
            e.breathTickTimer = 0.13;
            const sx = Math.sin(sweepYaw);
            const sz = Math.cos(sweepYaw);
            this.spawnProjectile({
              x: e.x + sx * 2.3,
              z: e.z + sz * 2.3,
              vx: sx * 15.5,
              vz: sz * 15.5,
              fromPlayer: false,
              damage: Math.round(e.damage * 0.78),
              isCrit: false,
              radius: 0.56,
              life: 1.25,
              pierce: false,
              aoeOnHit: 0,
              ailments: [],
              staggerPower: 0,
              colorHex: 0xff5114,
            });
          }
        }
        if (e.chargeTime > 0) {
          e.chargeTime = Math.max(0, e.chargeTime - dt);
          if (Math.hypot(this.heroX - e.x, this.heroZ - e.z) < e.radius + 1.15) {
            this.damageHero(e.damage * 1.35);
            e.chargeTime = 0;
          }
        }
        if (e.stunTimer > 0) {
          e.stunTimer = Math.max(0, e.stunTimer - dt);
        }
        e.castAnimTimer = Math.max(0, e.castAnimTimer - dt);

        e.mesh.position.set(e.x, e.netArcY || 0, e.z);
        e.mesh.rotation.y = e.yaw;

        const isMoving = ndist > 0.06 || e.netAnimState === 'walk' || e.netAnimState === 'charge';
        if (e.glbAnimator) {
          const anim: BossAnimState =
            e.stunTimer > 0 || e.netAnimState === 'stunned'
              ? 'stunned'
              : e.castAnimTimer > 0
                ? e.castAnimState
                : e.netAnimState === 'leap'
                  ? 'cast_leap'
                  : e.netAnimState === 'breath'
                    ? 'cast_breath'
                    : e.netAnimState === 'charge'
                      ? 'cast_charge'
                      : e.windupTimer > 0 || e.netAnimState === 'windup'
                        ? this.windupKindToAnimState(e.windupKind)
                        : isMoving
                          ? 'walk'
                          : 'idle';
          e.glbAnimator.setState(anim);
          e.glbAnimator.update(dt, isMoving ? 1.0 : 0);
        } else if (e.abyssRig) {
          const abyssAnim: AbyssBossAnimState =
            e.stunTimer > 0 || e.netAnimState === 'stunned'
              ? 'stunned'
              : e.windupTimer > 0 || e.netAnimState === 'windup'
                ? 'windup'
                : e.castAnimTimer > 0 || e.netAnimState === 'cast'
                  ? 'cast'
                  : isMoving
                    ? 'walk'
                    : 'idle';
          e.abyssRig.animate(dt, this.runTimeSec, abyssAnim);
        } else {
          if (e.stunTimer > 0) {
            e.body.rotation.z = Math.sin(this.runTimeSec * 22) * 0.14;
          } else {
            e.body.rotation.z = 0;
            e.body.position.y = Math.abs(Math.sin(this.runTimeSec * 6 + e.id)) * 0.1;
          }
        }
        continue;
      }

      // Heavy-Stunned enemies cannot act
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        if (e.glbAnimator) {
          e.glbAnimator.setState('stunned');
          e.glbAnimator.update(dt, 0);
        } else if (e.abyssRig) {
          e.abyssRig.animate(dt, this.runTimeSec, 'stunned');
        } else {
          e.body.rotation.z = Math.sin(this.runTimeSec * 22) * 0.14;
        }
        continue;
      } else if (!e.glbAnimator && !e.abyssRig) {
        e.body.rotation.z = 0;
      }

      e.attackCooldown = Math.max(0, e.attackCooldown - dt);
      e.castAnimTimer = Math.max(0, e.castAnimTimer - dt);

      if (Math.abs(e.vx) > 0.05 || Math.abs(e.vz) > 0.05) {
        const nx = e.x + e.vx * dt;
        const nz = e.z + e.vz * dt;
        if (this.isWalkable(nx, nz)) {
          e.x = nx;
          e.z = nz;
        }
        const damp = Math.exp(-9 * dt);
        e.vx *= damp;
        e.vz *= damp;
      }

      const tgt = this.getNearestEnemyTarget(e.x, e.z);
      const dist = tgt.dist;
      const dirX = tgt.dirX;
      const dirZ = tgt.dirZ;

      // 1) Active Parabolic Infernal Leap (Demonfire Boss)
      if (e.leapTimer > 0) {
        e.leapTimer = Math.max(0, e.leapTimer - dt);
        const p = 1 - e.leapTimer / Math.max(0.05, e.leapDuration);
        e.x = THREE.MathUtils.lerp(e.leapStartX, e.targetX, p);
        e.z = THREE.MathUtils.lerp(e.leapStartZ, e.targetZ, p);
        const arcY = Math.sin(p * Math.PI) * 6.4;
        e.netArcY = arcY;
        e.mesh.position.set(e.x, arcY, e.z);
        e.mesh.rotation.y = e.yaw;
        if (e.glbAnimator) {
          e.glbAnimator.setState('cast_leap');
          e.glbAnimator.update(dt, 1);
        }
        if (Math.random() < 0.55) {
          this.spawnParticles(e.x, arcY + 1.0, e.z, 2, 0xff5a1f, 4.5, 1.0);
        }
        if (e.leapTimer <= 0) {
          e.netArcY = 0;
          e.mesh.position.set(e.x, 0, e.z);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.72);
          this.audio.playHit(true);
          this.vfx.spawnShockwave({
            x: e.x,
            z: e.z,
            radius: 6.8,
            colorA: 0xff4d1a,
            colorB: 0xffe27a,
            duration: 0.55,
          });
          this.vfx.spawnGroundHazard({
            kind: 'fire',
            x: e.x,
            z: e.z,
            radius: 4.2,
            duration: 4.5,
            damagePerTick: Math.round(e.damage * 0.42),
            fromEnemy: true,
          });
          this.spawnParticles(e.x, 1.2, e.z, 34, 0xff6222, 9.2, 1.5);
          if (Math.hypot(this.heroX - e.x, this.heroZ - e.z) <= 6.5) {
            this.damageHero(e.damage * 1.45);
          }
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            this.spawnProjectile({
              x: e.x + Math.sin(a) * 1.4,
              z: e.z + Math.cos(a) * 1.4,
              vx: Math.sin(a) * 12.5,
              vz: Math.cos(a) * 12.5,
              fromPlayer: false,
              damage: Math.round(e.damage * 0.85),
              isCrit: false,
              radius: 0.48,
              life: 1.8,
              pierce: false,
              aoeOnHit: 0,
              ailments: [],
              staggerPower: 0,
              colorHex: 0xff5418,
            });
          }
          e.castAnimState = 'cast_slam';
          e.castAnimTimer = 0.35;
        }
        continue;
      }

      // 2) Active Sweeping Hellfire Breath Stream (Demonfire Boss)
      if (e.breathTimer > 0) {
        e.breathTimer = Math.max(0, e.breathTimer - dt);
        const progress = 1 - e.breathTimer / 1.35;
        const sweepYaw = e.breathBaseYaw + (progress - 0.5) * 1.22;
        e.yaw = sweepYaw;
        e.mesh.rotation.y = sweepYaw;
        e.mesh.position.set(e.x, 0, e.z);
        if (e.glbAnimator) {
          e.glbAnimator.setState('cast_breath');
          e.glbAnimator.update(dt, 0);
        }
        e.breathTickTimer -= dt;
        if (e.breathTickTimer <= 0) {
          e.breathTickTimer = 0.13;
          const sx = Math.sin(sweepYaw);
          const sz = Math.cos(sweepYaw);
          this.spawnProjectile({
            x: e.x + sx * 2.3,
            z: e.z + sz * 2.3,
            vx: sx * 15.5,
            vz: sz * 15.5,
            fromPlayer: false,
            damage: Math.round(e.damage * 0.78),
            isCrit: false,
            radius: 0.56,
            life: 1.25,
            pierce: false,
            aoeOnHit: 0,
            ailments: [],
            staggerPower: 0,
            colorHex: 0xff5114,
          });
          this.spawnParticles(e.x + sx * 2.4, 2.2, e.z + sz * 2.4, 5, 0xff8a2b, 7.2, 1.0);
          if (Math.random() < 0.32) {
            const hx = e.x + sx * (5.5 + Math.random() * 5.0);
            const hz = e.z + sz * (5.5 + Math.random() * 5.0);
            if (this.isWalkable(hx, hz)) {
              this.vfx.spawnGroundHazard({
                kind: 'fire',
                x: hx,
                z: hz,
                radius: 2.5,
                duration: 3.8,
                damagePerTick: Math.round(e.damage * 0.36),
                fromEnemy: true,
              });
            }
          }
        }
        continue;
      }

      // 3) Active Charge / Horn Gore Charge
      if (e.chargeTime > 0) {
        e.chargeTime -= dt;
        const speedMult = e.bossDef?.modelType === 'crab' ? 3.85 : 3.1;
        const nx = e.x + e.chargeDirX * e.speed * speedMult * dt;
        const nz = e.z + e.chargeDirZ * e.speed * speedMult * dt;
        if (this.isWalkable(nx, nz)) {
          e.x = nx;
          e.z = nz;
        }
        if (e.bossDef?.modelType === 'crab' && Math.random() < 0.45) {
          this.spawnParticles(e.x, 0.8, e.z, 4, 0x3ed9ff, 5.2, 1.05);
        }
        if (Math.hypot(this.heroX - e.x, this.heroZ - e.z) < e.radius + 1.15) {
          this.damageHero(e.damage * 1.35);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.5);
          this.vfx.spawnShockwave({
            x: e.x,
            z: e.z,
            radius: 4.5,
            colorA: e.bossDef?.emissiveColor ?? 0xff5a2b,
            duration: 0.38,
          });
          e.chargeTime = 0;
        }
        e.mesh.position.set(e.x, 0, e.z);
        e.mesh.rotation.y = e.yaw;
        if (e.glbAnimator) {
          e.glbAnimator.setState('cast_charge');
          e.glbAnimator.update(dt, 1.4);
        }
        continue;
      }

      // 4) Active Windup Telegraph
      if (e.windupTimer > 0) {
        e.windupTimer -= dt;
        if (e.telegraphMesh) {
          const pct = 1 - Math.max(0, e.windupTimer / Math.max(0.05, e.windupDuration));
          (e.telegraphMesh.material as THREE.MeshBasicMaterial).opacity = 0.25 + pct * 0.58;
        }
        if (e.glbAnimator) {
          e.glbAnimator.setState(this.windupKindToAnimState(e.windupKind));
          e.glbAnimator.update(dt, 0);
        } else if (e.abyssRig) {
          e.abyssRig.animate(dt, this.runTimeSec, 'windup');
        }
        e.mesh.position.set(e.x, 0, e.z);
        e.mesh.rotation.y = e.yaw;
        if (e.windupTimer <= 0) {
          if (e.telegraphMesh) {
            this.vfxGroup.remove(e.telegraphMesh);
            e.telegraphMesh = undefined;
          }
          this.resolveEnemyTelegraphedAttack(
            e,
            dirX,
            dirZ,
            Math.hypot(this.heroX - e.x, this.heroZ - e.z)
          );
        }
        continue;
      }

      // In Dark Abyss 8-Hell dungeon, distant Bosses hold their sanctum altars majestically until approached!
      if (this.mode === 'dark_abyss' && e.isBoss && dist > 25) {
        e.mesh.position.set(e.x, 0, e.z);
        e.mesh.rotation.y = e.yaw;
        if (e.glbAnimator) {
          e.glbAnimator.setState('idle');
          e.glbAnimator.update(dt, 0);
        } else if (e.abyssRig) {
          e.abyssRig.animate(dt, this.runTimeSec, 'idle');
        }
        continue;
      }

      if (dist > 22 && !e.isBoss) continue;

      const isChilled = (e.ailments.chill ?? 0) > 0;
      const moveSpd = e.speed * (isChilled ? 0.52 : 1.0);
      e.yaw = Math.atan2(dirX, dirZ);
      let isMoving = false;

      if (e.isBoss) {
        const stopDist = e.glbAnimator || e.abyssRig ? 5.2 : 4.2;
        if (dist > stopDist) {
          const nx = e.x + dirX * moveSpd * dt;
          const nz = e.z + dirZ * moveSpd * dt;
          if (this.isWalkable(nx, nz)) {
            e.x = nx;
            e.z = nz;
            isMoving = true;
          }
        }
        if (e.attackCooldown <= 0) {
          const abilities = e.bossDef!.abilities;
          // Rotate deterministically through signature skills for custom 3D skeletal & Abyss bosses
          const pick =
            e.bossDef!.modelUrl || e.bossDef!.abyssVisualKind
              ? abilities[e.abilityIndex++ % abilities.length]
              : abilities[Math.floor(Math.random() * abilities.length)];

          if (pick === 'hellfire_breath' || pick === 'chaos_breath') {
            this.startEnemyWindup(e, pick, 0.72, dirX, dirZ);
            e.attackCooldown = 3.5;
          } else if (pick === 'flame_slash') {
            this.startEnemyWindup(e, 'flame_slash', 0.62, dirX, dirZ);
            e.attackCooldown = 2.9;
          } else if (pick === 'chaos_burst') {
            this.startEnemyWindup(e, 'chaos_burst', 0.74, dirX, dirZ);
            e.attackCooldown = 3.3;
          } else if (pick === 'apocalypse_rain') {
            this.startEnemyWindup(e, 'apocalypse_rain', 0.82, dirX, dirZ);
            e.attackCooldown = 3.8;
          } else if (pick === 'molten_slam') {
            this.startEnemyWindup(e, 'molten_slam', 0.74, dirX, dirZ);
            e.attackCooldown = 3.2;
          } else if (pick === 'blood_siphon') {
            this.startEnemyWindup(e, 'blood_siphon', 0.76, dirX, dirZ);
            e.attackCooldown = 3.6;
          } else if (pick === 'void_tentacle_slam') {
            this.startEnemyWindup(e, 'void_tentacle_slam', 0.66, dirX, dirZ);
            e.attackCooldown = 3.0;
          } else if (pick === 'abyssal_miasma') {
            this.startEnemyWindup(e, 'abyssal_miasma', 0.68, dirX, dirZ);
            e.attackCooldown = 3.4;
          } else if (pick === 'eclipse_sigil') {
            this.startEnemyWindup(e, 'eclipse_sigil', 0.82, dirX, dirZ);
            e.attackCooldown = 3.9;
          } else if (pick === 'sanctuary_slam') {
            this.startEnemyWindup(e, 'sanctuary_slam', 0.72, dirX, dirZ);
            e.attackCooldown = 3.2;
          } else if (pick === 'arcane_orb_summon') {
            this.startEnemyWindup(e, 'arcane_orb_summon', 0.76, dirX, dirZ);
            e.attackCooldown = 4.2;
          } else if (pick === 'colossus_quake') {
            this.startEnemyWindup(e, 'colossus_quake', 0.74, dirX, dirZ);
            e.attackCooldown = 3.3;
          } else if (pick === 'iron_bastion') {
            this.startEnemyWindup(e, 'iron_bastion', 0.68, dirX, dirZ);
            e.attackCooldown = 3.5;
          } else if (pick === 'magma_eruption') {
            this.startEnemyWindup(e, 'magma_eruption', 0.78, dirX, dirZ);
            e.attackCooldown = 3.2;
          } else if (pick === 'infernal_leap') {
            this.startEnemyWindup(e, 'infernal_leap', 0.68, dirX, dirZ);
            e.attackCooldown = 3.8;
          } else if (pick === 'tail_whip_nova') {
            this.startEnemyWindup(e, 'tail_whip_nova', 0.65, dirX, dirZ);
            e.attackCooldown = 3.0;
          } else if (pick === 'horn_gore_charge') {
            this.startEnemyWindup(e, 'horn_gore_charge', 0.72, dirX, dirZ);
            e.attackCooldown = 3.3;
          } else if (pick === 'claw_quake_slam') {
            this.startEnemyWindup(e, 'claw_quake_slam', 0.76, dirX, dirZ);
            e.attackCooldown = 3.2;
          } else if (pick === 'tail_mace_smash') {
            this.startEnemyWindup(e, 'tail_mace_smash', 0.70, dirX, dirZ);
            e.attackCooldown = 3.1;
          } else if (pick === 'carapace_barrage') {
            this.startEnemyWindup(e, 'carapace_barrage', 0.66, dirX, dirZ);
            e.attackCooldown = 3.4;
          } else if (pick === 'charge' && dist > 5) {
            this.startEnemyWindup(e, 'charge', 0.65, dirX, dirZ);
            e.attackCooldown = 3.2;
          } else if (pick === 'volley') {
            this.startEnemyWindup(e, 'volley', 0.55, dirX, dirZ);
            e.attackCooldown = 2.6;
          } else {
            this.startEnemyWindup(e, 'nova', 0.72, dirX, dirZ);
            e.attackCooldown = 3.0;
          }
        }
      } else if (e.archetype === 'swarmer') {
        const flankAngle = Math.sin(this.runTimeSec * 3.5 + e.id) * 0.55;
        const fx = dirX * Math.cos(flankAngle) - dirZ * Math.sin(flankAngle);
        const fz = dirX * Math.sin(flankAngle) + dirZ * Math.cos(flankAngle);
        if (dist > 1.7) {
          const nx = e.x + fx * moveSpd * dt;
          const nz = e.z + fz * moveSpd * dt;
          if (this.isWalkable(nx, nz)) {
            e.x = nx;
            e.z = nz;
            isMoving = true;
          }
        } else if (e.attackCooldown <= 0 && activeAttackTokens < maxAttackTokens) {
          activeAttackTokens++;
          if (Math.hypot(this.heroX - e.x, this.heroZ - e.z) <= 2.35) {
            this.damageHero(e.damage);
          }
          if (e.syncKey) {
            this.callbacks.onLocalEnemyAction?.({
              syncKey: e.syncKey,
              action: 'melee',
              x: e.x,
              z: e.z,
              dirX,
              dirZ,
              targetX: tgt.x,
              targetZ: tgt.z,
              damage: e.damage,
            });
          }
          e.attackCooldown = 1.25;
        }
      } else if (e.archetype === 'kiter') {
        let mx = 0;
        let mz = 0;
        if (dist < 7.5) {
          mx = -dirX;
          mz = -dirZ;
        } else if (dist > 13.5) {
          mx = dirX;
          mz = dirZ;
        } else {
          mx = -dirZ * (e.id % 2 === 0 ? 1 : -1);
          mz = dirX * (e.id % 2 === 0 ? 1 : -1);
        }
        const nx = e.x + mx * moveSpd * dt;
        const nz = e.z + mz * moveSpd * dt;
        if (this.isWalkable(nx, nz)) {
          e.x = nx;
          e.z = nz;
          isMoving = true;
        }
        if (dist <= 16 && e.attackCooldown <= 0 && activeAttackTokens < maxAttackTokens) {
          activeAttackTokens++;
          this.spawnProjectile({
            x: e.x + dirX * 0.7,
            z: e.z + dirZ * 0.7,
            vx: dirX * 12.5,
            vz: dirZ * 12.5,
            fromPlayer: false,
            damage: e.damage,
            isCrit: false,
            radius: 0.36,
            life: 1.9,
            pierce: false,
            aoeOnHit: 0,
            ailments: [],
            staggerPower: 0,
            colorHex: 0xff5a3d,
          });
          if (e.syncKey) {
            this.callbacks.onLocalEnemyAction?.({
              syncKey: e.syncKey,
              action: 'ranged',
              x: e.x,
              z: e.z,
              dirX,
              dirZ,
              targetX: tgt.x,
              targetZ: tgt.z,
              damage: e.damage,
            });
          }
          e.attackCooldown = 2.1;
        }
      } else if (e.archetype === 'charger') {
        if (dist > 11 || dist < 4.5) {
          const nx = e.x + dirX * moveSpd * dt;
          const nz = e.z + dirZ * moveSpd * dt;
          if (this.isWalkable(nx, nz)) {
            e.x = nx;
            e.z = nz;
            isMoving = true;
          }
        }
        if (dist <= 12 && dist >= 3.5 && e.attackCooldown <= 0 && activeAttackTokens < maxAttackTokens) {
          activeAttackTokens++;
          this.startEnemyWindup(e, 'charge', 0.6, dirX, dirZ);
          e.attackCooldown = 3.4;
        }
      } else if (e.archetype === 'summoner') {
        const orbitDir = e.id % 2 === 0 ? 1 : -1;
        const ox = -dirZ * orbitDir + (dist > 11 ? dirX * 0.6 : dist < 6 ? -dirX * 0.6 : 0);
        const oz = dirX * orbitDir + (dist > 11 ? dirZ * 0.6 : dist < 6 ? -dirZ * 0.6 : 0);
        const olen = Math.max(0.1, Math.hypot(ox, oz));
        const nx = e.x + (ox / olen) * moveSpd * dt;
        const nz = e.z + (oz / olen) * moveSpd * dt;
        if (this.isWalkable(nx, nz)) {
          e.x = nx;
          e.z = nz;
          isMoving = true;
        }
        if (dist <= 15 && e.attackCooldown <= 0 && activeAttackTokens < maxAttackTokens) {
          activeAttackTokens++;
          this.startEnemyWindup(e, 'volley', 0.55, dirX, dirZ);
          e.attackCooldown = 3.2;
        }
      } else {
        if (dist > 2.8) {
          const nx = e.x + dirX * moveSpd * dt;
          const nz = e.z + dirZ * moveSpd * dt;
          if (this.isWalkable(nx, nz)) {
            e.x = nx;
            e.z = nz;
            isMoving = true;
          }
        } else if (e.attackCooldown <= 0 && activeAttackTokens < maxAttackTokens) {
          activeAttackTokens++;
          this.startEnemyWindup(e, 'nova', 0.65, dirX, dirZ);
          e.attackCooldown = 2.6;
        }
      }

      e.mesh.position.set(e.x, 0, e.z);
      e.mesh.rotation.y = e.yaw;
      if (e.glbAnimator) {
        const desiredAnim: BossAnimState =
          e.castAnimTimer > 0
            ? e.castAnimState
            : isMoving
              ? 'walk'
              : 'idle';
        e.glbAnimator.setState(desiredAnim);
        e.glbAnimator.update(dt, isMoving ? (isChilled ? 0.55 : 1.0) : 0);
      } else if (e.abyssRig) {
        const desiredAbyssAnim: AbyssBossAnimState =
          e.castAnimTimer > 0 ? 'cast' : isMoving ? 'walk' : 'idle';
        e.abyssRig.animate(dt, this.runTimeSec, desiredAbyssAnim);
      } else {
        e.body.position.y = Math.abs(Math.sin(this.runTimeSec * 6 + e.id)) * 0.1;
      }
    }
  }

  private windupKindToAnimState(kind: ActiveEnemy['windupKind']): BossAnimState {
    switch (kind) {
      case 'hellfire_breath':
      case 'chaos_breath':
        return 'windup_breath';
      case 'magma_eruption':
      case 'claw_quake_slam':
      case 'molten_slam':
      case 'flame_slash':
      case 'void_tentacle_slam':
      case 'sanctuary_slam':
      case 'colossus_quake':
      case 'nova':
        return 'windup_slam';
      case 'infernal_leap':
        return 'windup_leap';
      case 'tail_whip_nova':
      case 'tail_mace_smash':
      case 'chaos_burst':
        return 'windup_tail';
      case 'horn_gore_charge':
      case 'charge':
        return 'windup_charge';
      case 'carapace_barrage':
      case 'apocalypse_rain':
      case 'blood_siphon':
      case 'abyssal_miasma':
      case 'eclipse_sigil':
      case 'arcane_orb_summon':
      case 'iron_bastion':
      case 'volley':
        return 'windup_barrage';
      default:
        return 'idle';
    }
  }

  private startEnemyWindup(
    e: ActiveEnemy,
    kind: ActiveEnemy['windupKind'],
    duration: number,
    dirX: number,
    dirZ: number,
    overrideTargetX?: number,
    overrideTargetZ?: number,
    skipNetBroadcast = false
  ) {
    if (e.telegraphMesh) {
      this.vfxGroup.remove(e.telegraphMesh);
      e.telegraphMesh = undefined;
    }
    const tgt =
      overrideTargetX !== undefined && overrideTargetZ !== undefined
        ? { x: overrideTargetX, z: overrideTargetZ }
        : this.getNearestEnemyTarget(e.x, e.z);
    e.windupKind = kind;
    e.windupTimer = duration;
    e.windupDuration = duration;
    e.chargeDirX = dirX;
    e.chargeDirZ = dirZ;
    e.targetX = tgt.x;
    e.targetZ = tgt.z;
    e.yaw = Math.atan2(dirX, dirZ);

    if (e.isBoss) {
      this.audio.playBossTelegraph();
    }

    if (!skipNetBroadcast && this.isCoopAuthoritative() && e.syncKey) {
      this.callbacks.onLocalEnemyAction?.({
        syncKey: e.syncKey,
        action: 'windup',
        windupKind: kind,
        duration,
        x: e.x,
        z: e.z,
        dirX,
        dirZ,
        targetX: e.targetX,
        targetZ: e.targetZ,
        damage: e.damage,
      });
    }

    const accent = e.bossDef?.emissiveColor ?? 0xff3b2f;

    if (
      kind === 'charge' ||
      kind === 'horn_gore_charge' ||
      kind === 'claw_quake_slam' ||
      kind === 'colossus_quake'
    ) {
      const length =
        kind === 'horn_gore_charge' ? 14.5 : kind === 'colossus_quake' ? 13.5 : kind === 'claw_quake_slam' ? 12.5 : 9.8;
      const width =
        kind === 'horn_gore_charge' ? 3.2 : kind === 'colossus_quake' || kind === 'claw_quake_slam' ? 4.4 : 1.6;
      const lane = new THREE.Mesh(
        new THREE.PlaneGeometry(width, length),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.44,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      lane.rotation.x = -Math.PI / 2;
      lane.rotation.z = -Math.atan2(dirX, dirZ);
      lane.position.set(e.x + dirX * (length * 0.5), 0.06, e.z + dirZ * (length * 0.5));
      this.vfxGroup.add(lane);
      e.telegraphMesh = lane;
    } else if (
      kind === 'hellfire_breath' ||
      kind === 'chaos_breath' ||
      kind === 'flame_slash' ||
      kind === 'void_tentacle_slam'
    ) {
      const coneR = kind === 'flame_slash' || kind === 'void_tentacle_slam' ? 8.6 : 11.5;
      const cone = new THREE.Mesh(
        new THREE.CircleGeometry(coneR, 24, -Math.PI * 0.36, Math.PI * 0.72),
        new THREE.MeshBasicMaterial({
          color: kind === 'void_tentacle_slam' ? 0xb638ff : 0xff4518,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      cone.rotation.x = -Math.PI / 2;
      cone.rotation.z = -Math.atan2(dirX, dirZ) + Math.PI / 2;
      cone.position.set(e.x, 0.06, e.z);
      this.vfxGroup.add(cone);
      e.telegraphMesh = cone;
    } else if (
      kind === 'magma_eruption' ||
      kind === 'infernal_leap' ||
      kind === 'apocalypse_rain' ||
      kind === 'abyssal_miasma'
    ) {
      const r = kind === 'infernal_leap' || kind === 'apocalypse_rain' ? 6.4 : 5.4;
      const ring = new THREE.Mesh(
        new THREE.CircleGeometry(r, 28),
        new THREE.MeshBasicMaterial({
          color: kind === 'abyssal_miasma' ? 0xa63bff : 0xff4b1a,
          transparent: true,
          opacity: 0.4,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(e.targetX, 0.06, e.targetZ);
      this.vfxGroup.add(ring);
      e.telegraphMesh = ring;
    } else if (
      kind === 'nova' ||
      kind === 'tail_whip_nova' ||
      kind === 'tail_mace_smash' ||
      kind === 'carapace_barrage' ||
      kind === 'chaos_burst' ||
      kind === 'molten_slam' ||
      kind === 'blood_siphon' ||
      kind === 'eclipse_sigil' ||
      kind === 'sanctuary_slam' ||
      kind === 'arcane_orb_summon' ||
      kind === 'iron_bastion'
    ) {
      const r =
        kind === 'eclipse_sigil' || kind === 'sanctuary_slam'
          ? 8.2
          : kind === 'chaos_burst' || kind === 'tail_whip_nova' || kind === 'molten_slam'
            ? 7.4
            : kind === 'blood_siphon'
              ? 9.2
              : kind === 'tail_mace_smash' || kind === 'iron_bastion'
                ? 6.6
                : kind === 'carapace_barrage' || kind === 'arcane_orb_summon'
                  ? 5.8
                  : e.isBoss
                    ? 6.4
                    : 4.0;
      const ring = new THREE.Mesh(
        new THREE.CircleGeometry(r, 28),
        new THREE.MeshBasicMaterial({
          color: kind === 'blood_siphon' ? 0xe61938 : accent,
          transparent: true,
          opacity: 0.4,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(e.x, 0.06, e.z);
      this.vfxGroup.add(ring);
      e.telegraphMesh = ring;
    }
  }

  private resolveEnemyTelegraphedAttack(
    e: ActiveEnemy,
    dirX: number,
    dirZ: number,
    _dist: number,
    skipNetBroadcast = false
  ) {
    const kind = e.windupKind;
    const localDist = Math.hypot(this.heroX - e.x, this.heroZ - e.z);
    const accent = e.bossDef?.emissiveColor ?? 0xff4d2b;
    // Map windup animation cleanly into its dramatic skeletal cast follow-through
    const windupState = this.windupKindToAnimState(kind);
    if (windupState.startsWith('windup_')) {
      e.castAnimState = windupState.replace('windup_', 'cast_') as BossAnimState;
    }

    if (!skipNetBroadcast && this.isCoopAuthoritative() && e.syncKey) {
      this.callbacks.onLocalEnemyAction?.({
        syncKey: e.syncKey,
        action: 'resolve',
        windupKind: kind,
        x: e.x,
        z: e.z,
        dirX,
        dirZ,
        targetX: e.targetX,
        targetZ: e.targetZ,
        damage: e.damage,
      });
    }

    if (kind === 'charge') {
      e.chargeTime = 0.52;
      this.spawnParticles(e.x, 0.8, e.z, 12, 0xff5a2b, 5.8, 0.95);
    } else if (kind === 'horn_gore_charge') {
      // Abyssal Armored Crab-Behemoth Skill 1: Horn Gore Charge
      e.chargeTime = 0.68;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 4.8,
        colorA: 0x3ed9ff,
        colorB: 0xffffff,
        duration: 0.42,
      });
      this.spawnParticles(e.x, 1.0, e.z, 22, 0x3ed9ff, 7.6, 1.2);
    } else if (kind === 'hellfire_breath' || kind === 'chaos_breath') {
      // Sweeping Hellfire / Chaos Dragon Breath
      e.breathTimer = 1.35;
      e.breathTickTimer = 0.02;
      e.breathBaseYaw = Math.atan2(e.chargeDirX, e.chargeDirZ);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
      this.spawnParticles(e.x, 2.2, e.z, 22, 0xff6b22, 7.6, 1.3);
      e.castAnimTimer = 1.3;
    } else if (kind === 'flame_slash') {
      // Boss I / III: Wide Molten Crescent Slash Wave
      this.vfx.spawnSlashArc({
        x: e.x,
        y: 1.5,
        z: e.z,
        yaw: e.yaw,
        radius: 8.6,
        arcAngle: Math.PI * 0.85,
        colorHex: accent,
        hotHex: 0xffe485,
        duration: 0.45,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.48);
      this.spawnParticles(e.x + dirX * 3, 1.4, e.z + dirZ * 3, 24, accent, 8.4, 1.3);
      if (localDist <= 8.8) {
        this.damageHero(e.damage * 1.35);
      }
      e.castAnimTimer = 0.55;
    } else if (kind === 'chaos_burst') {
      // Boss I: Violet-Gold Chaos Eruption + Dread Shockwave
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 7.8,
        colorA: 0xb84dff,
        colorB: 0xff9d3b,
        duration: 0.58,
      });
      this.vfx.spawnRuneSeal({
        x: e.x,
        z: e.z,
        radius: 6.4,
        colorA: 0xff7b24,
        colorB: 0xb84dff,
        duration: 1.3,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
      this.spawnParticles(e.x, 1.8, e.z, 30, 0xb84dff, 9.2, 1.4);
      if (localDist <= 7.8) {
        this.damageHero(e.damage * 1.42);
      }
      e.castAnimTimer = 0.6;
    } else if (kind === 'apocalypse_rain') {
      // Boss I: Apocalypse Sky Pillars + 10 Radial Chaos Echo Orbs
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.3;
        const bx = e.targetX + (k === 0 ? 0 : Math.cos(a) * 3.8);
        const bz = e.targetZ + (k === 0 ? 0 : Math.sin(a) * 3.8);
        this.vfx.spawnSkyBeam({
          x: bx,
          z: bz,
          radius: 1.9,
          colorA: 0xff6b22,
          colorB: 0xfff0a8,
          duration: 0.9,
        });
        if (Math.hypot(this.heroX - bx, this.heroZ - bz) <= 2.9) {
          this.damageHero(e.damage * 1.38);
        }
      }
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        this.spawnProjectile({
          x: e.x + Math.sin(a) * 1.6,
          z: e.z + Math.cos(a) * 1.6,
          vx: Math.sin(a) * 11.8,
          vz: Math.cos(a) * 11.8,
          fromPlayer: false,
          damage: Math.round(e.damage * 0.8),
          isCrit: false,
          radius: 0.45,
          life: 2.2,
          pierce: false,
          aoeOnHit: 0,
          ailments: [],
          staggerPower: 0,
          colorHex: 0xff7b24,
        });
      }
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.62);
      e.castAnimTimer = 0.65;
    } else if (kind === 'molten_slam') {
      // Boss II: Colossal Forge Hammer Slam + Burning Lava Pool
      this.vfx.spawnShockwave({
        x: e.x + dirX * 2.2,
        z: e.z + dirZ * 2.2,
        radius: 7.4,
        colorA: 0xff4514,
        colorB: 0xffe066,
        duration: 0.56,
      });
      this.vfx.spawnGroundHazard({
        kind: 'fire',
        x: e.x + dirX * 2.2,
        z: e.z + dirZ * 2.2,
        radius: 4.5,
        duration: 4.8,
        damagePerTick: Math.round(e.damage * 0.38),
        fromEnemy: true,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.6);
      this.spawnParticles(e.x + dirX * 2.2, 1.2, e.z + dirZ * 2.2, 30, 0xff5a18, 9.0, 1.45);
      if (localDist <= 7.6) this.damageHero(e.damage * 1.45);
      e.castAnimTimer = 0.55;
    } else if (kind === 'blood_siphon') {
      // Boss V: Crimson Blood-Siphon Beams + Lifesteal Self-Heal!
      this.vfx.spawnLightningBolt({
        from: new THREE.Vector3(e.x, 3.0, e.z),
        to: new THREE.Vector3(e.targetX, 1.2, e.targetZ),
        colorHex: 0xff1c3c,
        thickness: 0.22,
        duration: 0.65,
      });
      this.vfx.spawnRuneSeal({
        x: e.x,
        z: e.z,
        radius: 8.8,
        colorA: 0xe61938,
        colorB: 0xc24dff,
        duration: 1.2,
      });
      this.spawnParticles(e.targetX, 1.4, e.targetZ, 20, 0xff1c3c, 6.8, 1.2);
      if (localDist <= 9.6) {
        const hitDmg = Math.round(e.damage * 1.28);
        this.damageHero(hitDmg);
        const heal = Math.round(hitDmg * (e.bossDef?.lifestealPct ?? 0.35) * 4.2);
        if (this.isCoopAuthoritative()) {
          e.hp = Math.min(e.maxHp, e.hp + heal);
          this.emitDamageNumber(e.x, 4.4, e.z, `+${heal} 吸血`, 'heal');
        }
      }
      e.castAnimTimer = 0.6;
    } else if (kind === 'void_tentacle_slam') {
      // Boss V: Sweeping Violet-Black Tentacle Lash + Void Spikes
      this.vfx.spawnSlashArc({
        x: e.x,
        y: 1.2,
        z: e.z,
        yaw: e.yaw,
        radius: 8.8,
        arcAngle: Math.PI * 0.92,
        colorHex: 0xa63bff,
        hotHex: 0xff66cc,
        duration: 0.45,
      });
      const pts = [1, 2, 3].map((s) => ({
        x: e.x + dirX * (s * 2.8),
        z: e.z + dirZ * (s * 2.8),
        scale: 1.25,
      }));
      this.vfx.spawnSpikeEruption({
        points: pts,
        colorHex: 0x221030,
        emissiveHex: 0xb84dff,
        duration: 1.4,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.52);
      if (localDist <= 8.8) this.damageHero(e.damage * 1.36);
      e.castAnimTimer = 0.55;
    } else if (kind === 'abyssal_miasma') {
      // Boss V / VII: Cursed Void Mist Hazard + Homing Orbs
      this.vfx.spawnGroundHazard({
        kind: 'poison',
        x: e.targetX,
        z: e.targetZ,
        radius: 4.8,
        duration: 5.2,
        damagePerTick: Math.round(e.damage * 0.36),
        fromEnemy: true,
      });
      const baseAngle = Math.atan2(dirX, dirZ);
      for (let k = -2; k <= 2; k++) {
        const a = baseAngle + k * 0.24;
        this.spawnProjectile({
          x: e.x + Math.sin(a) * 1.5,
          z: e.z + Math.cos(a) * 1.5,
          vx: Math.sin(a) * 11.4,
          vz: Math.cos(a) * 11.4,
          fromPlayer: false,
          damage: Math.round(e.damage * 0.85),
          isCrit: false,
          radius: 0.45,
          life: 2.2,
          pierce: false,
          aoeOnHit: 0,
          ailments: [],
          staggerPower: 0,
          colorHex: accent,
        });
      }
      e.castAnimTimer = 0.55;
    } else if (kind === 'eclipse_sigil') {
      // Boss V: Massive Expanding Violet-Crimson Compass Blast
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 8.6,
        colorA: 0xc24dff,
        colorB: 0xff2244,
        duration: 0.62,
      });
      this.vfx.spawnSkyBeam({
        x: e.x,
        z: e.z,
        radius: 2.6,
        colorA: 0xb638ff,
        colorB: 0xffa8ff,
        duration: 0.85,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.6);
      this.spawnParticles(e.x, 1.8, e.z, 34, 0xc24dff, 9.6, 1.45);
      if (localDist <= 8.6) this.damageHero(e.damage * 1.48);
      e.castAnimTimer = 0.62;
    } else if (kind === 'sanctuary_slam') {
      // Boss VI: Twin Claw Heavy Slam inside the Glowing Crimson Ring
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 8.4,
        colorA: 0xe62424,
        colorB: 0xff9b66,
        duration: 0.56,
      });
      this.vfx.spawnRuneSeal({
        x: e.x,
        z: e.z,
        radius: 7.4,
        colorA: 0xff2e2e,
        colorB: 0xffa880,
        duration: 1.25,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.64);
      this.spawnParticles(e.x, 1.4, e.z, 32, 0xe62e2e, 9.2, 1.45);
      if (localDist <= 8.4) this.damageHero(e.damage * 1.44);
      e.castAnimTimer = 0.58;
    } else if (kind === 'arcane_orb_summon') {
      // Boss VI / VII: 8 Violet Arcane Orbs + Summon Sanctuary Skeleton Zealots!
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        this.spawnProjectile({
          x: e.x + Math.sin(a) * 2.2,
          z: e.z + Math.cos(a) * 2.2,
          vx: Math.sin(a) * 11.0,
          vz: Math.cos(a) * 11.0,
          fromPlayer: false,
          damage: Math.round(e.damage * 0.78),
          isCrit: false,
          radius: 0.48,
          life: 2.3,
          pierce: false,
          aoeOnHit: 0,
          ailments: [],
          staggerPower: 0,
          colorHex: 0xb24dff,
        });
      }
      // Host/solo spawns summoned zealots with deterministic syncKeys (replicated via world:sync)
      if (this.isCoopAuthoritative()) {
        const nonBossCount = this.enemies.filter((x) => !x.isBoss && x.koTimer === 0).length;
        if (nonBossCount < 22) {
          for (const side of [-3.2, 3.2]) {
            const sx = e.x + side;
            const sz = e.z + 2.8;
            if (this.isWalkable(sx, sz)) {
              this.spawnEnemy(
                'swarmer',
                sx,
                sz,
                false,
                `mob:summon:${e.syncKey ?? e.id}:${++this.coopSummonSeq}`
              );
              this.spawnParticles(sx, 1.1, sz, 12, 0xb24dff, 5.5, 1.0);
            }
          }
        }
      }
      this.vfx.spawnRuneSeal({
        x: e.x,
        z: e.z,
        radius: 6.2,
        colorA: 0xa63bff,
        colorB: 0xf4dcff,
        duration: 1.1,
      });
      e.castAnimTimer = 0.6;
    } else if (kind === 'colossus_quake') {
      // Boss VI: 3 Radiating Dark Stone Fissures across the Bastion
      const baseYaw = Math.atan2(e.chargeDirX, e.chargeDirZ);
      const spikePts: { x: number; z: number; scale?: number }[] = [];
      for (const offset of [-0.32, 0, 0.32]) {
        const a = baseYaw + offset;
        for (let step = 1; step <= 4; step++) {
          spikePts.push({
            x: e.x + Math.sin(a) * (step * 2.9 + 1.2),
            z: e.z + Math.cos(a) * (step * 2.9 + 1.2),
            scale: 1.1 + step * 0.14,
          });
        }
      }
      this.vfx.spawnSpikeEruption({
        points: spikePts,
        colorHex: 0x3b383c,
        emissiveHex: 0xe63232,
        duration: 1.5,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.56);
      const hitSpike = spikePts.some((pt) => Math.hypot(this.heroX - pt.x, this.heroZ - pt.z) <= 2.35);
      if (hitSpike || localDist <= 4.6) this.damageHero(e.damage * 1.36);
      e.castAnimTimer = 0.55;
    } else if (kind === 'iron_bastion') {
      // Boss VI: Iron Bastion Golden-Crimson Shield Pulse
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 6.8,
        colorA: 0xffb84d,
        colorB: 0xe63232,
        duration: 0.52,
      });
      this.spawnParticles(e.x, 1.8, e.z, 24, 0xffb84d, 7.8, 1.2);
      if (localDist <= 6.8) this.damageHero(e.damage * 1.25);
      e.castAnimTimer = 0.5;
    } else if (kind === 'magma_eruption') {
      // Demonfire Boss Skill 2: Magma Eruption at telegraphed spot
      const tx = e.targetX;
      const tz = e.targetZ;
      const spikePts: { x: number; z: number; scale?: number }[] = [{ x: tx, z: tz, scale: 1.5 }];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        spikePts.push({
          x: tx + Math.cos(a) * 3.1,
          z: tz + Math.sin(a) * 3.1,
          scale: 1.15,
        });
      }
      this.vfx.spawnSpikeEruption({
        points: spikePts,
        colorHex: 0x26120e,
        emissiveHex: 0xff5a1a,
        duration: 1.6,
      });
      this.vfx.spawnShockwave({
        x: tx,
        z: tz,
        radius: 5.8,
        colorA: 0xff4a18,
        colorB: 0xffe066,
        duration: 0.55,
      });
      this.vfx.spawnGroundHazard({
        kind: 'fire',
        x: tx,
        z: tz,
        radius: 4.4,
        duration: 4.8,
        damagePerTick: Math.round(e.damage * 0.4),
        fromEnemy: true,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
      this.spawnParticles(tx, 1.3, tz, 28, 0xff6222, 8.6, 1.4);
      if (Math.hypot(this.heroX - tx, this.heroZ - tz) <= 5.4) {
        this.damageHero(e.damage * 1.4);
      }
      e.castAnimState = 'cast_slam';
      e.castAnimTimer = 0.5;
    } else if (kind === 'infernal_leap') {
      // Demonfire Boss Skill 3: Airborne Parabolic Leap Slam
      e.leapStartX = e.x;
      e.leapStartZ = e.z;
      e.leapDuration = 0.62;
      e.leapTimer = e.leapDuration;
      e.yaw = Math.atan2(e.targetX - e.x, e.targetZ - e.z);
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 4.4,
        colorA: 0xff5218,
        duration: 0.36,
      });
      this.spawnParticles(e.x, 1.0, e.z, 18, 0xff7326, 7.0, 1.1);
    } else if (kind === 'tail_whip_nova') {
      // Demonfire Boss Skill 4: 360° Blazing Tail Whip Slash & Nova
      this.vfx.spawnSlashArc({
        x: e.x,
        y: 1.4,
        z: e.z,
        yaw: e.yaw,
        radius: 7.2,
        arcAngle: Math.PI * 1.9,
        colorHex: 0xff3b14,
        hotHex: 0xffe885,
        duration: 0.42,
      });
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 7.4,
        colorA: 0xff4518,
        colorB: 0xfff0a0,
        duration: 0.52,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.52);
      this.spawnParticles(e.x, 1.4, e.z, 28, 0xff6924, 9.0, 1.35);
      if (localDist <= 7.4) {
        this.damageHero(e.damage * 1.38);
      }
      e.castAnimState = 'cast_tail';
      e.castAnimTimer = 0.52;
    } else if (kind === 'claw_quake_slam') {
      // Abyssal Armored Crab-Behemoth Skill 2: Claw Quake Slam + 3 Radiating Abyssal Spike Lines
      const baseYaw = Math.atan2(e.chargeDirX, e.chargeDirZ);
      const spikePts: { x: number; z: number; scale?: number }[] = [];
      for (const offset of [-0.34, 0, 0.34]) {
        const a = baseYaw + offset;
        for (let step = 1; step <= 4; step++) {
          spikePts.push({
            x: e.x + Math.sin(a) * (step * 2.9 + 1.2),
            z: e.z + Math.cos(a) * (step * 2.9 + 1.2),
            scale: 1.0 + step * 0.14,
          });
        }
      }
      this.vfx.spawnSpikeEruption({
        points: spikePts,
        colorHex: 0x122633,
        emissiveHex: 0x3ed9ff,
        duration: 1.55,
      });
      this.vfx.spawnShockwave({
        x: e.x + e.chargeDirX * 2.4,
        z: e.z + e.chargeDirZ * 2.4,
        radius: 6.2,
        colorA: 0x38d8ff,
        colorB: 0xd9f9ff,
        duration: 0.54,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.58);
      this.spawnParticles(e.x + e.chargeDirX * 2.4, 1.2, e.z + e.chargeDirZ * 2.4, 28, 0x4be0ff, 8.4, 1.4);
      // Hit hero if near any erupted spike
      const hitSpike = spikePts.some((pt) => Math.hypot(this.heroX - pt.x, this.heroZ - pt.z) <= 2.35);
      if (hitSpike || localDist <= 4.6) {
        this.damageHero(e.damage * 1.35);
      }
      e.castAnimState = 'cast_slam';
      e.castAnimTimer = 0.52;
    } else if (kind === 'tail_mace_smash') {
      // Abyssal Armored Crab-Behemoth Skill 3: Morningstar Tail Mace Smash + 10 Radial Orbs
      this.vfx.spawnSlashArc({
        x: e.x,
        y: 1.35,
        z: e.z,
        yaw: e.yaw,
        radius: 6.6,
        arcAngle: Math.PI * 1.85,
        colorHex: 0x2ec7ff,
        hotHex: 0xffffff,
        duration: 0.44,
      });
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: 6.8,
        colorA: 0x38d8ff,
        colorB: 0x7efce0,
        duration: 0.52,
      });
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
      this.spawnParticles(e.x, 1.4, e.z, 30, 0x3ed9ff, 9.0, 1.4);
      if (localDist <= 6.8) {
        this.damageHero(e.damage * 1.4);
      }
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        this.spawnProjectile({
          x: e.x + Math.sin(a) * 1.5,
          z: e.z + Math.cos(a) * 1.5,
          vx: Math.sin(a) * 12.2,
          vz: Math.cos(a) * 12.2,
          fromPlayer: false,
          damage: Math.round(e.damage * 0.85),
          isCrit: false,
          radius: 0.46,
          life: 2.0,
          pierce: false,
          aoeOnHit: 0,
          ailments: [],
          staggerPower: 0,
          colorHex: 0x38d8ff,
        });
      }
      e.castAnimState = 'cast_tail';
      e.castAnimTimer = 0.52;
    } else if (kind === 'carapace_barrage') {
      // Abyssal Armored Crab-Behemoth Skill 4: 12 Spiraling Abyssal Orbs + 2 Frost/Venom Hazards
      const baseAngle = Math.atan2(dirX, dirZ);
      for (let k = 0; k < 12; k++) {
        const a = baseAngle + (k / 12) * Math.PI * 2;
        const speed = 10.5 + (k % 2) * 3.2;
        this.spawnProjectile({
          x: e.x + Math.sin(a) * 1.6,
          z: e.z + Math.cos(a) * 1.6,
          vx: Math.sin(a) * speed,
          vz: Math.cos(a) * speed,
          fromPlayer: false,
          damage: Math.round(e.damage * 0.82),
          isCrit: false,
          radius: 0.45,
          life: 2.3,
          pierce: false,
          aoeOnHit: 0,
          ailments: [],
          staggerPower: 0,
          colorHex: k % 2 === 0 ? 0x38d8ff : 0x45f29b,
        });
      }
      this.vfx.spawnGroundHazard({
        kind: 'frost',
        x: e.targetX,
        z: e.targetZ,
        radius: 3.6,
        duration: 4.5,
        damagePerTick: Math.round(e.damage * 0.36),
        fromEnemy: true,
      });
      this.vfx.spawnGroundHazard({
        kind: 'poison',
        x: e.x + dirX * 4.5,
        z: e.z + dirZ * 4.5,
        radius: 3.2,
        duration: 4.5,
        damagePerTick: Math.round(e.damage * 0.36),
        fromEnemy: true,
      });
      this.vfx.spawnRuneSeal({
        x: e.x,
        z: e.z,
        radius: 5.5,
        colorA: 0x38d8ff,
        colorB: 0x52ff9a,
        duration: 1.0,
      });
      this.spawnParticles(e.x, 2.2, e.z, 26, 0x45f29b, 8.2, 1.3);
      e.castAnimState = 'cast_barrage';
      e.castAnimTimer = 0.58;
    } else if (kind === 'nova') {
      const r = e.isBoss ? 6.6 : 4.2;
      this.vfx.spawnShockwave({
        x: e.x,
        z: e.z,
        radius: r,
        colorA: accent,
        colorB: 0xffffff,
        duration: 0.48,
      });
      this.spawnParticles(e.x, 1.0, e.z, 22, accent, 7.8, 1.25);
      if (localDist <= r + 0.6) {
        this.damageHero(e.damage * 1.35);
      }
    } else if (kind === 'volley') {
      const count = e.isBoss ? 7 : 3;
      const spread = e.isBoss ? 0.24 : 0.28;
      const baseAngle = Math.atan2(dirX, dirZ);
      const color = e.isBoss ? e.bossDef!.emissiveColor : 0x52ff7a;
      for (let k = 0; k < count; k++) {
        const offset = (k - (count - 1) / 2) * spread;
        const a = baseAngle + offset;
        this.spawnProjectile({
          x: e.x + Math.sin(a) * 1.1,
          z: e.z + Math.cos(a) * 1.1,
          vx: Math.sin(a) * 12,
          vz: Math.cos(a) * 12,
          fromPlayer: false,
          damage: e.damage,
          isCrit: false,
          radius: 0.42,
          life: 2.1,
          pierce: false,
          aoeOnHit: 0,
          ailments: [],
          staggerPower: 0,
          colorHex: color,
        });
      }
    }
    e.windupKind = 'none';
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.shaderMat) {
        p.shaderMat.uniforms.uTime.value = this.runTimeSec;
      }

      // Ball Lightning continuous zaps
      if (p.zapInterval && p.fromPlayer) {
        p.zapTimer = (p.zapTimer ?? 0) - dt;
        if (p.zapTimer <= 0) {
          p.zapTimer = p.zapInterval;
          for (const e of this.enemies) {
            if (e.koTimer > 0) continue;
            if (Math.hypot(e.x - p.x, e.z - p.z) <= 5.2) {
              this.vfx.spawnLightningBolt({
                from: new THREE.Vector3(p.x, p.y, p.z),
                to: new THREE.Vector3(e.x, 1.3, e.z),
                colorHex: p.colorHex,
                thickness: 0.08,
                duration: 0.18,
              });
              this.applyDamageToEnemy(e, Math.round(p.damage * 0.55), false, false, p.ailments, 6);
              break;
            }
          }
        }
      }

      let remove = p.life <= 0 || !this.isWalkable(p.x, p.z);

      if (!remove && p.fromPlayer) {
        for (const e of this.enemies) {
          if (e.koTimer > 0 || p.hitIds.has(e.id)) continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) <= e.radius + p.radius) {
            p.hitIds.add(e.id);
            this.applyDamageToEnemy(e, p.damage, p.isCrit, false, p.ailments, p.staggerPower);
            if (p.aoeOnHit > 1.4) {
              this.vfx.spawnShockwave({
                x: p.x,
                z: p.z,
                radius: p.aoeOnHit,
                colorA: p.colorHex,
                duration: 0.34,
              });
              this.spawnParticles(p.x, 1.0, p.z, 14, p.colorHex, 6.2, 1.05);
              if (p.spawnFireOnHit) {
                this.vfx.spawnGroundHazard({
                  kind: 'fire',
                  x: p.x,
                  z: p.z,
                  radius: Math.min(3.4, p.aoeOnHit * 0.72),
                  duration: 3.2,
                  damagePerTick: Math.round(p.damage * 0.25),
                });
              }
              for (const other of this.enemies) {
                if (other.id !== e.id && other.koTimer === 0) {
                  if (Math.hypot(other.x - p.x, other.z - p.z) <= p.aoeOnHit) {
                    this.applyDamageToEnemy(other, Math.round(p.damage * 0.7), false, false, p.ailments, p.staggerPower * 0.5);
                  }
                }
              }
            }
            if (!p.pierce) {
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && !p.fromPlayer) {
        if (Math.hypot(this.heroX - p.x, this.heroZ - p.z) <= 0.9 + p.radius) {
          this.damageHero(p.damage);
          remove = true;
        }
      }

      if (remove) {
        this.vfxGroup.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateHammers(dt: number) {
    for (let i = this.hammers.length - 1; i >= 0; i--) {
      const h = this.hammers[i];
      h.life -= dt;
      h.angle += dt * 5.8;
      h.radius = Math.min(6.2, h.radius + dt * 1.5);
      const hx = this.heroX + Math.cos(h.angle) * h.radius;
      const hz = this.heroZ + Math.sin(h.angle) * h.radius;
      h.mesh.position.set(hx, 1.25, hz);
      h.mesh.rotation.y += dt * 12;

      for (const [eid, cd] of h.hitCooldown.entries()) {
        if (cd - dt <= 0) h.hitCooldown.delete(eid);
        else h.hitCooldown.set(eid, cd - dt);
      }

      for (const e of this.enemies) {
        if (e.koTimer > 0 || h.hitCooldown.has(e.id)) continue;
        if (Math.hypot(e.x - hx, e.z - hz) <= e.radius + 0.9) {
          h.hitCooldown.set(e.id, 0.42);
          this.applyDamageToEnemy(e, h.damage, h.isCrit, false, h.ailments, h.staggerPower);
        }
      }

      if (h.life <= 0) {
        this.vfxGroup.remove(h.mesh);
        this.hammers.splice(i, 1);
      }
    }
  }

  private updateSkeletons(dt: number) {
    for (let i = this.skeletons.length - 1; i >= 0; i--) {
      const s = this.skeletons[i];
      s.life -= dt;
      s.attackCd = Math.max(0, s.attackCd - dt);

      let target: ActiveEnemy | null = null;
      let bestD = 18;
      for (const e of this.enemies) {
        if (e.koTimer > 0) continue;
        const d = Math.hypot(e.x - s.x, e.z - s.z);
        if (d < bestD) {
          bestD = d;
          target = e;
        }
      }

      if (target) {
        const dx = target.x - s.x;
        const dz = target.z - s.z;
        const d = Math.max(0.01, Math.hypot(dx, dz));
        if (d > target.radius + 1.1) {
          s.x += (dx / d) * 6.4 * dt;
          s.z += (dz / d) * 6.4 * dt;
        } else if (s.attackCd <= 0) {
          s.attackCd = 0.9;
          this.applyDamageToEnemy(target, s.damage, false, false, [], 8);
        }
        s.mesh.rotation.y = Math.atan2(dx, dz);
      } else {
        const desiredX = this.heroX + Math.cos(this.runTimeSec + i * 2) * 2.5;
        const desiredZ = this.heroZ + Math.sin(this.runTimeSec + i * 2) * 2.5;
        s.x += (desiredX - s.x) * Math.min(1, dt * 3);
        s.z += (desiredZ - s.z) * Math.min(1, dt * 3);
      }
      s.mesh.position.set(s.x, 0, s.z);

      if (s.life <= 0) {
        this.entityGroup.remove(s.mesh);
        this.skeletons.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 11.5 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const s = p.size * (1 - p.life / p.maxLife);
      _v3A.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.set(s, s, s);
      _mat4.compose(_v3A, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateCamera(dt: number) {
    let desiredX = this.heroX + 9.5;
    let desiredY = 17.5;
    let desiredZ = this.heroZ + 14.5;
    let lookX = this.heroX;
    let lookY = 1.1;
    let lookZ = this.heroZ;

    if (this.mode === 'dark_abyss') {
      // Wide, heroic 3/4 isometric framing for the doubled 22m Boss Arenas, 6m+ Rigged Bosses,
      // and towering Monument Backdrops (Clockwork Sun, Abyssal Spires, Colossal Stone Face)!
      desiredX = this.heroX + 11.2;
      desiredY = 15.6;
      desiredZ = this.heroZ + 17.5;
      lookY = 2.7;

      let nearBoss: ActiveEnemy | null = null;
      let bestD = 27;
      for (const e of this.enemies) {
        if (e.isBoss && e.koTimer === 0) {
          const d = Math.hypot(e.x - this.heroX, e.z - this.heroZ);
          if (d < bestD) {
            bestD = d;
            nearBoss = e;
          }
        }
      }
      if (nearBoss) {
        lookX = this.heroX * 0.5 + nearBoss.x * 0.5;
        lookZ = this.heroZ * 0.5 + nearBoss.z * 0.5;
      }
    }

    const damp = 1 - Math.exp(-6.5 * dt);
    this.camPos.x += (desiredX - this.camPos.x) * damp;
    this.camPos.y += (desiredY - this.camPos.y) * damp;
    this.camPos.z += (desiredZ - this.camPos.z) * damp;

    this.camLook.x += (lookX - this.camLook.x) * damp;
    this.camLook.y += (lookY - this.camLook.y) * damp;
    this.camLook.z += (lookZ - this.camLook.z) * damp;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.85;
      shakeX = (Math.random() - 0.5) * 2 * mag;
      shakeY = (Math.random() - 0.5) * 2 * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
    }

    this.camera.position.set(
      this.camPos.x + shakeX,
      this.camPos.y + shakeY,
      this.camPos.z
    );
    this.camera.lookAt(this.camLook);

    this.keyLight.position.set(this.heroX + 18, 32, this.heroZ + 16);
    this.keyLight.target.position.set(this.heroX, 0, this.heroZ);
  }

  private emitHudSnapshot() {
    const classSkills = SKILLS.filter(
      (s) => s.classId === this.saveState.classId && s.hotbarSlot !== undefined
    ).sort((a, b) => (a.hotbarSlot ?? 0) - (b.hotbarSlot ?? 0));

    const skillSlots: ActiveSkillHudSlot[] = classSkills.map((s) => {
      const slotIdx = s.hotbarSlot ?? 0;
      const rank = this.saveState.skillRanks[s.id] ?? (s.tier === 0 ? 1 : 0);
      const gems = this.saveState.skillGems?.[s.id] ?? [];
      const eff = computeEffectiveSkillParams(s, Math.max(1, rank), gems);
      const cdRem = this.skillCooldowns[s.id] ?? 0;
      return {
        slotIndex: slotIdx,
        skillId: s.id,
        name: s.name,
        keyLabel: HOTBAR_KEY_LABELS[slotIdx] ?? String(slotIdx + 1),
        cooldownRemaining: Number(cdRem.toFixed(1)),
        cooldownTotal: eff.cooldown,
        manaCost: eff.manaCost,
        rank,
        accentColor: s.accentColor,
        canCast: rank > 0 && cdRem <= 0 && this.heroMana >= eff.manaCost,
        gems,
      };
    });

    let boss: ActiveEnemy | undefined;
    if (this.mode === 'dark_abyss') {
      // Show the nearest alive Dark Abyss Hell Boss within 26 units!
      let bestDist = 26;
      for (const e of this.enemies) {
        if (e.isBoss && e.koTimer === 0) {
          const d = Math.hypot(e.x - this.heroX, e.z - this.heroZ);
          if (d < bestDist) {
            bestDist = d;
            boss = e;
          }
        }
      }
    } else {
      boss = this.enemies.find((e) => e.isBoss && e.koTimer === 0);
    }

    const bossAilments: AilmentType[] = boss
      ? (Object.keys(boss.ailments).filter(
          (k) => (boss.ailments[k as AilmentType] ?? 0) > 0
        ) as AilmentType[])
      : [];
    const act = ACTS[this.actIndex];
    const nearestAbyssZone =
      this.mode === 'dark_abyss'
        ? getNearestDarkAbyssZone(this.heroX, this.heroZ)
        : null;

    let nearbyLootName: string | null = null;
    for (const l of this.groundLoot) {
      if (Math.hypot(l.x - this.heroX, l.z - this.heroZ) < 5.0) {
        nearbyLootName = l.item.name;
        break;
      }
    }

    const minimapEntities: MinimapEntity[] = [
      { x: this.heroX, z: this.heroZ, kind: 'player' },
      ...this.enemies
        .filter((e) => e.koTimer === 0)
        .map((e) => ({
          x: e.x,
          z: e.z,
          kind: (e.isBoss ? 'boss' : e.isElite ? 'elite' : 'enemy') as MinimapEntity['kind'],
        })),
      ...this.groundLoot.map((l) => ({
        x: l.x,
        z: l.z,
        kind: 'loot' as const,
      })),
      ...this.shrines
        .filter((s) => !s.used)
        .map((s) => ({ x: s.x, z: s.z, kind: 'shrine' as const })),
      ...this.skeletons.map((s) => ({
        x: s.x,
        z: s.z,
        kind: 'minion' as const,
      })),
    ];
    if (this.mode === 'campaign') {
      minimapEntities.push({ x: -7.5, z: 5.5, kind: 'portal' });
    }
    if (this.mode === 'dark_abyss' && this.abyssWorldHandle) {
      for (const bf of this.abyssWorldHandle.bonfires) {
        minimapEntities.push({ x: bf.x, z: bf.z, kind: 'shrine' });
      }
      for (const ch of this.abyssWorldHandle.chests) {
        if (!ch.opened) minimapEntities.push({ x: ch.x, z: ch.z, kind: 'loot' });
      }
    }
    for (const rm of this.remoteHeroes.values()) {
      if (rm.alive) {
        minimapEntities.push({ x: rm.x, z: rm.z, kind: 'teammate' });
      }
    }
    this.lastZoneLabel =
      this.mode === 'dark_abyss' && nearestAbyssZone
        ? `黑暗深渊 · ${nearestAbyssZone.roman} ${nearestAbyssZone.regionName}`
        : this.mode === 'boss_arena'
          ? `魔神试炼 · ${boss?.name ?? '远古魔神'}`
          : this.mode === 'dungeon'
            ? `无尽秘境 · 第 ${this.dungeonTier} 层`
            : `${act.roman} · ${act.name}`;

    this.callbacks.onHudUpdate({
      hp: Math.round(this.heroHp),
      maxHp: this.heroStats.maxHp,
      mana: Math.round(this.heroMana),
      maxMana: this.heroStats.maxMana,
      level: this.saveState.level,
      xp: this.saveState.xp,
      xpNeeded: xpRequiredForLevel(this.saveState.level),
      gold: this.saveState.gold,
      hpPotions: this.saveState.hpPotions,
      manaPotions: this.saveState.manaPotions,
      dodgeCooldown: Number(this.dodgeCooldown.toFixed(1)),
      dodgeCooldownTotal: DODGE_COOLDOWN_TOTAL,
      isDodging: this.dodgeTimer > 0,
      activeBuffText:
        this.heroFuryBuffTimer > 0
          ? `先祖战意 +28% (${this.heroFuryBuffTimer.toFixed(0)}s)`
          : null,
      mode: this.mode,
      actIndex: this.actIndex,
      dungeonTier: this.dungeonTier,
      abyssZoneOrder: nearestAbyssZone?.order ?? this.abyssLastZoneOrder,
      abyssBossesDefeated: this.abyssDefeatedOrders.size,
      zoneName:
        this.mode === 'dark_abyss' && nearestAbyssZone
          ? `黑暗深渊 · ${nearestAbyssZone.roman} ${nearestAbyssZone.regionName}`
          : this.mode === 'boss_arena'
            ? `魔神试炼 · ${boss?.name ?? '远古魔神'}`
            : this.mode === 'dungeon'
              ? `无尽秘境 · 第 ${this.dungeonTier} 层`
              : `${act.roman} · ${act.name}`,
      zoneSubtitle:
        this.mode === 'dark_abyss' && nearestAbyssZone
          ? `${nearestAbyssZone.regionSubtitle} · ${nearestAbyssZone.traits}`
          : this.mode === 'boss_arena'
            ? '3D 骨骼魔神斗兽场 · 必掉暗金与套装装备'
            : this.mode === 'dungeon'
              ? '程序生成地牢 · 暗金与套装掉率大幅提升'
              : act.subtitle,
      objectiveText:
        this.mode === 'dark_abyss'
          ? boss
            ? `击败 ${boss.name}（八狱征服 ${this.abyssDefeatedOrders.size}/8 · 按 N 打开总览地图）`
            : `沿石桥探索八狱（已打破 ${this.abyssDefeatedOrders.size}/8 锁链 · 按 N 快速传送）`
          : boss
            ? `击败魔神首领：${boss.name}`
            : this.mode === 'boss_arena'
              ? '魔神已伏诛，拾取战利品或切换另一位魔神'
              : this.mode === 'dungeon'
                ? '肃清秘境魔物以召唤裂隙守护者'
                : `净化区域恶魔，逼迫${act.boss.name}现身`,
      objectiveProgress:
        this.mode === 'dark_abyss'
          ? this.abyssDefeatedOrders.size
          : Math.min(this.stageKills, this.stageKillGoal),
      objectiveTarget:
        this.mode === 'dark_abyss' ? DARK_ABYSS_ZONES.length : this.stageKillGoal,
      bossActive: Boolean(boss),
      bossName: boss?.name ?? '',
      bossTitle: boss?.bossDef?.title ?? '',
      bossHp: Math.round(boss?.hp ?? 0),
      bossMaxHp: boss?.maxHp ?? 1,
      bossStagger: Math.round(boss?.stagger ?? 0),
      bossMaxStagger: boss?.maxStagger ?? 100,
      bossStunned: (boss?.stunTimer ?? 0) > 0,
      bossAilments,
      skills: skillSlots,
      comboCount: this.comboCount,
      groundLootCount: this.groundLoot.length,
      nearbyLootName,
      minimapEntities,
      worldRadius: this.worldRadius,
      dungeonWalls: this.mode === 'dungeon' ? this.dungeonWalls : undefined,
      runOutcome: this.runOutcome,
      toastMessage: this.toastMessage,
      coopPartyScale: this.coopPartyScale,
    });
  }

  // ============================================================================
  // MULTIPLAYER CO-OP SYNC (Up to 4 Concurrent Online Heroes in Shared 3D Scene)
  // ============================================================================

  public getCoopSceneState(): CoopSceneState {
    return {
      mode: this.mode,
      actIndex: this.actIndex,
      dungeonTier: this.dungeonTier,
      abyssZoneOrder: this.abyssLastZoneOrder,
      pinnacleBossId: this.currentPinnacleBossId,
    };
  }

  public getLocalPlayerSyncState() {
    return {
      x: Number(this.heroX.toFixed(2)),
      z: Number(this.heroZ.toFixed(2)),
      yaw: Number(this.heroYaw.toFixed(3)),
      hp: Math.round(this.heroHp),
      maxHp: this.heroStats.maxHp,
      level: this.saveState.level,
      classId: this.saveState.classId,
      zoneName: this.lastZoneLabel,
    };
  }

  public warpToCoords(x: number, z: number, label?: string) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this.heroX = x;
    this.heroZ = z;
    this.moveTarget = null;
    this.heroRig.root.position.set(this.heroX, 0, this.heroZ);
    this.camPos.set(this.heroX + 11.2, 16.0, this.heroZ + 17.5);
    this.camLook.set(this.heroX, 2.0, this.heroZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.vfx.spawnShockwave({
      x: this.heroX,
      z: this.heroZ,
      radius: 4.5,
      colorA: 0x47e89b,
      colorB: 0xffffff,
      duration: 0.45,
    });
    if (label) {
      this.showToast(`已传送至队友「${label}」身旁`);
    }
    this.emitHudSnapshot();
  }

  public applyCoopScene(scene: CoopSceneState, byPlayerName?: string) {
    if (this.screenState !== 'playing') {
      this.screenState = 'playing';
      this.callbacks.onGameStateChange('playing');
    }
    const alreadySame =
      this.mode === scene.mode &&
      (scene.mode === 'dark_abyss'
        ? this.abyssLastZoneOrder === scene.abyssZoneOrder
        : scene.mode === 'campaign'
          ? this.actIndex === scene.actIndex
          : scene.mode === 'dungeon'
            ? this.dungeonTier === scene.dungeonTier
            : this.currentPinnacleBossId === scene.pinnacleBossId);

    if (alreadySame) return;

    if (scene.mode === 'dark_abyss') {
      this.enterDarkAbyss(scene.abyssZoneOrder || 1);
    } else if (scene.mode === 'dungeon') {
      this.enterDungeonRift(scene.dungeonTier || 1);
    } else if (scene.mode === 'boss_arena') {
      this.enterBossArena(scene.pinnacleBossId || 'boss_demonfire');
    } else {
      this.loadCampaignAct(scene.actIndex || 0, true);
    }

    if (byPlayerName) {
      this.showToast(`已随「${byPlayerName}」同步进入小队战场`);
    }
  }

  public syncRemotePlayers(players: CoopPlayerState[], selfId: string | null) {
    const activeIds = new Set<string>();
    for (const p of players) {
      if (p.id === selfId) continue;
      activeIds.add(p.id);
      const existing = this.remoteHeroes.get(p.id);
      if (!existing || existing.classId !== p.classId) {
        if (existing) this.removeRemoteHero(p.id);
        this.createRemoteHero(p);
      } else {
        existing.name = p.name;
        existing.targetX = p.x;
        existing.targetZ = p.z;
        existing.targetYaw = p.yaw;
        existing.hp = p.hp;
        existing.maxHp = Math.max(1, p.maxHp);
        existing.level = p.level;
        existing.anim = p.anim;
        existing.alive = p.alive;
        existing.rig.root.visible = p.alive;
        this.drawRemoteNameplate(existing);
      }
    }

    for (const id of Array.from(this.remoteHeroes.keys())) {
      if (!activeIds.has(id)) {
        this.removeRemoteHero(id);
      }
    }
  }

  public playRemoteSkillVfx(cast: CoopSkillCastPayload) {
    const colorHex = parseInt((cast.accentColor || '#47e89b').replace('#', ''), 16) || 0x47e89b;
    const r = Math.max(2.6, Math.min(8.5, cast.radius || 4.2));
    this.vfx.spawnShockwave({
      x: cast.targetX,
      z: cast.targetZ,
      radius: r,
      colorA: colorHex,
      colorB: 0xffffff,
      duration: 0.42,
    });
    if (Math.hypot(cast.targetX - cast.x, cast.targetZ - cast.z) > 1.4) {
      this.vfx.spawnLightningBolt({
        from: new THREE.Vector3(cast.x, 1.35, cast.z),
        to: new THREE.Vector3(cast.targetX, 1.15, cast.targetZ),
        colorHex,
        thickness: 0.09,
        duration: 0.24,
      });
    }
    this.spawnParticles(cast.targetX, 1.2, cast.targetZ, 12, colorHex, 6.4, 1.0);
  }

  private isCoopAuthoritative(): boolean {
    return !this.coopConnected || this.coopIsHost;
  }

  private getNearestEnemyTarget(ex: number, ez: number): {
    x: number;
    z: number;
    dist: number;
    dirX: number;
    dirZ: number;
    isLocal: boolean;
  } {
    let bestX = this.heroX;
    let bestZ = this.heroZ;
    let bestDist = this.heroHp > 0 ? Math.hypot(bestX - ex, bestZ - ez) : Infinity;
    let isLocal = true;

    for (const actor of this.remoteHeroes.values()) {
      if (!actor.alive || actor.hp <= 0) continue;
      const d = Math.hypot(actor.x - ex, actor.z - ez);
      if (d < bestDist) {
        bestDist = d;
        bestX = actor.x;
        bestZ = actor.z;
        isLocal = false;
      }
    }

    if (!Number.isFinite(bestDist)) {
      bestX = this.heroX;
      bestZ = this.heroZ;
      bestDist = Math.hypot(bestX - ex, bestZ - ez);
      isLocal = true;
    }

    const safeDist = Math.max(0.001, bestDist);
    return {
      x: bestX,
      z: bestZ,
      dist: bestDist,
      dirX: (bestX - ex) / safeDist,
      dirZ: (bestZ - ez) / safeDist,
      isLocal,
    };
  }

  public setCoopAuthority(connected: boolean, isHost: boolean, partyScale: number) {
    const safeScale =
      Number.isFinite(partyScale) && partyScale >= 1 ? Number(partyScale.toFixed(2)) : 1.0;
    const prevScale = this.coopPartyScale;
    const wasHost = this.coopIsHost;

    this.coopConnected = connected;
    this.coopIsHost = connected && isHost;
    this.coopPartyScale = connected ? safeScale : 1.0;

    if (Math.abs(this.coopPartyScale - prevScale) > 0.001) {
      this.rescaleAllEnemies(this.coopPartyScale);
    }

    if (this.coopConnected && this.coopIsHost && (!wasHost || this.coopPartyScale !== prevScale)) {
      this.coopWorldSyncAccum = 1.0;
      this.emitHostWorldSync();
    }
    this.emitHudSnapshot();
  }

  private rescaleAllEnemies(scale: number) {
    const safeScale = Math.max(1, scale || 1);
    for (const e of this.enemies) {
      if (e.koTimer > 0) continue;
      const prevMax = Math.max(1, e.maxHp);
      const nextMax = Math.max(1, Math.round(e.baseMaxHp * safeScale));
      const hpRatio = Math.max(0, Math.min(1, e.hp / prevMax));
      e.maxHp = nextMax;
      e.hp = Math.max(1, Math.min(nextMax, Math.round(nextMax * hpRatio)));
      e.damage = Math.max(1, Math.round(e.baseDamage * safeScale));
    }
  }

  private emitHostWorldSync() {
    if (!this.coopConnected || !this.coopIsHost) return;
    const payload: CoopEnemySyncInput[] = [];
    for (const e of this.enemies) {
      if (!e.syncKey) continue;
      if (e.koTimer > 0) continue;
      // Keep Dark Abyss packet compact by syncing all Bosses + mobs within 145m of any hero
      if (this.mode === 'dark_abyss' && !e.isBoss) {
        let nearAny = Math.hypot(this.heroX - e.x, this.heroZ - e.z) < 145;
        if (!nearAny) {
          for (const actor of this.remoteHeroes.values()) {
            if (Math.hypot(actor.x - e.x, actor.z - e.z) < 145) {
              nearAny = true;
              break;
            }
          }
        }
        if (!nearAny) continue;
      }
      const animState: CoopEnemyAnimState =
        e.stunTimer > 0
          ? 'stunned'
          : e.leapTimer > 0
            ? 'leap'
            : e.breathTimer > 0
              ? 'breath'
              : e.chargeTime > 0
                ? 'charge'
                : e.windupTimer > 0
                  ? 'windup'
                  : e.castAnimTimer > 0
                    ? 'cast'
                    : Math.abs(e.vx) > 0.2 || Math.abs(e.vz) > 0.2
                      ? 'walk'
                      : 'idle';

      payload.push({
        syncKey: e.syncKey,
        x: Number(e.x.toFixed(2)),
        z: Number(e.z.toFixed(2)),
        yaw: Number(e.yaw.toFixed(3)),
        arcY: Number((e.netArcY || 0).toFixed(2)),
        hp: Math.round(e.hp),
        maxHp: Math.round(e.maxHp),
        baseMaxHp: Math.round(e.baseMaxHp),
        killed: e.hp <= 0 || e.koTimer > 0,
        isBoss: e.isBoss,
        isElite: e.isElite,
        archetype: e.archetype,
        bossId: e.bossDef?.id,
        abyssZoneOrder: e.abyssZoneOrder,
        animState,
        stunned: e.stunTimer > 0,
      });
    }
    this.callbacks.onLocalWorldSync?.({
      stageKills: this.stageKills,
      bossSpawned: this.bossSpawned,
      entities: payload,
    });
  }

  public applyRemoteEntityHp(update: CoopDamageBroadcast) {
    const target = this.enemies.find((e) => e.syncKey === update.syncKey && e.koTimer === 0);
    if (!target) return;

    const prevHp = target.hp;
    if (update.baseMaxHp > 0) target.baseMaxHp = update.baseMaxHp;
    if (update.maxHp > 0) target.maxHp = update.maxHp;
    target.hp = Math.min(target.maxHp, update.hp);
    target.hitFlashTimer = 0.08;

    // Show teammate's hit VFX when another player dealt the blow
    if (update.hp < prevHp) {
      this.vfx.spawnHitImpact(target.x, target.isBoss ? 2.1 : 1.3, target.z, 0x47e89b, update.isCrit);
      this.emitDamageNumber(
        target.x,
        target.isBoss ? 4.1 : 2.3,
        target.z,
        `${update.byPlayerName} -${update.damage}`,
        update.isCrit ? 'crit' : 'normal'
      );
    }

    if ((update.killed || target.hp <= 0) && target.koTimer === 0) {
      this.handleEnemyKilled(target);
    }
  }

  public applyInitialEntitiesSync(
    entities: CoopEntityState[],
    stageKills?: number,
    bossSpawned?: boolean,
    partyScale?: number
  ) {
    if (typeof partyScale === 'number' && partyScale >= 1) {
      this.setCoopAuthority(this.coopConnected, this.coopIsHost, partyScale);
    }
    this.reconcileRemoteWorldState(entities, stageKills, bossSpawned, true);
    this.emitHudSnapshot();
  }

  public applyWorldStateSync(
    entities: CoopEntityState[],
    stageKills?: number,
    bossSpawned?: boolean,
    partyScale?: number
  ) {
    if (this.isCoopAuthoritative()) return;
    if (typeof partyScale === 'number' && partyScale >= 1 && Math.abs(partyScale - this.coopPartyScale) > 0.001) {
      this.setCoopAuthority(this.coopConnected, false, partyScale);
    }
    this.reconcileRemoteWorldState(entities, stageKills, bossSpawned, false);
  }

  private reconcileRemoteWorldState(
    entities: CoopEntityState[],
    stageKills?: number,
    bossSpawned?: boolean,
    snapImmediate = false
  ) {
    if (typeof stageKills === 'number' && stageKills > this.stageKills && this.mode !== 'dark_abyss') {
      this.stageKills = stageKills;
    }
    if (bossSpawned && !this.bossSpawned && this.mode !== 'dark_abyss') {
      const bossEnt = entities.find((ent) => ent.isBoss && !ent.killed);
      if (bossEnt?.bossId) {
        this.spawnStageBoss(bossEnt.bossId, bossEnt.x, bossEnt.z);
      }
    }

    for (const ent of entities) {
      let target = this.enemies.find((e) => e.syncKey === ent.syncKey && e.koTimer === 0);
      if (!target) {
        if (ent.killed || ent.hp <= 0) {
          if (ent.isBoss && ent.abyssZoneOrder) {
            this.abyssDefeatedOrders.add(ent.abyssZoneOrder);
          }
          continue;
        }
        target = this.spawnMissingSyncedEntity(ent);
        if (!target) continue;
      }

      if (ent.killed || ent.hp <= 0) {
        target.hp = 0;
        target.koTimer = 0.01;
        this.entityGroup.remove(target.mesh);
        if (target.isBoss && target.abyssZoneOrder) {
          this.abyssDefeatedOrders.add(target.abyssZoneOrder);
        }
        continue;
      }

      if (ent.baseMaxHp > 0) target.baseMaxHp = ent.baseMaxHp;
      if (ent.maxHp > 0) target.maxHp = ent.maxHp;
      target.hp = Math.min(target.maxHp, ent.hp);

      if (typeof ent.x === 'number' && Number.isFinite(ent.x)) {
        target.netTargetX = ent.x;
        if (snapImmediate) {
          target.x = ent.x;
          target.mesh.position.x = ent.x;
        }
      }
      if (typeof ent.z === 'number' && Number.isFinite(ent.z)) {
        target.netTargetZ = ent.z;
        if (snapImmediate) {
          target.z = ent.z;
          target.mesh.position.z = ent.z;
        }
      }
      if (typeof ent.yaw === 'number' && Number.isFinite(ent.yaw)) {
        target.netTargetYaw = ent.yaw;
        if (snapImmediate) {
          target.yaw = ent.yaw;
          target.mesh.rotation.y = ent.yaw;
        }
      }
      if (typeof ent.arcY === 'number' && Number.isFinite(ent.arcY)) {
        target.netArcY = ent.arcY;
      }
      if (ent.animState) {
        target.netAnimState = ent.animState;
      }
      if (ent.stunned) {
        target.stunTimer = Math.max(target.stunTimer, 0.2);
      } else {
        target.stunTimer = 0;
      }
    }
  }

  private spawnMissingSyncedEntity(ent: CoopEntityState): ActiveEnemy | undefined {
    const sx = typeof ent.x === 'number' && Number.isFinite(ent.x) ? ent.x : 0;
    const sz = typeof ent.z === 'number' && Number.isFinite(ent.z) ? ent.z : 0;
    if (ent.isBoss) {
      const abyssZone = ent.abyssZoneOrder
        ? DARK_ABYSS_ZONES.find((z) => z.order === ent.abyssZoneOrder)
        : DARK_ABYSS_ZONES.find((z) => z.boss.id === ent.bossId || `boss:${z.boss.id}` === ent.syncKey);
      if (abyssZone) {
        this.spawnBossEntity(abyssZone.boss, sx, sz, abyssZone.order, false, ent.syncKey);
      } else {
        const pinnacle = PINNACLE_BOSSES.find(
          (b) => b.id === ent.bossId || `boss:${b.id}` === ent.syncKey
        );
        const actBoss = ACTS.map((a) => a.boss).find(
          (b) => b.id === ent.bossId || `boss:${b.id}` === ent.syncKey
        );
        const found = pinnacle ?? actBoss;
        if (found) {
          this.spawnStageBoss(found.id, sx, sz);
        }
      }
    } else {
      this.spawnEnemy(
        ent.archetype ?? 'swarmer',
        sx,
        sz,
        Boolean(ent.isElite),
        ent.syncKey
      );
    }
    return this.enemies.find((e) => e.syncKey === ent.syncKey && e.koTimer === 0);
  }

  public applyRemoteEnemyAction(payload: CoopEnemyActionPayload) {
    if (this.isCoopAuthoritative()) return;

    if (payload.action === 'stage_boss' && payload.bossId) {
      this.spawnStageBoss(payload.bossId, payload.x, payload.z);
      return;
    }

    const target = this.enemies.find((e) => e.syncKey === payload.syncKey && e.koTimer === 0);
    if (!target) return;

    target.x = payload.x;
    target.z = payload.z;
    target.netTargetX = payload.x;
    target.netTargetZ = payload.z;
    target.targetX = payload.targetX;
    target.targetZ = payload.targetZ;
    target.chargeDirX = payload.dirX;
    target.chargeDirZ = payload.dirZ;
    target.yaw = Math.atan2(payload.dirX, payload.dirZ);
    target.netTargetYaw = target.yaw;
    target.mesh.position.set(target.x, target.netArcY || 0, target.z);
    target.mesh.rotation.y = target.yaw;

    if (payload.action === 'windup' && payload.windupKind) {
      this.startEnemyWindup(
        target,
        payload.windupKind as ActiveEnemy['windupKind'],
        payload.duration ?? 0.65,
        payload.dirX,
        payload.dirZ,
        payload.targetX,
        payload.targetZ,
        true
      );
    } else if (payload.action === 'resolve') {
      if (target.telegraphMesh) {
        this.vfxGroup.remove(target.telegraphMesh);
        target.telegraphMesh = undefined;
      }
      if (payload.windupKind) {
        target.windupKind = payload.windupKind as ActiveEnemy['windupKind'];
      }
      target.windupTimer = 0;
      const localDist = Math.hypot(this.heroX - target.x, this.heroZ - target.z);
      this.resolveEnemyTelegraphedAttack(target, payload.dirX, payload.dirZ, localDist, true);
    } else if (payload.action === 'ranged') {
      this.spawnProjectile({
        x: target.x + payload.dirX * 0.7,
        z: target.z + payload.dirZ * 0.7,
        vx: payload.dirX * 12.5,
        vz: payload.dirZ * 12.5,
        fromPlayer: false,
        damage: payload.damage || target.damage,
        isCrit: false,
        radius: 0.36,
        life: 1.9,
        pierce: false,
        aoeOnHit: 0,
        ailments: [],
        staggerPower: 0,
        colorHex: 0xff5a3d,
      });
    } else if (payload.action === 'melee') {
      const localDist = Math.hypot(this.heroX - target.x, this.heroZ - target.z);
      if (localDist <= 2.65) {
        this.damageHero(payload.damage || target.damage);
      }
    }
  }

  private createRemoteHero(p: CoopPlayerState) {
    const rig = buildHeroModel(p.classId, this.shadowTex);
    rig.root.position.set(p.x, 0, p.z);
    rig.root.rotation.y = p.yaw;

    const ringColor = parseInt((p.colorHex || '#47e89b').replace('#', ''), 16) || 0x47e89b;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.16, 28),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.06;
    rig.root.add(ring);

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 256;
    labelCanvas.height = 76;
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = new THREE.SpriteMaterial({
      map: labelTex,
      transparent: true,
      depthTest: false,
    });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.scale.set(3.2, 0.95, 1);
    labelSprite.position.set(0, 3.05, 0);
    rig.root.add(labelSprite);

    this.remoteGroup.add(rig.root);

    const actor: RemoteHeroActor = {
      id: p.id,
      name: p.name,
      classId: p.classId,
      colorHex: p.colorHex || '#47e89b',
      rig,
      ring,
      labelSprite,
      labelCanvas,
      labelTex,
      lastLabelKey: '',
      x: p.x,
      z: p.z,
      targetX: p.x,
      targetZ: p.z,
      yaw: p.yaw,
      targetYaw: p.yaw,
      hp: p.hp,
      maxHp: Math.max(1, p.maxHp),
      level: p.level,
      anim: p.anim,
      alive: p.alive,
      walkPhase: 0,
    };
    this.drawRemoteNameplate(actor);
    this.remoteHeroes.set(p.id, actor);

    if (p.classId === 'barbarian') {
      instantiateBarbarianHero()
        .then((anim) => {
          if (this.disposed || this.remoteHeroes.get(p.id) !== actor) {
            anim.dispose();
            return;
          }
          actor.rig.body.visible = false;
          actor.rig.root.add(anim.root);
          actor.glbAnimator = anim;
          anim.update(0.001);
        })
        .catch(() => {
          // Keep procedural fallback rig if remote GLB fails to load
        });
    }
  }

  private drawRemoteNameplate(actor: RemoteHeroActor) {
    const pct = Math.max(0, Math.min(1, actor.hp / Math.max(1, actor.maxHp)));
    const key = `${actor.name}|${actor.level}|${Math.round(pct * 100)}|${actor.classId}`;
    if (key === actor.lastLabelKey) return;
    actor.lastLabelKey = key;

    const ctx = actor.labelCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 76);

    ctx.fillStyle = 'rgba(10, 9, 14, 0.78)';
    ctx.strokeStyle = actor.colorHex;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(10, 8, 236, 60, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8f2e6';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const clsName = CLASSES[actor.classId]?.name ?? '勇者';
    ctx.fillText(`Lv.${actor.level} ${actor.name} · ${clsName}`.slice(0, 18), 128, 29);

    ctx.fillStyle = 'rgba(30, 20, 22, 0.92)';
    ctx.fillRect(24, 48, 208, 11);
    ctx.fillStyle = pct > 0.35 ? '#3be38e' : '#ef4444';
    ctx.fillRect(24, 48, Math.round(208 * pct), 11);

    actor.labelTex.needsUpdate = true;
  }

  private removeRemoteHero(id: string) {
    const actor = this.remoteHeroes.get(id);
    if (!actor) return;
    if (actor.glbAnimator) {
      actor.glbAnimator.dispose();
      actor.glbAnimator = undefined;
    }
    this.remoteGroup.remove(actor.rig.root);
    actor.labelTex.dispose();
    (actor.labelSprite.material as THREE.SpriteMaterial).dispose();
    actor.ring.geometry.dispose();
    (actor.ring.material as THREE.MeshBasicMaterial).dispose();
    this.remoteHeroes.delete(id);
  }

  private updateRemoteHeroes(dt: number) {
    const lerpFactor = Math.min(1, dt * 11);
    for (const actor of this.remoteHeroes.values()) {
      const dx = actor.targetX - actor.x;
      const dz = actor.targetZ - actor.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 18) {
        actor.x = actor.targetX;
        actor.z = actor.targetZ;
      } else {
        actor.x += dx * lerpFactor;
        actor.z += dz * lerpFactor;
      }

      let dyaw = actor.targetYaw - actor.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      actor.yaw += dyaw * Math.min(1, dt * 12);

      actor.rig.root.position.set(actor.x, 0, actor.z);
      actor.rig.root.rotation.y = actor.yaw;

      const isMoving = dist > 0.08 || actor.anim === 'run' || actor.anim === 'dodge';
      if (actor.glbAnimator) {
        if (actor.anim === 'dodge' && actor.lastGlbAnim !== 'dodge') {
          const rollDur = actor.glbAnimator.getClipDuration('roll');
          actor.glbAnimator.triggerAction('roll', {
            timeScale: rollDur / DODGE_DURATION,
            fadeIn: 0.05,
            forceRestart: true,
          });
        } else if (actor.anim === 'attack' && actor.lastGlbAnim !== 'attack') {
          actor.glbAnimator.triggerAction('slash', {
            timeScale: 1.7,
            fadeIn: 0.06,
            forceRestart: true,
          });
        }
        actor.lastGlbAnim = actor.anim;
        actor.glbAnimator.setLocomotion(isMoving && actor.anim !== 'dodge', 1.05);
        actor.glbAnimator.update(dt);
      } else {
        if (isMoving) {
          actor.walkPhase += dt * (actor.anim === 'dodge' ? 16 : 10);
        }
        const swing = isMoving ? Math.sin(actor.walkPhase) * 0.52 : 0;
        actor.rig.leftLeg.rotation.x = swing;
        actor.rig.rightLeg.rotation.x = -swing;
        actor.rig.leftArm.rotation.x = -swing * 0.7;
        actor.rig.rightArm.rotation.x =
          actor.anim === 'attack' ? -1.15 + Math.sin(this.runTimeSec * 22) * 0.45 : swing * 0.7;
        actor.rig.body.position.y = Math.abs(Math.sin(actor.walkPhase)) * (isMoving ? 0.09 : 0.015);
      }
      actor.ring.rotation.z = this.runTimeSec * 1.1;
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    if (this.heroGlbAnimator) {
      this.heroGlbAnimator.dispose();
      this.heroGlbAnimator = null;
    }
    for (const id of Array.from(this.remoteHeroes.keys())) {
      this.removeRemoteHero(id);
    }
    if (this.abyssWorldHandle) {
      this.abyssWorldHandle.dispose();
      this.abyssWorldHandle = null;
    }
    this.vfx?.clearAll();
    this.composer?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
