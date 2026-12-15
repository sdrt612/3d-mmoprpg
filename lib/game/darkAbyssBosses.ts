import * as THREE from 'three';
import type { AbyssBossVisualKind } from './types';

export type AbyssBossAnimState = 'idle' | 'walk' | 'windup' | 'cast' | 'stunned';

export interface AbyssBossRigHandle {
  root: THREE.Group;
  body: THREE.Group;
  flashMats: THREE.MeshStandardMaterial[];
  animate: (dt: number, tSec: number, state: AbyssBossAnimState) => void;
}

/**
 * Builds bespoke, multi-part, procedurally animated 3D Boss rigs faithfully matching
 * Reference Images 2 (Chaos Dragon), 3 (Abyssal Mother), 4 (Fallen Sanctuary Guardian)
 * and the remaining Dark Abyss Hell Lords (Molten Titan, Fallen Lord, Crypt King).
 * (Boss IV & Boss VIII use the custom 22-bone rigged GLBs in /lib/game/glbBosses.ts.)
 */
export function buildAbyssBossRig(
  kind: AbyssBossVisualKind,
  shadowTex: THREE.Texture | null
): AbyssBossRigHandle {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const flashMats: THREE.MeshStandardMaterial[] = [];

  if (shadowTex) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 6.8),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.y = 0.05;
    root.add(shadow);
  }

  const regMat = (opts: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(opts);
    flashMats.push(m);
    return m;
  };

  if (kind === 'chaos_dragon') {
    return buildChaosDragonRig(root, body, flashMats, regMat);
  }
  if (kind === 'abyss_mother') {
    return buildAbyssMotherRig(root, body, flashMats, regMat);
  }
  if (kind === 'sanctuary_guard') {
    return buildSanctuaryGuardRig(root, body, flashMats, regMat);
  }
  if (kind === 'molten_titan') {
    return buildMoltenTitanRig(root, body, flashMats, regMat);
  }
  if (kind === 'fallen_lord') {
    return buildFallenLordRig(root, body, flashMats, regMat);
  }
  return buildCryptKingRig(root, body, flashMats, regMat);
}

