import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export type BossModelType =
  | 'demonfire'
  | 'crab'
  | 'chaos_dragon'
  | 'abyss_mother'
  | 'crypt_king'
  | 'fallen_lord';

export type BossAnimState =
  | 'idle'
  | 'walk'
  | 'windup_breath'
  | 'cast_breath'
  | 'windup_slam'
  | 'cast_slam'
  | 'windup_charge'
  | 'cast_charge'
  | 'windup_tail'
  | 'cast_tail'
  | 'windup_leap'
  | 'cast_leap'
  | 'windup_barrage'
  | 'cast_barrage'
  | 'stunned';

interface CachedGltfEntry {
  scene: THREE.Group;
  height: number;
  minY: number;
  centerX: number;
  centerZ: number;
}

const gltfLoader = new GLTFLoader();
const modelCache = new Map<string, Promise<CachedGltfEntry>>();

function loadCachedGltf(url: string): Promise<CachedGltfEntry> {
  const existing = modelCache.get(url);
  if (existing) return existing;

  const promise = new Promise<CachedGltfEntry>((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        resolve({
          scene: root,
          height: Math.max(0.1, size.y),
          minY: box.min.y,
          centerX: center.x,
          centerZ: center.z,
        });
      },
      undefined,
      (err) => {
        modelCache.delete(url);
        reject(err);
      }
    );
  });

  modelCache.set(url, promise);
  return promise;
}

// Reusable scratch objects to keep render loop allocation-free
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _targetQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _flashColor = new THREE.Color();

/**
 * Procedural multi-topology skeletal animation controller for all 6 rigged GLB bosses:
 * - Quadruped / Behemoth (22 bones): `hell_demon_rigged.glb`, `crab_rigged.glb`
 * - Winged Chaos Dragon (26 bones): `chaos_dragon_rigged.glb`
 * - Eldritch 7-Tentacle Horror (26 bones): `abyss_mother_rigged.glb`
 * - Crowned Skeletal Greatsword King (24 bones): `crypt_king_rigged.glb`
 * - Winged Demon Sovereign (26 bones): `fallen_lord_rigged.glb`
 */
export class QuadrupedBossAnimator {
  public readonly root: THREE.Group;
  public readonly boneCount: number;
  public readonly modelType: BossModelType;
  private bones = new Map<string, THREE.Bone>();
  private restQuats = new Map<string, THREE.Quaternion>();
  private restPositions = new Map<string, THREE.Vector3>();
  private materials: THREE.MeshStandardMaterial[] = [];
  private baseEmissives: THREE.Color[] = [];
  private baseEmissiveIntensities: number[] = [];

  private time = 0;
  private gaitPhase = 0;
  private state: BossAnimState = 'idle';
  private stateTime = 0;

