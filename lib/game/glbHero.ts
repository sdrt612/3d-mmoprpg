import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const BARBARIAN_HERO_MODEL_URL = '/models/barbarian_hero.glb';
export const BARBARIAN_HERO_TARGET_HEIGHT = 2.28;

export type HeroGlbAction =
  | 'idle'
  | 'run'
  | 'slash'
  | 'heavy_attack'
  | 'jump'
  | 'roll'
  | 'hit'
  | 'charge';

export type HeroOneShotAction = Exclude<HeroGlbAction, 'idle' | 'run'>;

interface CachedHeroGltf {
  scene: THREE.Group;
  clips: Map<HeroGlbAction, THREE.AnimationClip>;
  height: number;
  minY: number;
  rootRestX: number;
  rootRestY: number;
  rootRestZ: number;
}

const gltfLoader = new GLTFLoader();
let cachedHeroPromise: Promise<CachedHeroGltf> | null = null;

/**
 * Strips horizontal (X/Z) root-motion displacement from embedded clips like `roll` and `hit`
 * while preserving vertical (Y) crouch/hop motion so the engine owns world locomotion cleanly
 * and the hero stays locked over their contact shadow and gameplay hitbox.
 */
function sanitizeRootMotion(
  clip: THREE.AnimationClip,
  restX: number,
  restZ: number
): THREE.AnimationClip {
  const cloned = clip.clone();
  for (const track of cloned.tracks) {
    if (track.name === 'root.position' || track.name.endsWith('.root.position')) {
      const vals = track.values;
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = restX;
        vals[i + 2] = restZ;
      }
    }
  }
  return cloned;
}

/**
 * Synthesizes a smooth 0.64s looping barbarian combat-sprint AnimationClip directly targeting
 * the 21-bone humanoid rig (identity rest rotations, +Y up, +Z forward, +X character left).
 * Using a genuine AnimationClip lets THREE.AnimationMixer crossfade seamlessly between
 * `idle`, `run`, and all 7 embedded combat/roll/jump clips with zero bone-fighting.
 */
function buildBarbarianRunClip(
  restX: number,
  restY: number,
  restZ: number
): THREE.AnimationClip {
  const duration = 0.64;
  const steps = 16;
  const times: number[] = [];
  for (let i = 0; i <= steps; i++) {
    times.push((i / steps) * duration);
  }

  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const quat = new THREE.Quaternion();

  const makeQuatTrack = (
    boneName: string,
    fn: (phase: number) => [number, number, number]
  ) => {
    const values: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const phase = (i / steps) * Math.PI * 2;
      const [rx, ry, rz] = fn(phase);
      euler.set(rx, ry, rz, 'XYZ');
      quat.setFromEuler(euler);
      values.push(quat.x, quat.y, quat.z, quat.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
  };

  // Subtle vertical stride bounce on root while locking X/Z at rest center
  const rootPosVals: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const phase = (i / steps) * Math.PI * 2;
    const bob = Math.abs(Math.sin(phase)) * 0.032 - 0.012;
    rootPosVals.push(restX, restY + bob, restZ);
  }

  const tracks: THREE.KeyframeTrack[] = [
    new THREE.VectorKeyframeTrack('root.position', times, rootPosVals),
    makeQuatTrack('hips', (p) => [0.06, Math.sin(p) * 0.11, Math.cos(p) * 0.035]),
    makeQuatTrack('spine_01', (p) => [0.11, -Math.sin(p) * 0.08, 0]),
    makeQuatTrack('spine_02', (p) => [0.07, -Math.sin(p) * 0.09, 0]),
    makeQuatTrack('neck', () => [-0.1, 0, 0]),
    makeQuatTrack('head', (p) => [-0.07, Math.sin(p) * 0.05, 0]),

    // Left leg: negative rx swings thigh forward (+Z), positive rx bends shin backward (-Z)
    makeQuatTrack('thigh_l', (p) => [-Math.sin(p) * 0.56 - 0.05, 0, 0]),
    makeQuatTrack('shin_l', (p) => [Math.max(0.08, Math.cos(p) * 0.72 + 0.24), 0, 0]),
    makeQuatTrack('foot_l', (p) => [-Math.max(0, Math.cos(p)) * 0.28, 0, 0]),

    // Right leg (180° out of phase)
    makeQuatTrack('thigh_r', (p) => [-Math.sin(p + Math.PI) * 0.56 - 0.05, 0, 0]),
    makeQuatTrack('shin_r', (p) => [Math.max(0.08, Math.cos(p + Math.PI) * 0.72 + 0.24), 0, 0]),
    makeQuatTrack('foot_r', (p) => [-Math.max(0, Math.cos(p + Math.PI)) * 0.28, 0, 0]),

    // Left free arm pumps athletically counter to left leg
    makeQuatTrack('shoulder_l', (p) => [Math.sin(p) * 0.07, 0, 0]),
    makeQuatTrack('upperarm_l', (p) => [Math.sin(p) * 0.52 - 0.14, 0, 0.12]),
    makeQuatTrack('forearm_l', (p) => [-0.55 - Math.max(0, -Math.sin(p)) * 0.28, 0, 0]),

    // Right axe-bearing arm carries the heavy double-bladed war axe low & poised
    makeQuatTrack('shoulder_r', (p) => [-Math.sin(p) * 0.06, 0, 0]),
    makeQuatTrack('upperarm_r', (p) => [-Math.sin(p) * 0.28 - 0.18, 0, -0.14]),
    makeQuatTrack('forearm_r', (p) => [-0.46 - Math.max(0, Math.sin(p)) * 0.18, 0, 0]),
    makeQuatTrack('weapon_r', (p) => [-0.14 + Math.sin(p) * 0.08, 0, 0.06]),
  ];

  return new THREE.AnimationClip('run', duration, tracks);
}