// =============================================================================
// BOSS I — 终焉·混沌之龙 (Reference Image 2)
// =============================================================================
function buildChaosDragonRig(
  root: THREE.Group,
  body: THREE.Group,
  flashMats: THREE.MeshStandardMaterial[],
  regMat: (opts: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial
): AbyssBossRigHandle {
  const scaleMat = regMat({
    color: 0x241214,
    roughness: 0.62,
    metalness: 0.36,
    emissive: 0x3b0904,
    emissiveIntensity: 0.45,
    flatShading: true,
  });
  const magmaMat = regMat({
    color: 0xff5a14,
    roughness: 0.3,
    metalness: 0.1,
    emissive: 0xff480a,
    emissiveIntensity: 2.2,
    flatShading: true,
  });
  const wingMembraneMat = regMat({
    color: 0x3a0f12,
    roughness: 0.68,
    metalness: 0.14,
    emissive: 0x5c1208,
    emissiveIntensity: 0.72,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const hornMat = regMat({
    color: 0x140e12,
    roughness: 0.44,
    metalness: 0.58,
    flatShading: true,
  });

  // Muscular crouched angular dragon torso & glowing molten ribcage chest
  const torso = new THREE.Group();
  torso.position.set(0, 2.35, -0.3);
  body.add(torso);

  const chest = new THREE.Mesh(new THREE.OctahedronGeometry(1.72, 1), scaleMat);
  chest.scale.set(0.95, 1.05, 1.48);
  torso.add(chest);

  // Layered armored rib plates & fiery magma chest core
  for (let r = 0; r < 4; r++) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.85 - r * 0.16, 0.34, 0.52), scaleMat);
    plate.position.set(0, 0.55 - r * 0.42, 1.15 - r * 0.12);
    plate.rotation.x = 0.25;
    torso.add(plate);
  }
  const magmaCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.92, 0), magmaMat);
  magmaCore.position.set(0, -0.1, 1.05);
  magmaCore.scale.set(0.88, 1.15, 0.58);
  torso.add(magmaCore);

  // Armored dorsal spine ridge along back
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 4), hornMat);
    sp.position.set(0, 1.35 - i * 0.12, 0.75 - i * 0.65);
    sp.rotation.x = -0.55;
    torso.add(sp);
  }

  // Sweeping S-curved Dragon Neck & Horned Glowing-Jaw Skull (Image 2 pose!)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.95, 1.45);
  torso.add(neckPivot);

  const neck1 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, 2.2, 8), scaleMat);
  neck1.position.set(0, 0.85, 0.55);
  neck1.rotation.x = 0.48;
  neckPivot.add(neck1);

  const neck2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.64, 2.0, 8), scaleMat);
  neck2.position.set(0, 2.05, 1.35);
  neck2.rotation.x = 0.92;
  neckPivot.add(neck2);

  // Neck magma throat plates
  const throat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.9, 0.35), magmaMat);
  throat.position.set(0, 0.95, 1.05);
  throat.rotation.x = 0.52;
  neckPivot.add(throat);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 2.55, 2.15);
  neckPivot.add(headPivot);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.78, 1.65), scaleMat);
  skull.position.set(0, 0.12, 0.55);
  headPivot.add(skull);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.5, 5), scaleMat);
  snout.position.set(0, 0.05, 1.55);
  snout.rotation.x = Math.PI * 0.5;
  headPivot.add(snout);

  // Glowing molten roaring lower jaw
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.22, 0.55);
  headPivot.add(jawPivot);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.32, 1.48), scaleMat);
  lowerJaw.position.set(0, -0.05, 0.65);
  jawPivot.add(lowerJaw);
  const mouthFire = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 1.2), magmaMat);
  mouthFire.position.set(0, 0.14, 0.62);
  jawPivot.add(mouthFire);

  // Swept-back jagged dragon horns & glowing magma eyes
  for (const side of [-1, 1]) {
    const mainHorn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 2.15, 5), hornMat);
    mainHorn.position.set(side * 0.52, 0.62, -0.45);
    mainHorn.rotation.set(-0.92, side * 0.22, side * -0.28);
    headPivot.add(mainHorn);

    const cheekHorn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.15, 4), hornMat);
    cheekHorn.position.set(side * 0.62, 0.05, 0.05);
    cheekHorn.rotation.set(-0.5, side * 0.35, side * -0.55);
    headPivot.add(cheekHorn);

    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffc83d })
    );
    eye.position.set(side * 0.48, 0.22, 0.95);
    headPivot.add(eye);
  }

  // Huge Sculpted Bat-Dragon Wings with jagged scalloped membrane ShapeGeometry (Image 2 silhouette!)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.2);
  wingShape.lineTo(2.4, 2.8);
  wingShape.lineTo(6.6, 3.2);
  wingShape.lineTo(5.6, 0.6);
  wingShape.quadraticCurveTo(4.6, 1.1, 3.8, -0.4);
  wingShape.quadraticCurveTo(2.6, 0.5, 1.6, -0.8);
  wingShape.quadraticCurveTo(0.8, 0.1, 0, -0.5);
  wingShape.closePath();
  const sculptedWingGeo = new THREE.ShapeGeometry(wingShape);

  const buildWing = (side: -1 | 1) => {
    const wing = new THREE.Group();
    wing.position.set(side * 1.1, 0.95, 0.15);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 3.6, 6), scaleMat);
    arm.position.set(side * 1.3, 1.5, -0.15);
    arm.rotation.z = side * -0.78;
    wing.add(arm);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 4.5, 6), hornMat);
    tip.position.set(side * 4.35, 2.95, -0.45);
    tip.rotation.z = side * -1.48;
    wing.add(tip);

    // Wing-thumb spike claw
    const thumbClaw = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95, 4), hornMat);
    thumbClaw.position.set(side * 2.4, 3.15, 0.05);
    thumbClaw.rotation.z = side * -0.35;
    wing.add(thumbClaw);

    // Scalloped bat-wing membrane mirrored cleanly for left/right
    const sail = new THREE.Mesh(sculptedWingGeo, wingMembraneMat);
    sail.scale.x = side;
    sail.position.set(0, 0, -0.2);
    sail.rotation.y = side * -0.22;
    wing.add(sail);

    // 3 dark finger-bone ribs spanning across the membrane
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 3.5 - r * 0.25, 5), hornMat);
      rib.position.set(side * (2.6 + r * 1.15), 1.45 - r * 0.15, -0.25 - r * 0.12);
      rib.rotation.z = side * (0.28 + r * 0.36);
      wing.add(rib);
    }

    torso.add(wing);
    return wing;
  };
  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);

  // Clawed Forelegs gripping the altar edge
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.34, 2.5, 7), scaleMat);
    leg.position.set(side * 1.45, -1.15, 0.85);
    leg.rotation.z = side * 0.16;
    torso.add(leg);

    const paw = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 1.15), hornMat);
    paw.position.set(side * 1.62, -2.18, 1.12);
    torso.add(paw);
  }

  // Sweeping Spiked Dragon Tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.45, -1.85);
  torso.add(tailPivot);
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55 - i * 0.09, 0.65 - i * 0.09, 1.15, 6),
      scaleMat
    );
    seg.position.set(0, -0.35 - i * 0.12, -0.5 - i * 0.92);
    seg.rotation.x = Math.PI * 0.46;
    tailPivot.add(seg);
  }

  const animate = (_dt: number, tSec: number, state: AbyssBossAnimState) => {
    const flapSpeed = state === 'windup' ? 5.6 : state === 'cast' ? 8.2 : state === 'walk' ? 3.8 : 2.1;
    const flapAmp = state === 'windup' ? 0.46 : state === 'cast' ? 0.56 : 0.26;
    const flap = Math.sin(tSec * flapSpeed) * flapAmp;

    leftWing.rotation.z = 0.24 + flap;
    rightWing.rotation.z = -0.24 - flap;
    leftWing.rotation.y = -0.28 + Math.cos(tSec * flapSpeed) * 0.14;
    rightWing.rotation.y = 0.28 - Math.cos(tSec * flapSpeed) * 0.14;

    torso.position.y = 2.35 + Math.sin(tSec * 2.1) * 0.14 + (state === 'windup' ? 0.45 : 0);
    neckPivot.rotation.x =
      state === 'windup'
        ? -0.32
        : state === 'cast'
          ? 0.28
          : state === 'stunned'
            ? 0.45
            : Math.sin(tSec * 1.6) * 0.08;
    neckPivot.rotation.y = Math.sin(tSec * 1.1) * 0.16;
    jawPivot.rotation.x = state === 'windup' || state === 'cast' ? 0.58 : 0.22 + Math.sin(tSec * 2.4) * 0.08;
    tailPivot.rotation.y = Math.sin(tSec * 2.3) * 0.32;
    magmaMat.emissiveIntensity = 1.85 + Math.sin(tSec * 4.0) * 0.45;
  };

  return { root, body, flashMats, animate };
}