  constructor(
    clonedScene: THREE.Object3D,
    modelType: BossModelType,
    targetHeight: number,
    meta: CachedGltfEntry
  ) {
    this.root = new THREE.Group();
    this.modelType = modelType;

    const scale = targetHeight / meta.height;
    clonedScene.scale.setScalar(scale);
    // Ground feet/base cleanly at Y = 0 and center horizontally on X/Z
    clonedScene.position.set(
      -meta.centerX * scale,
      -meta.minY * scale,
      -meta.centerZ * scale
    );
    this.root.add(clonedScene);

    // Traverse meshes & bones: capture all skeletal joints and clone PBR materials for hit-flash & telegraphs
    clonedScene.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const bone = obj as THREE.Bone;
        if (bone.name) {
          this.bones.set(bone.name, bone);
          this.restQuats.set(bone.name, bone.quaternion.clone());
          this.restPositions.set(bone.name, bone.position.clone());
        }
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // SkinnedMesh bind-pose bounding boxes can clip during leaps, wing sweeps, or tentacle strikes
        mesh.frustumCulled = false;

        const origMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMats = origMats.map((m) => {
          const cm = m.clone();
          if (cm instanceof THREE.MeshStandardMaterial) {
            cm.envMapIntensity = 0.95;
            if (modelType === 'demonfire') {
              cm.emissive = new THREE.Color(0x3a0f04);
              cm.emissiveIntensity = 0.35;
            } else if (modelType === 'crab') {
              cm.emissive = new THREE.Color(0x06202e);
              cm.emissiveIntensity = 0.32;
            } else if (modelType === 'chaos_dragon') {
              cm.emissive = new THREE.Color(0x3b1206);
              cm.emissiveIntensity = 0.32;
            } else if (modelType === 'abyss_mother') {
              cm.emissive = new THREE.Color(0x280938);
              cm.emissiveIntensity = 0.36;
            } else if (modelType === 'crypt_king') {
              cm.emissive = new THREE.Color(0x0d2236);
              cm.emissiveIntensity = 0.32;
            } else {
              // fallen_lord
              cm.emissive = new THREE.Color(0x340a14);
              cm.emissiveIntensity = 0.32;
            }
            this.materials.push(cm);
            this.baseEmissives.push(cm.emissive.clone());
            this.baseEmissiveIntensities.push(cm.emissiveIntensity);
          }
          return cm;
        });
        mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
      }
    });

    this.boneCount = this.bones.size;
  }

  public setState(next: BossAnimState) {
    if (this.state !== next) {
      this.state = next;
      this.stateTime = 0;
    }
  }

  public setFlashAndGlow(hitFlash: number, telegraphHex: number | null, telegraphStrength = 0) {
    for (let i = 0; i < this.materials.length; i++) {
      const m = this.materials[i];
      if (hitFlash > 0.01) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.4 + hitFlash * 1.4;
      } else if (telegraphHex !== null && telegraphStrength > 0.01) {
        _flashColor.setHex(telegraphHex);
        m.emissive.copy(this.baseEmissives[i]).lerp(_flashColor, Math.min(1, telegraphStrength));
        m.emissiveIntensity = this.baseEmissiveIntensities[i] + telegraphStrength * 1.15;
      } else {
        m.emissive.copy(this.baseEmissives[i]);
        m.emissiveIntensity = this.baseEmissiveIntensities[i];
      }
    }
  }

  private dampBoneEuler(name: string, rx: number, ry: number, rz: number, dt: number, speed = 10) {
    const bone = this.bones.get(name);
    const rest = this.restQuats.get(name);
    if (!bone || !rest) return;
    _euler.set(rx, ry, rz, 'XYZ');
    _deltaQuat.setFromEuler(_euler);
    _targetQuat.copy(rest).multiply(_deltaQuat);
    const alpha = 1 - Math.exp(-speed * dt);
    bone.quaternion.slerp(_targetQuat, alpha);
  }

  private dampBoneOffset(name: string, dx: number, dy: number, dz: number, dt: number, speed = 10) {
    const bone = this.bones.get(name);
    const rest = this.restPositions.get(name);
    if (!bone || !rest) return;
    const alpha = 1 - Math.exp(-speed * dt);
    bone.position.x = THREE.MathUtils.lerp(bone.position.x, rest.x + dx, alpha);
    bone.position.y = THREE.MathUtils.lerp(bone.position.y, rest.y + dy, alpha);
    bone.position.z = THREE.MathUtils.lerp(bone.position.z, rest.z + dz, alpha);
  }

  public update(dt: number, moveSpeedRatio: number) {
    this.time += dt;
    this.stateTime += dt;

    if (this.modelType === 'chaos_dragon') {
      this.updateChaosDragon(dt, moveSpeedRatio);
    } else if (this.modelType === 'abyss_mother') {
      this.updateAbyssMother(dt, moveSpeedRatio);
    } else if (this.modelType === 'crypt_king') {
      this.updateCryptKing(dt, moveSpeedRatio);
    } else if (this.modelType === 'fallen_lord') {
      this.updateFallenLord(dt, moveSpeedRatio);
    } else {
      this.updateQuadruped(dt, moveSpeedRatio);
    }
  }

  // ============================================================================
  // TOPOLOGY 1: QUADRUPED / BEHEMOTH (22 BONES — Demonfire & Abyssal Crab)
  // ============================================================================
  private updateQuadruped(dt: number, moveSpeedRatio: number) {
    const t = this.time;
    const st = this.stateTime;

    if (this.state === 'walk' || this.state === 'cast_charge') {
      const rate = this.state === 'cast_charge' ? 14.5 : 7.5 + moveSpeedRatio * 3.5;
      this.gaitPhase += dt * rate;
    }

    let hipDy = Math.sin(t * 2.4) * 0.015;
    let hipRx = 0;
    let hipRy = 0;
    let spine1Rx = Math.sin(t * 2.4) * 0.04;
    let spine1Ry = 0;
    let spine2Rx = Math.sin(t * 2.4 + 0.4) * 0.045;
    let spine2Ry = 0;
    let neckRx = Math.sin(t * 2.0) * 0.04;
    let neckRy = Math.sin(t * 1.1) * 0.08;
    let headRx = Math.sin(t * 2.4) * 0.04;
    let headRy = Math.sin(t * 1.1 + 0.4) * 0.1;
    let jawRx = 0.08 + Math.max(0, Math.sin(t * 2.8)) * 0.12;

    let tail1Rx = Math.sin(t * 2.6) * 0.08;
    let tail1Ry = Math.sin(t * 2.2) * 0.22;
    let tail2Rx = Math.sin(t * 2.6 - 0.7) * 0.12;
    let tail2Ry = Math.sin(t * 2.2 - 0.7) * 0.3;
    let tail3Rx = Math.sin(t * 2.6 - 1.4) * 0.15;
    let tail3Ry = Math.sin(t * 2.2 - 1.4) * 0.36;

    let uFL = 0, lFL = 0, pFL = 0;
    let uFR = 0, lFR = 0, pFR = 0;
    let tBL = 0, sBL = 0, pBL = 0;
    let tBR = 0, sBR = 0, pBR = 0;
    let dampSpeed = 10;

    if (this.state === 'walk') {
      const g = this.gaitPhase;
      const amp = Math.min(1, Math.max(0.35, moveSpeedRatio));
      const sA = Math.sin(g);
      const cA = Math.cos(g);
      const sB = Math.sin(g + Math.PI);
      const cB = Math.cos(g + Math.PI);

      hipDy = Math.abs(sA) * 0.032 * amp - 0.015;
      hipRx = 0.04 * amp;
      hipRy = sA * 0.07 * amp;
      spine1Ry = -sA * 0.09 * amp;
      spine2Ry = sA * 0.07 * amp;
      headRx = -0.05 * amp + Math.abs(sA) * 0.05;

      uFL = sA * 0.46 * amp;
      lFL = Math.max(0, -cA) * 0.52 * amp;
      pFL = -lFL * 0.4;

      uFR = sB * 0.46 * amp;
      lFR = Math.max(0, -cB) * 0.52 * amp;
      pFR = -lFR * 0.4;

      tBR = sA * 0.42 * amp;
      sBR = Math.max(0, cA) * 0.48 * amp;
      pBR = -sBR * 0.35;

      tBL = sB * 0.42 * amp;
      sBL = Math.max(0, cB) * 0.48 * amp;
      pBL = -sBL * 0.35;

      tail1Ry = Math.sin(g) * 0.32;
      tail2Ry = Math.sin(g - 0.8) * 0.42;
      tail3Ry = Math.sin(g - 1.5) * 0.48;
      dampSpeed = 14;
    } else if (this.state === 'windup_breath') {
      hipDy = 0.05;
      hipRx = -0.22;
      spine1Rx = -0.25;
      spine2Rx = -0.22;
      neckRx = -0.24;
      headRx = -0.18;
      jawRx = 0.55;
      uFL = -0.58; lFL = 0.65;
      uFR = -0.58; lFR = 0.65;
      tail1Rx = 0.25;
      dampSpeed = 9;
    } else if (this.state === 'cast_breath') {
      const sweep = Math.sin(st * 8.5) * 0.42;
      hipDy = -0.02;
      spine1Rx = 0.12;
      spine2Rx = 0.14;
      spine2Ry = sweep * 0.45;
      neckRy = sweep * 0.65;
      headRx = 0.08 + Math.sin(st * 24) * 0.04;
      headRy = sweep * 0.45;
      jawRx = 0.62 + Math.sin(st * 28) * 0.08;
      uFL = 0.2; uFR = 0.2;
      dampSpeed = 16;
    } else if (this.state === 'windup_slam') {
      hipDy = 0.08;
      hipRx = -0.28;
      spine1Rx = -0.32;
      spine2Rx = -0.24;
      neckRx = -0.15;
      jawRx = 0.48;
      uFL = -1.15; lFL = 0.72;
      uFR = -1.15; lFR = 0.72;
      tBL = 0.25; sBL = -0.25;
      tBR = 0.25; sBR = -0.25;
      dampSpeed = 10;
    } else if (this.state === 'cast_slam') {
      hipDy = -0.1;
      hipRx = 0.22;
      spine1Rx = 0.28;
      spine2Rx = 0.26;
      headRx = 0.24;
      jawRx = 0.58;
      uFL = 0.55; lFL = -0.2;
      uFR = 0.55; lFR = -0.2;
      dampSpeed = 20;
    } else if (this.state === 'windup_charge') {
      hipDy = -0.07;
      hipRx = 0.16;
      spine1Rx = 0.18;
      spine2Rx = 0.22;
      neckRx = 0.34;
      headRx = 0.38;
      jawRx = 0.35;
      uFL = Math.sin(st * 12) * 0.55 - 0.25;
      lFL = 0.45;
      tail1Rx = -0.32;
      dampSpeed = 12;
    } else if (this.state === 'cast_charge') {
      const g = this.gaitPhase;
      hipDy = Math.sin(g) * 0.045 - 0.04;
      hipRx = 0.14;
      spine1Rx = 0.16;
      spine2Rx = 0.18;
      neckRx = 0.32;
      headRx = 0.36;
      uFL = Math.sin(g) * 0.72;
      uFR = Math.sin(g + 0.5) * 0.72;
      tBL = Math.sin(g + Math.PI) * 0.68;
      tBR = Math.sin(g + Math.PI + 0.5) * 0.68;
      tail1Rx = -0.25;
      tail2Ry = Math.sin(g) * 0.35;
      dampSpeed = 18;
    } else if (this.state === 'windup_tail') {
      hipRy = -0.45;
      spine1Ry = 0.25;
      tail1Rx = -0.48; tail1Ry = -0.55;
      tail2Rx = -0.42; tail2Ry = -0.6;
      tail3Rx = -0.35; tail3Ry = -0.5;
      jawRx = 0.38;
      dampSpeed = 11;
    } else if (this.state === 'cast_tail') {
      const whip = Math.sin(Math.min(1, st * 4.5) * Math.PI);
      hipRy = 0.55 * whip;
      spine1Ry = -0.32 * whip;
      tail1Rx = 0.45 * whip; tail1Ry = 0.95 * whip;
      tail2Rx = 0.52 * whip; tail2Ry = 1.05 * whip;
      tail3Rx = 0.48 * whip; tail3Ry = 0.95 * whip;
      dampSpeed = 22;
    } else if (this.state === 'windup_leap') {
      hipDy = -0.14;
      hipRx = 0.22;
      spine1Rx = -0.16;
      neckRx = -0.28;
      headRx = -0.22;
      jawRx = 0.5;
      uFL = 0.45; lFL = -0.65;
      uFR = 0.45; lFR = -0.65;
      tBL = -0.58; sBL = 0.78;
      tBR = -0.58; sBR = 0.78;
      dampSpeed = 12;
    } else if (this.state === 'cast_leap') {
      hipDy = 0.06;
      hipRx = -0.18;
      spine1Rx = 0.15;
      spine2Rx = 0.18;
      jawRx = 0.62;
      uFL = -0.95; lFL = 0.25;
      uFR = -0.95; lFR = 0.25;
      tBL = 0.68; sBL = -0.3;
      tBR = 0.68; sBR = -0.3;
      tail1Rx = 0.35;
      dampSpeed = 16;
    } else if (this.state === 'windup_barrage' || this.state === 'cast_barrage') {
      const pulse = this.state === 'cast_barrage' ? Math.sin(st * 22) * 0.08 : 0;
      hipDy = -0.05;
      spine1Rx = -0.28 + pulse;
      spine2Rx = -0.22 + pulse;
      neckRx = -0.35;
      headRx = -0.28;
      jawRx = 0.58;
      uFL = -0.25; uFR = -0.25;
      tail1Rx = -0.45; tail2Rx = -0.38;
      dampSpeed = 14;
    } else if (this.state === 'stunned') {
      const sway = Math.sin(t * 7.5) * 0.09;
      hipDy = -0.15;
      hipRx = 0.24;
      spine1Rx = 0.26;
      spine2Rx = 0.24;
      neckRx = 0.35;
      headRx = 0.38;
      headRy = sway * 1.8;
      jawRx = 0.42;
      uFL = 0.45; lFL = -0.5;
      uFR = 0.45; lFR = -0.5;
      tBL = -0.35; sBL = 0.5;
      tBR = -0.35; sBR = 0.5;
      tail1Rx = 0.35; tail2Rx = 0.28;
      dampSpeed = 8;
    }

    this.dampBoneOffset('hip', 0, hipDy, 0, dt, dampSpeed);
    this.dampBoneEuler('hip', hipRx, hipRy, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_01', spine1Rx, spine1Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_02', spine2Rx, spine2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('neck', neckRx, neckRy, 0, dt, dampSpeed);
    this.dampBoneEuler('head', headRx, headRy, 0, dt, dampSpeed);
    this.dampBoneEuler('jaw', jawRx, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('tail_01', tail1Rx, tail1Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('tail_02', tail2Rx, tail2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('tail_03', tail3Rx, tail3Ry, 0, dt, dampSpeed);

    this.dampBoneEuler('upper_fl', uFL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('lower_fl', lFL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('paw_fl', pFL, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('upper_fr', uFR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('lower_fr', lFR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('paw_fr', pFR, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('thigh_bl', tBL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('shin_bl', sBL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('paw_bl', pBL, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('thigh_br', tBR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('shin_br', sBR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('paw_br', pBR, 0, 0, dt, dampSpeed);
  }

  // ============================================================================
  // TOPOLOGY 2: WINGED CHAOS DRAGON (26 BONES — Boss I `44.glb`)
  // ============================================================================
  private updateChaosDragon(dt: number, moveSpeedRatio: number) {
    const t = this.time;
    const st = this.stateTime;
    if (this.state === 'walk' || this.state === 'cast_charge') {
      this.gaitPhase += dt * (this.state === 'cast_charge' ? 11.5 : 6.2 + moveSpeedRatio * 3.0);
    }

    let hipDy = Math.sin(t * 2.1) * 0.02;
    let hipRx = 0, hipRy = 0;
    let spine1Rx = Math.sin(t * 2.1) * 0.045;
    let spine2Rx = Math.sin(t * 2.1 + 0.35) * 0.05;
    let spine2Ry = 0;
    let neckRx = Math.sin(t * 1.9) * 0.05;
    let neckRy = Math.sin(t * 1.0) * 0.08;
    let headRx = Math.sin(t * 2.1) * 0.04;
    let headRy = Math.sin(t * 1.0 + 0.3) * 0.1;
    let jawRx = 0.06 + Math.max(0, Math.sin(t * 2.3)) * 0.14;

    // Majestic slow wing breathing in idle
    let wingBaseY = Math.sin(t * 1.8) * 0.14;
    let wingBaseZ = Math.sin(t * 1.8) * 0.12;
    let wingMidZ = Math.sin(t * 1.8 - 0.5) * 0.16;
    let wingTipZ = Math.sin(t * 1.8 - 1.0) * 0.18;

    let tail1Ry = Math.sin(t * 2.0) * 0.2;
    let tail2Ry = Math.sin(t * 2.0 - 0.7) * 0.28;
    let tail3Ry = Math.sin(t * 2.0 - 1.4) * 0.34;
    let tail1Rx = Math.sin(t * 2.2) * 0.06;

    let armL = Math.sin(t * 2.1) * 0.06, armL2 = 0;
    let armR = Math.sin(t * 2.1 + 0.5) * 0.06, armR2 = 0;
    let legL = 0, kneeL = 0, legR = 0, kneeR = 0;
    let dampSpeed = 10;

    if (this.state === 'walk') {
      const g = this.gaitPhase;
      const amp = Math.min(1, Math.max(0.4, moveSpeedRatio));
      hipDy = Math.abs(Math.sin(g)) * 0.03 * amp - 0.01;
      hipRy = Math.sin(g) * 0.07 * amp;
      spine2Ry = -Math.sin(g) * 0.08 * amp;
      legL = Math.sin(g) * 0.42 * amp;
      kneeL = Math.max(0, -Math.cos(g)) * 0.45 * amp;
      legR = Math.sin(g + Math.PI) * 0.42 * amp;
      kneeR = Math.max(0, -Math.cos(g + Math.PI)) * 0.45 * amp;
      wingBaseZ = Math.sin(g) * 0.24 * amp;
      wingMidZ = Math.sin(g - 0.6) * 0.28 * amp;
      tail1Ry = Math.sin(g) * 0.28;
      tail2Ry = Math.sin(g - 0.8) * 0.38;
      dampSpeed = 13;
    } else if (this.state === 'windup_breath' || this.state === 'windup_barrage') {
      // Spread colossal wings wide & rear dragon neck back!
      hipDy = 0.05;
      spine1Rx = -0.22;
      spine2Rx = -0.24;
      neckRx = -0.28;
      headRx = -0.2;
      jawRx = 0.56;
      wingBaseY = -0.45;
      wingBaseZ = -0.48;
      wingMidZ = -0.35;
      wingTipZ = -0.22;
      armL = -0.45; armR = -0.45;
      dampSpeed = 9;
    } else if (this.state === 'cast_breath' || this.state === 'cast_barrage') {
      const sweep = Math.sin(st * 7.5) * 0.44;
      const flap = Math.sin(st * 10.5) * 0.36;
      spine1Rx = 0.14;
      spine2Rx = 0.16;
      spine2Ry = sweep * 0.4;
      neckRy = sweep * 0.6;
      headRy = sweep * 0.45;
      jawRx = 0.65 + Math.sin(st * 24) * 0.08;
      wingBaseY = 0.25 + flap * 0.4;
      wingBaseZ = flap;
      wingMidZ = flap * 1.1;
      dampSpeed = 16;
    } else if (this.state === 'windup_slam' || this.state === 'windup_tail') {
      // Coil torso & raise wings + foreclaws high for flame slash / chaos burst
      hipRy = -0.35;
      spine1Rx = -0.24;
      spine2Ry = -0.32;
      wingBaseZ = -0.55;
      wingMidZ = -0.42;
      armL = -0.95; armL2 = 0.45;
      armR = -0.75; armR2 = 0.35;
      jawRx = 0.48;
      dampSpeed = 11;
    } else if (this.state === 'cast_slam' || this.state === 'cast_tail') {
      const smash = Math.sin(Math.min(1, st * 4.2) * Math.PI);
      hipRy = 0.42 * smash;
      spine1Rx = 0.26 * smash;
      spine2Ry = 0.48 * smash;
      wingBaseZ = 0.52 * smash;
      wingMidZ = 0.48 * smash;
      armL = 0.72 * smash;
      armR = 0.72 * smash;
      jawRx = 0.58;
      tail1Ry = 0.65 * smash;
      tail2Ry = 0.75 * smash;
      dampSpeed = 20;
    } else if (this.state === 'stunned') {
      hipDy = -0.14;
      spine1Rx = 0.26;
      neckRx = 0.32;
      headRy = Math.sin(t * 7.5) * 0.16;
      wingBaseZ = 0.42;
      wingMidZ = 0.35;
      jawRx = 0.38;
      dampSpeed = 8;
    }

    this.dampBoneOffset('hip', 0, hipDy, 0, dt, dampSpeed);
    this.dampBoneEuler('hip', hipRx, hipRy, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_01', spine1Rx, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_02', spine2Rx, spine2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('neck', neckRx, neckRy, 0, dt, dampSpeed);
    this.dampBoneEuler('head', headRx, headRy, 0, dt, dampSpeed);
    this.dampBoneEuler('jaw', jawRx, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('wing_l_01', 0, wingBaseY, wingBaseZ, dt, dampSpeed);
    this.dampBoneEuler('wing_l_02', 0, wingBaseY * 0.5, wingMidZ, dt, dampSpeed);
    this.dampBoneEuler('wing_l_03', 0, 0, wingTipZ, dt, dampSpeed);

    this.dampBoneEuler('wing_r_01', 0, -wingBaseY, -wingBaseZ, dt, dampSpeed);
    this.dampBoneEuler('wing_r_02', 0, -wingBaseY * 0.5, -wingMidZ, dt, dampSpeed);
    this.dampBoneEuler('wing_r_03', 0, 0, -wingTipZ, dt, dampSpeed);

    this.dampBoneEuler('arm_l_01', armL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_l_02', armL2, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_r_01', armR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_r_02', armR2, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('leg_l_01', legL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_l_02', kneeL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('foot_l', -kneeL * 0.35, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_r_01', legR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_r_02', kneeR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('foot_r', -kneeR * 0.35, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('tail_01', tail1Rx, tail1Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('tail_02', tail1Rx * 0.8, tail2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('tail_03', tail1Rx * 0.6, tail3Ry, 0, dt, dampSpeed);
  }

  // ============================================================================
  // TOPOLOGY 3: ELDRITCH 7-TENTACLE HORROR (26 BONES — Boss V `abyss_mother_rigged.glb`)
  // ============================================================================
  private updateAbyssMother(dt: number, moveSpeedRatio: number) {
    const t = this.time;
    const st = this.stateTime;
    const isWindup = this.state.startsWith('windup_');
    const isCast = this.state.startsWith('cast_');
    const isStunned = this.state === 'stunned';
    const isWalk = this.state === 'walk';

    const hoverY = isStunned
      ? -0.14
      : isWindup
        ? 0.08 + Math.sin(st * 12) * 0.02
        : Math.sin(t * 2.2) * 0.045;
    const coreRx = isStunned
      ? 0.28
      : isWindup
        ? -0.22
        : isCast
          ? 0.24
          : Math.sin(t * 1.9) * 0.06;
    const coreRz = Math.sin(t * 1.4) * 0.07;
    const headRy = isStunned ? Math.sin(t * 8) * 0.22 : Math.sin(t * 1.3) * 0.14;
    const dampSpeed = isCast ? 18 : isWindup ? 11 : 9;

    this.dampBoneOffset('hip', 0, hoverY, 0, dt, dampSpeed);
    this.dampBoneEuler('hip', coreRx * 0.5, 0, coreRz * 0.5, dt, dampSpeed);
    this.dampBoneEuler('spine_01', coreRx * 0.8, 0, coreRz * 0.8, dt, dampSpeed);
    this.dampBoneEuler('spine_02', coreRx, headRy * 0.4, -coreRz * 0.6, dt, dampSpeed);
    this.dampBoneEuler('head', coreRx * 0.6, headRy, 0, dt, dampSpeed);

    // Animate all 7 radial 3-segment eldritch tentacle chains independently!
    const waveFreq = isCast ? 9.5 : isWindup ? 6.5 : isWalk ? 4.8 + moveSpeedRatio * 2.0 : 2.6;
    const waveAmp = isStunned ? 0.08 : isCast ? 0.55 : isWindup ? 0.36 : isWalk ? 0.32 : 0.22;

    for (let i = 0; i < 7; i++) {
      const phase = i * 0.92;
      const wA = Math.sin(t * waveFreq + phase);
      const wB = Math.sin(t * waveFreq + phase - 0.85);
      const wC = Math.sin(t * waveFreq + phase - 1.65);

      const liftBias = isStunned
        ? 0.38
        : isWindup
          ? -0.52
          : isCast
            ? 0.46
            : 0;

      const sideSign = i < 3 ? -1 : i > 3 ? 1 : 0;
      this.dampBoneEuler(`tent_${i}_a`, liftBias + wA * waveAmp * 0.75, wA * waveAmp * 0.45, sideSign * wA * waveAmp * 0.55, dt, dampSpeed);
      this.dampBoneEuler(`tent_${i}_b`, liftBias * 0.6 + wB * waveAmp * 0.95, wB * waveAmp * 0.55, sideSign * wB * waveAmp * 0.75, dt, dampSpeed);
      this.dampBoneEuler(`tent_${i}_c`, wC * waveAmp * 1.15, wC * waveAmp * 0.65, sideSign * wC * waveAmp * 0.85, dt, dampSpeed);
    }
  }

  // ============================================================================
  // TOPOLOGY 4: CROWNED SKELETAL GREATSWORD KING (24 BONES — Boss VII `crypt_king_rigged.glb`)
  // ============================================================================
  private updateCryptKing(dt: number, moveSpeedRatio: number) {
    const t = this.time;
    const st = this.stateTime;
    if (this.state === 'walk' || this.state === 'cast_charge') {
      this.gaitPhase += dt * (5.8 + moveSpeedRatio * 3.0);
    }

    let hipDy = Math.sin(t * 2.0) * 0.015;
    let spine1Rx = Math.sin(t * 2.0) * 0.03;
    let spine2Ry = 0;
    let headRy = Math.sin(t * 1.1) * 0.1;
    let headRx = Math.sin(t * 2.0) * 0.03;

    // Cloak billows darkly in crypt draft
    let cloak1Rx = 0.08 + Math.sin(t * 2.5) * 0.09;
    let cloak2Rx = 0.1 + Math.sin(t * 2.5 - 0.7) * 0.14;

    // Right arm (-X free gauntlet) & Left arm (+X greatsword)
    let shR = 0, armR1 = Math.sin(t * 1.8) * 0.06, armR2 = 0.12;
    let shL = 0, armL1 = 0, handL = 0, swordMid = 0;
    let legR1 = 0, legR2 = 0, legL1 = 0, legL2 = 0;
    let dampSpeed = 10;

    if (this.state === 'walk') {
      const g = this.gaitPhase;
      const amp = Math.min(1, Math.max(0.4, moveSpeedRatio));
      hipDy = Math.abs(Math.sin(g)) * 0.025 * amp - 0.01;
      spine2Ry = Math.sin(g) * 0.09 * amp;
      legL1 = Math.sin(g) * 0.42 * amp;
      legL2 = Math.max(0, -Math.cos(g)) * 0.48 * amp;
      legR1 = Math.sin(g + Math.PI) * 0.42 * amp;
      legR2 = Math.max(0, -Math.cos(g + Math.PI)) * 0.48 * amp;
      armR1 = -Math.sin(g) * 0.35 * amp;
      armL1 = -0.18 + Math.sin(g) * 0.14 * amp;
      cloak1Rx = 0.24 + Math.sin(g * 2) * 0.08;
      cloak2Rx = 0.32 + Math.sin(g * 2 - 0.6) * 0.12;
      dampSpeed = 13;
    } else if (this.state === 'windup_slam' || this.state === 'windup_breath' || this.state === 'windup_tail') {
      // Raise colossal greatsword overhead & twist torso to cleave!
      spine1Rx = -0.18;
      spine2Ry = -0.45;
      shL = -0.85;
      armL1 = -0.65;
      handL = -0.4;
      armR1 = -0.55;
      armR2 = -0.4;
      cloak1Rx = 0.28;
      dampSpeed = 10;
    } else if (this.state === 'cast_slam' || this.state === 'cast_breath' || this.state === 'cast_tail') {
      const cleave = Math.sin(Math.min(1, st * 4.5) * Math.PI);
      spine1Rx = 0.25 * cleave;
      spine2Ry = 0.58 * cleave;
      shL = 0.72 * cleave;
      armL1 = 0.55 * cleave;
      handL = 0.45 * cleave;
      swordMid = 0.16 * cleave;
      armR1 = 0.38 * cleave;
      cloak1Rx = 0.35;
      dampSpeed = 20;
    } else if (this.state === 'windup_barrage' || this.state === 'cast_barrage') {
      // Necromantic command: thrust free gauntlet skyward to summon curses & undead!
      const pulse = Math.sin(st * 14) * 0.08;
      spine1Rx = -0.16;
      headRx = -0.18;
      shR = -1.25 + pulse;
      armR1 = -0.35;
      armR2 = -0.25;
      shL = -0.22;
      cloak1Rx = 0.32 + pulse;
      dampSpeed = 13;
    } else if (this.state === 'stunned') {
      hipDy = -0.12;
      spine1Rx = 0.28;
      headRx = 0.32;
      headRy = Math.sin(t * 7.5) * 0.18;
      armR1 = 0.35;
      shL = 0.28;
      dampSpeed = 8;
    }

    this.dampBoneOffset('hip', 0, hipDy, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_01', spine1Rx, spine2Ry * 0.4, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_02', spine1Rx * 0.8, spine2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('neck', headRx * 0.5, headRy * 0.5, 0, dt, dampSpeed);
    this.dampBoneEuler('head', headRx, headRy, 0, dt, dampSpeed);

    this.dampBoneEuler('cloak_01', cloak1Rx, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('cloak_02', cloak2Rx, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('shoulder_r', shR, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_r_01', armR1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_r_02', armR2, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('shoulder_l', shL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_l_01', armL1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('hand_l', handL, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('sword_mid', swordMid, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('leg_r_01', legR1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_r_02', legR2, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('foot_r', -legR2 * 0.35, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_l_01', legL1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_l_02', legL2, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('foot_l', -legL2 * 0.35, 0, 0, dt, dampSpeed);
  }

  // ============================================================================
  // TOPOLOGY 5: WINGED DEMON SOVEREIGN (26 BONES — Boss III `fallen_lord_rigged.glb`)
  // ============================================================================
  private updateFallenLord(dt: number, moveSpeedRatio: number) {
    const t = this.time;
    const st = this.stateTime;
    if (this.state === 'walk' || this.state === 'cast_charge') {
      this.gaitPhase += dt * (this.state === 'cast_charge' ? 12.0 : 6.8 + moveSpeedRatio * 3.2);
    }

    let hipDy = Math.sin(t * 2.3) * 0.025;
    let spine1Rx = Math.sin(t * 2.3) * 0.04;
    let spine2Ry = 0;
    let headRy = Math.sin(t * 1.2) * 0.1;
    let headRx = Math.sin(t * 2.3) * 0.03;

    let wingBaseY = Math.sin(t * 2.0) * 0.16;
    let wingBaseZ = Math.sin(t * 2.0) * 0.16;
    let wingMidZ = Math.sin(t * 2.0 - 0.55) * 0.22;
    let wingTipZ = Math.sin(t * 2.0 - 1.1) * 0.24;

    let tail1Ry = Math.sin(t * 2.5) * 0.25;
    let tail2Ry = Math.sin(t * 2.5 - 0.7) * 0.35;
    let tail3Ry = Math.sin(t * 2.5 - 1.4) * 0.42;

    let armL1 = Math.sin(t * 2.2) * 0.08, armL2 = -0.15;
    let armR1 = Math.sin(t * 2.2 + 0.6) * 0.08, armR2 = -0.15;
    let legL1 = 0, legL2 = 0, legR1 = 0, legR2 = 0;
    let skirtRx = 0.06 + Math.sin(t * 2.4) * 0.07;
    let dampSpeed = 11;

    if (this.state === 'walk' || this.state === 'cast_charge') {
      const g = this.gaitPhase;
      const amp = this.state === 'cast_charge' ? 1.25 : Math.min(1, Math.max(0.4, moveSpeedRatio));
      hipDy = Math.abs(Math.sin(g)) * 0.035 * amp - 0.01;
      spine1Rx = this.state === 'cast_charge' ? 0.24 : 0.08 * amp;
      spine2Ry = Math.sin(g) * 0.12 * amp;
      legL1 = Math.sin(g) * 0.48 * amp;
      legL2 = Math.max(0, -Math.cos(g)) * 0.52 * amp;
      legR1 = Math.sin(g + Math.PI) * 0.48 * amp;
      legR2 = Math.max(0, -Math.cos(g + Math.PI)) * 0.52 * amp;
      armL1 = Math.sin(g + Math.PI) * 0.42 * amp;
      armR1 = Math.sin(g) * 0.42 * amp;
      wingBaseZ = Math.sin(g) * 0.32 * amp;
      wingMidZ = Math.sin(g - 0.5) * 0.36 * amp;
      skirtRx = 0.22 + Math.sin(g) * 0.1;
      dampSpeed = 15;
    } else if (this.state.startsWith('windup_')) {
      hipDy = 0.07;
      spine1Rx = -0.22;
      spine2Ry = -0.32;
      wingBaseY = -0.45;
      wingBaseZ = -0.55;
      wingMidZ = -0.42;
      armL1 = -1.05; armL2 = -0.35;
      armR1 = -1.05; armR2 = -0.35;
      dampSpeed = 11;
    } else if (this.state.startsWith('cast_')) {
      const strike = Math.sin(Math.min(1, st * 4.8) * Math.PI);
      hipDy = -0.05 * strike;
      spine1Rx = 0.28 * strike;
      spine2Ry = 0.5 * strike;
      wingBaseY = 0.35 * strike;
      wingBaseZ = 0.58 * strike;
      wingMidZ = 0.52 * strike;
      armL1 = 0.85 * strike;
      armR1 = 0.85 * strike;
      tail1Ry = 0.65 * strike;
      tail2Ry = 0.78 * strike;
      dampSpeed = 20;
    } else if (this.state === 'stunned') {
      hipDy = -0.14;
      spine1Rx = 0.28;
      headRy = Math.sin(t * 8) * 0.2;
      wingBaseZ = 0.44;
      armL1 = 0.32; armR1 = 0.32;
      dampSpeed = 8;
    }

    this.dampBoneOffset('hip', 0, hipDy, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_01', spine1Rx, spine2Ry * 0.4, 0, dt, dampSpeed);
    this.dampBoneEuler('spine_02', spine1Rx * 0.8, spine2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('neck', headRx * 0.5, headRy * 0.5, 0, dt, dampSpeed);
    this.dampBoneEuler('head', headRx, headRy, 0, dt, dampSpeed);

    this.dampBoneEuler('wing_l_01', 0, wingBaseY, wingBaseZ, dt, dampSpeed);
    this.dampBoneEuler('wing_l_02', 0, wingBaseY * 0.5, wingMidZ, dt, dampSpeed);
    this.dampBoneEuler('wing_l_03', 0, 0, wingTipZ, dt, dampSpeed);

    this.dampBoneEuler('wing_r_01', 0, -wingBaseY, -wingBaseZ, dt, dampSpeed);
    this.dampBoneEuler('wing_r_02', 0, -wingBaseY * 0.5, -wingMidZ, dt, dampSpeed);
    this.dampBoneEuler('wing_r_03', 0, 0, -wingTipZ, dt, dampSpeed);

    this.dampBoneEuler('arm_l_01', armL1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_l_02', armL2, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_r_01', armR1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('arm_r_02', armR2, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('leg_l_01', legL1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_l_02', legL2, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('foot_l', -legL2 * 0.35, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_r_01', legR1, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('leg_r_02', legR2, 0, 0, dt, dampSpeed);
    this.dampBoneEuler('foot_r', -legR2 * 0.35, 0, 0, dt, dampSpeed);

    this.dampBoneEuler('tail_01', 0, tail1Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('tail_02', 0, tail2Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('tail_03', 0, tail3Ry, 0, dt, dampSpeed);
    this.dampBoneEuler('skirt_tail', skirtRx, 0, 0, dt, dampSpeed);
  }
}

/**
 * Loads (with caching) and instantiates an independent rigged GLB boss clone with its skeletal animator.
 */
export async function instantiateGlbBoss(
  url: string,
  modelType: BossModelType,
  targetHeight: number
): Promise<QuadrupedBossAnimator> {
  const cached = await loadCachedGltf(url);
  const cloned = SkeletonUtils.clone(cached.scene);
  return new QuadrupedBossAnimator(cloned, modelType, targetHeight, cached);
}

/**
 * Warms the GLB cache in the background when needed without blocking initial boot.
 */
export function preloadGlbBoss(url: string) {
  loadCachedGltf(url).catch(() => {
    // Non-fatal: fallback mesh remains active if load is interrupted
  });
}