function loadCachedBarbarianGltf(): Promise<CachedHeroGltf> {
  if (cachedHeroPromise) return cachedHeroPromise;

  cachedHeroPromise = new Promise<CachedHeroGltf>((resolve, reject) => {
    gltfLoader.load(
      BARBARIAN_HERO_MODEL_URL,
      (gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);

        // Anchor horizontally on the skeleton's `root` bone rather than the geometric bbox center
        // so the protruding right-hand double-bladed greataxe never pulls the hero off-center.
        const rootBone = root.getObjectByName('root');
        const rootRestX = rootBone ? rootBone.position.x : 0.027;
        const rootRestY = rootBone ? rootBone.position.y : 0;
        const rootRestZ = rootBone ? rootBone.position.z : 0;

        const clips = new Map<HeroGlbAction, THREE.AnimationClip>();
        const knownNames: HeroGlbAction[] = [
          'idle',
          'slash',
          'jump',
          'roll',
          'hit',
          'charge',
          'heavy_attack',
        ];
        for (const clip of gltf.animations) {
          const name = clip.name as HeroGlbAction;
          if (knownNames.includes(name)) {
            clips.set(name, sanitizeRootMotion(clip, rootRestX, rootRestZ));
          }
        }
        clips.set('run', buildBarbarianRunClip(rootRestX, rootRestY, rootRestZ));

        resolve({
          scene: root,
          clips,
          height: Math.max(0.1, size.y),
          minY: box.min.y,
          rootRestX,
          rootRestY,
          rootRestZ,
        });
      },
      undefined,
      (err) => {
        cachedHeroPromise = null;
        reject(err);
      }
    );
  });

  return cachedHeroPromise;
}

const _baseEmissive = new THREE.Color(0x160f0b);
const _hitEmissive = new THREE.Color(0xcc2222);
const _furyEmissive = new THREE.Color(0x5c2e06);

/**
 * Independent skeletal animation controller for each playable or remote Barbarian hero instance.
 * Drives all 7 embedded GLB animations (`idle`, `slash`, `jump`, `roll`, `hit`, `charge`,
 * `heavy_attack`) plus the synthesized skeletal `run` stride via THREE.AnimationMixer.
 */
export class GlbHeroAnimator {
  public readonly root: THREE.Group;
  public readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<HeroGlbAction, THREE.AnimationAction>();
  private readonly materials: THREE.MeshStandardMaterial[] = [];

  private currentAction: HeroGlbAction = 'idle';
  private oneShotAction: HeroOneShotAction | null = null;
  private oneShotRemaining = 0;
  private moving = false;
  private speedRatio = 1;
  private disposed = false;