// =============================================================================
// BOSS V — 深渊之母·纳西特拉 (Reference Image 3: THE ABYSSAL MOTHER)
// =============================================================================
function buildAbyssMotherRig(
  root: THREE.Group,
  body: THREE.Group,
  flashMats: THREE.MeshStandardMaterial[],
  regMat: (opts: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial
): AbyssBossRigHandle {
  const carapaceMat = regMat({
    color: 0x251a30,
    roughness: 0.46,
    metalness: 0.28,
    emissive: 0x260b3c,
    emissiveIntensity: 0.65,
  });
  const tentacleMat = regMat({
    color: 0x1e1526,
    roughness: 0.52,
    metalness: 0.22,
    emissive: 0x350e4f,
    emissiveIntensity: 0.5,
  });
  const mawMat = regMat({
    color: 0xd61c3a,
    roughness: 0.3,
    metalness: 0.08,
    emissive: 0xe61938,
    emissiveIntensity: 1.9,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffa624 });

  // Towering bulbous spined Lovecraftian cephalopod mantle (Image 3!)
  const mantle = new THREE.Group();
  mantle.position.set(0, 3.65, -0.4);
  body.add(mantle);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.15, 14, 12), carapaceMat);
  dome.scale.set(1.0, 1.42, 1.15);
  dome.rotation.x = 0.22;
  mantle.add(dome);

  // Ridge of curved dorsal chitin spines along mantle crown (Image 3 silhouette!)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const row = i % 2;
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.35 + row * 0.45, 5), carapaceMat);
    spine.position.set(Math.cos(a) * (1.35 + row * 0.4), 1.45 + Math.cos(a * 2) * 0.45, Math.sin(a) * 1.45);
    spine.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
    mantle.add(spine);
  }

  // 8 Glowing Fiery-Amber Eyes clustered across the front brow
  const eyeOffsets: [number, number, number, number][] = [
    [-0.68, -0.15, 2.02, 0.24],
    [0.68, -0.15, 2.02, 0.24],
    [-1.12, 0.22, 1.82, 0.16],
    [1.12, 0.22, 1.82, 0.16],
    [-0.45, 0.48, 2.08, 0.14],
    [0.45, 0.48, 2.08, 0.14],
    [-1.35, -0.35, 1.65, 0.13],
    [1.35, -0.35, 1.65, 0.13],
  ];
  for (const [ex, ey, ez, r] of eyeOffsets) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), eyeMat);
    eye.position.set(ex, ey, ez);
    mantle.add(eye);
  }

  // Crimson Blood-Siphon Maw beneath the eyes
  const maw = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.22, 7, 12), mawMat);
  maw.position.set(0, -1.18, 1.62);
  maw.rotation.x = 0.55;
  mantle.add(maw);

  // 10 Articulated Multi-Segment Writhing 3D Tentacles radiating outward across the stone compass!
  const tentacles: { base: THREE.Group; mid: THREE.Group; tip: THREE.Group; phase: number; baseYaw: number }[] = [];
  const tentacleCount = 10;
  for (let i = 0; i < tentacleCount; i++) {
    const frac = i / tentacleCount;
    // Concentrate 7 tentacles toward the front/sides and 3 sweeping backward
    const yaw = (frac - 0.5) * Math.PI * 1.9;
    const base = new THREE.Group();
    base.position.set(Math.sin(yaw) * 1.35, 1.85, Math.cos(yaw) * 1.35);
    base.rotation.y = yaw;
    body.add(base);

    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 2.4, 7), tentacleMat);
    seg1.position.set(0, -0.65, 1.05);
    seg1.rotation.x = 1.05;
    base.add(seg1);

    const mid = new THREE.Group();
    mid.position.set(0, -1.25, 2.05);
    base.add(mid);

    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 2.35, 7), tentacleMat);
    seg2.position.set(0, -0.15, 1.1);
    seg2.rotation.x = 1.42;
    mid.add(seg2);

    const tip = new THREE.Group();
    tip.position.set(0, -0.25, 2.2);
    mid.add(tip);

    const seg3 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.1, 6), tentacleMat);
    seg3.position.set(0, 0.22, 0.95);
    seg3.rotation.x = 1.3;
    tip.add(seg3);

    tentacles.push({ base, mid, tip, phase: i * 0.72, baseYaw: yaw });
  }

  const animate = (_dt: number, tSec: number, state: AbyssBossAnimState) => {
    const speed = state === 'windup' ? 5.2 : state === 'cast' ? 7.5 : 2.2;
    const lift = state === 'windup' ? 0.52 : state === 'cast' ? 0.32 : 0;

    mantle.position.y = 3.65 + Math.sin(tSec * 2.0) * 0.22 + lift;
    mantle.rotation.z = Math.sin(tSec * 1.3) * 0.08;
    mantle.rotation.x = state === 'cast' ? 0.22 : state === 'windup' ? -0.16 : 0;

    for (let i = 0; i < tentacles.length; i++) {
      const t = tentacles[i];
      const wave = Math.sin(tSec * speed + t.phase);
      const wave2 = Math.cos(tSec * (speed * 1.15) + t.phase * 1.4);
      t.base.rotation.y = t.baseYaw + wave * 0.22;
      t.base.rotation.x = (state === 'windup' ? -0.45 : state === 'cast' ? 0.26 : 0) + wave2 * 0.16;
      t.mid.rotation.x = -0.22 + wave * 0.34;
      t.tip.rotation.x = -0.35 + wave2 * 0.5;
      t.tip.rotation.z = wave * 0.35;
    }
  };

  return { root, body, flashMats, animate };
}

// =============================================================================
// BOSS VI — 堕落的圣殿守卫 (Reference Image 4: 黑暗核心)
// =============================================================================
function buildSanctuaryGuardRig(
  root: THREE.Group,
  body: THREE.Group,
  flashMats: THREE.MeshStandardMaterial[],
  regMat: (opts: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial
): AbyssBossRigHandle {
  const ashBoneMat = regMat({
    color: 0x4b484c,
    roughness: 0.78,
    metalness: 0.22,
    flatShading: true,
  });
  const ironArmorMat = regMat({
    color: 0x2a272c,
    roughness: 0.44,
    metalness: 0.76,
    flatShading: true,
  });
  const darkHollowMat = new THREE.MeshBasicMaterial({ color: 0x09060b });

  // Hulking hunched weathered ash-bone skeleton-colossus crouching over the crimson summoning ring (Image 4!)
  const torso = new THREE.Group();
  torso.position.set(0, 2.45, 0.1);
  torso.rotation.x = 0.62;
  body.add(torso);

  // Broad hunched gaunt upper back + ridged shoulders & skeletal ribcage underneath
  const upperBack = new THREE.Mesh(new THREE.OctahedronGeometry(1.52, 1), ashBoneMat);
  upperBack.scale.set(1.24, 0.88, 1.34);
  torso.add(upperBack);

  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 0), ironArmorMat);
    shoulder.position.set(side * 1.38, 0.48, 0.58);
    torso.add(shoulder);
  }

  for (let r = 0; r < 5; r++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.95 - r * 0.08, 0.11, 5, 10, Math.PI), ashBoneMat);
    rib.position.set(0, -0.55 - r * 0.22, -0.15);
    rib.rotation.x = Math.PI * 0.5;
    torso.add(rib);
  }

  // Jagged Dorsal Bone Spikes erupting from the hunched spine (Image 4 silhouette!)
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Mesh(
      new THREE.ConeGeometry(0.24 - i * 0.015, 1.45 - Math.abs(i - 2) * 0.12, 5),
      ashBoneMat
    );
    sp.position.set((i % 2 === 0 ? -1 : 1) * 0.32, 1.15 - i * 0.1, 0.55 - i * 0.38);
    sp.rotation.x = -0.35;
    sp.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.24;
    torso.add(sp);
  }

  // Gaunt Pale Skull Head peering downward with fanged jaw
  const head = new THREE.Group();
  head.position.set(0, 0.52, 1.72);
  head.rotation.x = -0.35;
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.76, 10, 10), ashBoneMat);
  cranium.scale.set(0.92, 1.15, 1.05);
  head.add(cranium);
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), darkHollowMat);
    socket.position.set(side * 0.28, 0.02, 0.65);
    head.add(socket);
  }
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 5), ashBoneMat);
  jaw.position.set(0, -0.62, 0.35);
  jaw.rotation.x = Math.PI;
  head.add(jaw);

  // TWO MASSIVE ELONGATED CLAWED FORELIMBS with curved spiked iron bracers (Image 4!)
  const buildForelimb = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 1.55, 0.22, 0.82);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 2.35, 7), ashBoneMat);
    upperArm.position.set(side * 0.65, -0.85, 0.65);
    upperArm.rotation.set(0.42, 0, side * 0.42);
    arm.add(upperArm);

    // Massive oversized curved spiked steel bracer gauntlet on forearm
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.4, 2.55, 7), ironArmorMat);
    forearm.position.set(side * 1.15, -2.05, 1.55);
    forearm.rotation.set(0.68, 0, side * 0.16);
    arm.add(forearm);

    const guardBlade = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.18, 6, 10, Math.PI * 0.72), ironArmorMat);
    guardBlade.position.set(side * 1.35, -1.95, 1.45);
    guardBlade.rotation.y = side * 0.45;
    arm.add(guardBlade);

    // 3 Giant Claws planted onto the red summoning ring
    for (let c = -1; c <= 1; c++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.35, 5), ashBoneMat);
      claw.position.set(side * 1.15 + c * 0.32, -2.85, 2.48 + (c === 0 ? 0.18 : 0));
      claw.rotation.x = 1.25;
      arm.add(claw);
    }

    torso.add(arm);
    return arm;
  };
  const leftArm = buildForelimb(-1);
  const rightArm = buildForelimb(1);

  // Crouched armored hind legs
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.34, 2.35, 7), ashBoneMat);
    leg.position.set(side * 1.15, 1.15, -1.25);
    leg.rotation.x = -0.32;
    body.add(leg);
  }

  // 4 Mini Orbiting Violet Arcane Summoning Spheres swirling around the Guardian
  const orbRing = new THREE.Group();
  orbRing.position.set(0, 2.8, 0);
  body.add(orbRing);
  const orbMat = new THREE.MeshBasicMaterial({ color: 0xe6b8ff });
  const orbHalo = new THREE.MeshBasicMaterial({
    color: 0x9933ff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), orbMat);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.56, 8, 8), orbHalo);
    o.position.set(Math.cos(a) * 3.15, Math.sin(a * 2) * 0.55, Math.sin(a) * 3.15);
    h.position.copy(o.position);
    orbRing.add(o, h);
  }

  const animate = (_dt: number, tSec: number, state: AbyssBossAnimState) => {
    const slamRaise = state === 'windup' ? -0.95 : state === 'cast' ? 0.42 : 0;
    const walkBob = state === 'walk' ? Math.sin(tSec * 7.5) * 0.25 : Math.sin(tSec * 2.0) * 0.1;

    torso.position.y = 2.35 + walkBob + (state === 'windup' ? 0.65 : 0);
    torso.rotation.x = 0.58 + (state === 'windup' ? -0.45 : state === 'cast' ? 0.22 : 0);
    leftArm.rotation.x = slamRaise + (state === 'walk' ? Math.sin(tSec * 7.5) * 0.35 : 0);
    rightArm.rotation.x = slamRaise + (state === 'walk' ? -Math.sin(tSec * 7.5) * 0.35 : 0);
    head.rotation.y = Math.sin(tSec * 1.4) * 0.22;
    orbRing.rotation.y = tSec * (state === 'cast' ? 3.2 : 1.1);
  };

  return { root, body, flashMats, animate };
}