  constructor(
    clonedScene: THREE.Object3D,
    meta: CachedHeroGltf,
    targetHeight: number
  ) {
    this.root = new THREE.Group();
    this.model = clonedScene;

    const scale = targetHeight / meta.height;
    clonedScene.scale.setScalar(scale);
    clonedScene.position.set(
      -meta.rootRestX * scale,
      -meta.minY * scale,
      -meta.rootRestZ * scale
    );
    this.root.add(clonedScene);

    clonedScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Bind-pose bounds can clip during 360° roll or leap; keep skinned hero always visible
        mesh.frustumCulled = false;

        const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMats = origMats.map((m) => {
          const cm = m.clone();
          if (cm instanceof THREE.MeshStandardMaterial) {
            cm.envMapIntensity = 1.15;
            cm.metalness = Math.min(cm.metalness ?? 0.5, 0.72);
            cm.roughness = Math.max(cm.roughness ?? 0.48, 0.32);
            cm.emissive.copy(_baseEmissive);
            cm.emissiveIntensity = 0.18;
            this.materials.push(cm);
          }
          return cm;
        });
        mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
      }
    });

    this.mixer = new THREE.AnimationMixer(clonedScene);
    for (const [name, clip] of meta.clips.entries()) {
      const action = this.mixer.clipAction(clip);
      if (name === 'idle' || name === 'run') {
        action.setLoop(THREE.LoopRepeat, Infinity);
      } else {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }

    const idleAct = this.actions.get('idle');
    if (idleAct) {
      idleAct.reset().play();
      this.currentAction = 'idle';
    }
  }

  public getClipDuration(name: HeroGlbAction): number {
    return this.actions.get(name)?.getClip().duration ?? 1.0;
  }

  public isPlayingOneShot(name?: HeroOneShotAction): boolean {
    if (!this.oneShotAction || this.oneShotRemaining <= 0) return false;
    return name ? this.oneShotAction === name : true;
  }

  public setLocomotion(moving: boolean, speedRatio = 1) {
    this.moving = moving;
    this.speedRatio = Math.max(0.65, Math.min(1.6, speedRatio));

    if (this.oneShotAction && this.oneShotRemaining > 0) return;
    const desired: HeroGlbAction = moving ? 'run' : 'idle';
    if (desired !== this.currentAction) {
      this.crossFadeTo(desired, 0.14);
    }
    if (desired === 'run') {
      const runAct = this.actions.get('run');
      if (runAct) runAct.timeScale = this.speedRatio;
    }
  }

  public triggerAction(
    name: HeroOneShotAction,
    options?: { timeScale?: number; fadeIn?: number; forceRestart?: boolean }
  ) {
    const next = this.actions.get(name);
    if (!next) return;

    // Don't interrupt an active dodge roll or heavy slam with a light hit flinch
    if (
      name === 'hit' &&
      this.oneShotAction &&
      this.oneShotAction !== 'hit' &&
      this.oneShotRemaining > 0.08
    ) {
      return;
    }

    const timeScale = options?.timeScale ?? 1.35;
    const fadeIn = options?.fadeIn ?? 0.08;
    const forceRestart = options?.forceRestart ?? true;

    if (!forceRestart && this.currentAction === name && this.oneShotRemaining > 0.08) {
      return;
    }

    const prev = this.actions.get(this.currentAction);
    next.enabled = true;
    next.reset();
    next.setEffectiveWeight(1);
    next.timeScale = timeScale;
    next.play();

    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeIn, false);
    } else {
      next.fadeIn(fadeIn);
    }

    this.currentAction = name;
    this.oneShotAction = name;
    this.oneShotRemaining = Math.max(0.18, next.getClip().duration / Math.max(0.25, timeScale));
  }

  private crossFadeTo(target: HeroGlbAction, fadeDuration: number) {
    const next = this.actions.get(target);
    if (!next) return;
    const prev = this.actions.get(this.currentAction);
    next.enabled = true;
    next.reset();
    next.setEffectiveWeight(1);
    if (target === 'run') {
      next.timeScale = this.speedRatio;
    } else if (target === 'idle') {
      next.timeScale = 1.0;
    }
    next.play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeDuration, false);
    }
    this.currentAction = target;
  }

  public setStatusGlow(hitFlash: number, furyActive: boolean) {
    for (let i = 0; i < this.materials.length; i++) {
      const m = this.materials[i];
      if (hitFlash > 0.01) {
        m.emissive.copy(_hitEmissive);
        m.emissiveIntensity = 0.95;
      } else if (furyActive) {
        m.emissive.copy(_furyEmissive);
        m.emissiveIntensity = 0.52;
      } else {
        m.emissive.copy(_baseEmissive);
        m.emissiveIntensity = 0.18;
      }
    }
  }

  public update(dt: number) {
    if (this.disposed) return;

    if (this.oneShotAction) {
      this.oneShotRemaining -= dt;
      if (this.oneShotRemaining <= 0) {
        this.oneShotAction = null;
        this.oneShotRemaining = 0;
        const resume: HeroGlbAction = this.moving ? 'run' : 'idle';
        this.crossFadeTo(resume, 0.14);
      }
    }

    this.mixer.update(dt);
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    for (const m of this.materials) {
      m.dispose();
    }
    this.materials.length = 0;
  }
}

export async function instantiateBarbarianHero(
  targetHeight = BARBARIAN_HERO_TARGET_HEIGHT
): Promise<GlbHeroAnimator> {
  const cached = await loadCachedBarbarianGltf();
  const cloned = SkeletonUtils.clone(cached.scene);
  return new GlbHeroAnimator(cloned, cached, targetHeight);
}

export function preloadBarbarianHero() {
  loadCachedBarbarianGltf().catch(() => {
    // Non-fatal: procedural fallback rig stays visible until or unless GLB loads
  });
}