// =============================================================================
// BOSS II — 熔铸巨人·摩格鲁斯 (熔岩之路)
// =============================================================================
function buildMoltenTitanRig(
  root: THREE.Group,
  body: THREE.Group,
  flashMats: THREE.MeshStandardMaterial[],
  regMat: (opts: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial
): AbyssBossRigHandle {
  const obsidianMat = regMat({ color: 0x221716, roughness: 0.52, metalness: 0.42 });
  const magmaMat = regMat({
    color: 0xff5a18,
    roughness: 0.28,
    metalness: 0.1,
    emissive: 0xff440a,
    emissiveIntensity: 2.2,
  });

  const torso = new THREE.Group();
  torso.position.y = 2.65;
  body.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.35, 1.55), obsidianMat);
  torso.add(chest);
  const furnace = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 10), magmaMat);
  furnace.position.set(0, 0.1, 0.55);
  torso.add(furnace);

  // Horned forge helm
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.1, 1.05), obsidianMat);
  head.position.set(0, 1.72, 0.1);
  torso.add(head);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.35, 5), magmaMat);
    horn.position.set(s * 0.65, 2.25, 0.1);
    horn.rotation.z = s * -0.55;
    torso.add(horn);
  }

  // Right arm wielding colossal molten warhammer
  const rightArm = new THREE.Group();
  rightArm.position.set(1.58, 0.85, 0);
  torso.add(rightArm);
  const rLimb = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.2, 0.75), obsidianMat);
  rLimb.position.y = -1.0;
  rightArm.add(rLimb);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.4, 6), obsidianMat);
  shaft.position.set(0, -1.9, 1.4);
  shaft.rotation.x = Math.PI * 0.5;
  rightArm.add(shaft);
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.35, 2.15), magmaMat);
  hammerHead.position.set(0, -1.9, 3.25);
  rightArm.add(hammerHead);

  const leftArm = new THREE.Group();
  leftArm.position.set(-1.58, 0.85, 0);
  torso.add(leftArm);
  const lLimb = new THREE.Mesh(new THREE.BoxGeometry(0.78, 2.2, 0.78), obsidianMat);
  lLimb.position.y = -1.0;
  leftArm.add(lLimb);

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.25, 0.92), obsidianMat);
    leg.position.set(s * 0.78, 1.12, 0);
    body.add(leg);
  }

  const animate = (_dt: number, tSec: number, state: AbyssBossAnimState) => {
    torso.position.y = 2.65 + Math.sin(tSec * 2.2) * 0.1;
    rightArm.rotation.x =
      state === 'windup' ? -1.45 : state === 'cast' ? 0.65 : Math.sin(tSec * 2.5) * 0.15;
    leftArm.rotation.x = state === 'walk' ? Math.sin(tSec * 6.5) * 0.35 : -0.15;
  };

  return { root, body, flashMats, animate };
}

// =============================================================================
// BOSS III — 失落的城主·瓦尔基斯 (遗忘墓地)
// =============================================================================
function buildFallenLordRig(
  root: THREE.Group,
  body: THREE.Group,
  flashMats: THREE.MeshStandardMaterial[],
  regMat: (opts: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial
): AbyssBossRigHandle {
  const plateMat = regMat({ color: 0x332b30, roughness: 0.38, metalness: 0.78 });
  const bloodMat = regMat({
    color: 0xd92634,
    roughness: 0.32,
    metalness: 0.2,
    emissive: 0xc91a28,
    emissiveIntensity: 1.8,
  });
  const capeMat = regMat({
    color: 0x5c1018,
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const torso = new THREE.Group();
  torso.position.y = 2.45;
  body.add(torso);

  const cuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.74, 2.1, 7), plateMat);
  torso.add(cuirass);

  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 1.05, 6), plateMat);
  helm.position.y = 1.55;
  torso.add(helm);

  // Jagged iron crown & glowing blood visor
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65, 4), plateMat);
    spike.position.set(Math.cos(a) * 0.45, 2.25, Math.sin(a) * 0.45);
    torso.add(spike);
  }
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.62), bloodMat);
  visor.position.set(0, 1.58, 0.15);
  torso.add(visor);

  const cape = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.2), capeMat);
  cape.position.set(0, -0.35, -0.95);
  cape.rotation.x = 0.22;
  torso.add(cape);

  // Massive Crimson Greatsword in right hand
  const swordArm = new THREE.Group();
  swordArm.position.set(1.25, 0.75, 0);
  torso.add(swordArm);
  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.75, 0.54), plateMat);
  armMesh.position.y = -0.75;
  swordArm.add(armMesh);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 4.35), bloodMat);
  blade.position.set(0, -1.45, 2.1);
  swordArm.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.2, 0.22), plateMat);
  guard.position.set(0, -1.45, 0.35);
  swordArm.add(guard);

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 2.0, 6), plateMat);
    leg.position.set(s * 0.52, 1.0, 0);
    body.add(leg);
  }

  const animate = (_dt: number, tSec: number, state: AbyssBossAnimState) => {
    torso.position.y = 2.45 + Math.sin(tSec * 2.8) * 0.08;
    swordArm.rotation.x =
      state === 'windup' ? -1.35 : state === 'cast' ? 0.85 : Math.sin(tSec * 2.6) * 0.18;
    swordArm.rotation.y = state === 'cast' ? -0.65 : 0;
    cape.rotation.x = 0.22 + Math.sin(tSec * 3.5) * 0.12;
  };

  return { root, body, flashMats, animate };
}

// =============================================================================
// BOSS VII — 墓穴之王·戈尔瑟克 (幽暗墓穴)
// =============================================================================
function buildCryptKingRig(
  root: THREE.Group,
  body: THREE.Group,
  flashMats: THREE.MeshStandardMaterial[],
  regMat: (opts: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial
): AbyssBossRigHandle {
  const shroudMat = regMat({ color: 0x1d242c, roughness: 0.78, metalness: 0.18 });
  const ironMat = regMat({ color: 0x454e59, roughness: 0.42, metalness: 0.72 });
  const soulMat = regMat({
    color: 0x5ce0ff,
    roughness: 0.2,
    metalness: 0.1,
    emissive: 0x3ec8ff,
    emissiveIntensity: 2.2,
  });

  const torso = new THREE.Group();
  torso.position.y = 2.55;
  body.add(torso);

  const robe = new THREE.Mesh(new THREE.ConeGeometry(1.42, 4.2, 8), shroudMat);
  robe.position.y = -0.45;
  torso.add(robe);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 10), ironMat);
  skull.position.y = 1.92;
  torso.add(skull);

  // Towering Lich Iron Crown
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 1.15, 4), ironMat);
    sp.position.set(Math.cos(a) * 0.56, 2.65, Math.sin(a) * 0.56);
    torso.add(sp);
  }
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), soulMat);
    eye.position.set(s * 0.24, 1.98, 0.58);
    torso.add(eye);
  }

  // Floating Bone & Soul-Lantern Staff
  const staffArm = new THREE.Group();
  staffArm.position.set(1.35, 0.75, 0.35);
  torso.add(staffArm);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.6, 6), ironMat);
  staff.position.y = 0.25;
  staffArm.add(staff);
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), soulMat);
  lantern.position.y = 2.65;
  staffArm.add(lantern);

  const animate = (_dt: number, tSec: number, state: AbyssBossAnimState) => {
    torso.position.y = 2.55 + Math.sin(tSec * 2.2) * 0.28;
    staffArm.rotation.x = state === 'windup' ? -0.65 : state === 'cast' ? 0.55 : Math.sin(tSec * 2.0) * 0.1;
    lantern.rotation.y = tSec * 2.4;
  };

  return { root, body, flashMats, animate };
}
