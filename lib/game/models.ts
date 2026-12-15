import * as THREE from 'three';
import type { BossDefinition, ClassId, EnemyArchetypeId } from './types';
import { createVolumetricFlameMesh } from './vfx';

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  weaponPivot: THREE.Group;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
}

function makeMat(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(params);
}

let cachedStoneTextures: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
function getChiseledStoneTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (cachedStoneTextures) return cachedStoneTextures;
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = '#a8a29c';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  // Chiseled Gothic masonry courses with mortar joints & weathering noise
  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = 148 + ((r * 37 + c * 53) % 44);
      ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 8})`;
      ctx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
      bCtx.strokeStyle = '#222222';
      bCtx.lineWidth = 3;
      bCtx.strokeRect(bx + 1, by + 1, colW - 2, rowH - 2);
    }
  }

  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const v = i % 2 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.08)';
    ctx.fillStyle = v;
    ctx.fillRect(x, y, 3, 2);
    bCtx.fillStyle = i % 2 === 0 ? '#666666' : '#dcdcdc';
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 2);

  cachedStoneTextures = { map, bump };
  return cachedStoneTextures;
}

/**
 * Helper: creates a curved horn or claw via TubeGeometry along a 3D CatmullRom spline.
 */
function makeCurvedHorn(
  points: [number, number, number][],
  radius: number,
  mat: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 12, radius, 6, false);
  // Taper tip toward the end of the spline
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ringIdx = Math.floor(i / 7);
    const t = ringIdx / 12;
    const center = curve.getPoint(Math.min(1, t));
    const scale = Math.max(0.12, 1 - t * 0.88);
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * scale,
      center.y + (pos.getY(i) - center.y) * scale,
      center.z + (pos.getZ(i) - center.z) * scale
    );
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Helper: sculpted beveled axe blade via ExtrudeGeometry.
 */
function makeBeveledAxeBlade(scale = 1, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.12 * scale);
  shape.lineTo(0.42 * scale, -0.34 * scale);
  shape.quadraticCurveTo(0.56 * scale, 0, 0.42 * scale, 0.34 * scale);
  shape.lineTo(0, 0.14 * scale);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05 * scale,
    bevelEnabled: true,
    bevelThickness: 0.025 * scale,
    bevelSize: 0.02 * scale,
    bevelSegments: 2,
  });
  geo.center();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Helper: sculpted beveled kite shield via ExtrudeGeometry.
 */
function makeKiteShield(mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.56);
  shape.quadraticCurveTo(0.32, -0.22, 0.36, 0.28);
  shape.lineTo(0.28, 0.42);
  shape.lineTo(-0.28, 0.42);
  shape.lineTo(-0.36, 0.28);
  shape.quadraticCurveTo(-0.32, -0.22, 0, -0.56);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.center();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Helper: sculpted beveled crescent scythe blade via ExtrudeGeometry.
 */
function makeScytheBlade(mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.48, 0.26, 0.92, -0.18);
  shape.quadraticCurveTo(0.45, 0.06, 0, -0.14);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export function addContactShadow(
  parent: THREE.Group,
  shadowTex: THREE.CanvasTexture,
  radius: number
) {
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.02;
  parent.add(disc);
}

/**
 * Builds a high-craft parametric 20+ part sculpted 3D Hero rig for each class
 * (Lathe breastplate/robes, Extrude beveled weapons & shields, Tube curved horns).
 */
export function buildHeroModel(
  classId: ClassId,
  shadowTex: THREE.CanvasTexture
): CharacterRig {
  const root = new THREE.Group();
  addContactShadow(root, shadowTex, 1.05);

  const body = new THREE.Group();
  root.add(body);

  const hitFlashMaterials: THREE.MeshStandardMaterial[] = [];

  const palettes: Record<
    ClassId,
    { armor: number; cloth: number; metal: number; accent: number; skin: number }
  > = {
    barbarian: {
      armor: 0x5c362c,
      cloth: 0x4a1d17,
      metal: 0xaab3bd,
      accent: 0xff5a2e,
      skin: 0xd49c7c,
    },
    sorceress: {
      armor: 0x1e3666,
      cloth: 0x162244,
      metal: 0xe6c160,
      accent: 0x54beff,
      skin: 0xe6bea4,
    },
    necromancer: {
      armor: 0x26292d,
      cloth: 0x16211b,
      metal: 0xd6d1c2,
      accent: 0x4cf086,
      skin: 0xbdb9ae,
    },
    paladin: {
      armor: 0x999384,
      cloth: 0x7a1e1a,
      metal: 0xf2cf68,
      accent: 0xffe478,
      skin: 0x9c7256,
    },
  };

  const p = palettes[classId];
  const armorMat = makeMat({ color: p.armor, roughness: 0.36, metalness: 0.72 });
  const clothMat = makeMat({ color: p.cloth, roughness: 0.86, metalness: 0.08 });
  const metalMat = makeMat({ color: p.metal, roughness: 0.2, metalness: 0.92 });
  const accentMat = makeMat({
    color: p.accent,
    emissive: p.accent,
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.35,
  });
  const skinMat = makeMat({ color: p.skin, roughness: 0.7, metalness: 0.04 });

  hitFlashMaterials.push(armorMat, clothMat, metalMat);

  // Sculpted armored greaves (LatheGeometry)
  const greavePts = [
    new THREE.Vector2(0.11, -0.38),
    new THREE.Vector2(0.13, -0.15),
    new THREE.Vector2(0.16, 0.08),
    new THREE.Vector2(0.14, 0.38),
  ];
  const legGeo = new THREE.LatheGeometry(greavePts, 10);

  const leftLeg = new THREE.Mesh(legGeo, armorMat);
  leftLeg.position.set(-0.21, 0.4, 0);
  leftLeg.castShadow = true;
  body.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, armorMat);
  rightLeg.position.set(0.21, 0.4, 0);
  rightLeg.castShadow = true;
  body.add(rightLeg);

  // Armored sabatons & knee plates
  const bootGeo = new THREE.BoxGeometry(0.22, 0.17, 0.36);
  const kneeGeo = new THREE.OctahedronGeometry(0.11, 0);
  for (const leg of [leftLeg, rightLeg]) {
    const boot = new THREE.Mesh(bootGeo, clothMat);
    boot.position.set(0, -0.32, 0.06);
    leg.add(boot);
    const knee = new THREE.Mesh(kneeGeo, metalMat);
    knee.position.set(0, 0.06, 0.14);
    leg.add(knee);
  }

  // Sculpted Lathe Torso (Cuirass vs Flowing Mage/Necro Robe)
  const torsoPts =
    classId === 'sorceress' || classId === 'necromancer'
      ? [
          new THREE.Vector2(0.56, -0.58),
          new THREE.Vector2(0.42, -0.25),
          new THREE.Vector2(0.32, 0.08),
          new THREE.Vector2(0.38, 0.42),
          new THREE.Vector2(0.28, 0.54),
        ]
      : [
          new THREE.Vector2(0.34, -0.45),
          new THREE.Vector2(0.37, -0.15),
          new THREE.Vector2(0.46, 0.25),
          new THREE.Vector2(0.42, 0.48),
          new THREE.Vector2(0.28, 0.54),
        ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 10);
  const torso = new THREE.Mesh(
    torsoGeo,
    classId === 'sorceress' ? clothMat : armorMat
  );
  torso.scale.set(1.06, 1.0, 0.78);
  torso.position.y = 1.14;
  torso.castShadow = true;
  body.add(torso);

  // Sculpted Chest Emblem / Ribcage / Tabard
  if (classId === 'paladin') {
    const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.92, 0.08), clothMat);
    tabard.position.set(0, 1.02, 0.34);
    body.add(tabard);
    const chestSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
    chestSigil.position.set(0, 1.32, 0.39);
    body.add(chestSigil);
  } else if (classId === 'necromancer') {
    // Sculpted pale rib plates across chest
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(0.32 - r * 0.03, 0.035, 6, 12, Math.PI),
        metalMat
      );
      rib.position.set(0, 1.36 - r * 0.14, 0.1);
      rib.rotation.x = Math.PI / 2;
      body.add(rib);
    }
  } else if (classId === 'barbarian') {
    // Diagonal war-bandolier with glowing ancestral clasp
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.92, 0.68), clothMat);
    strap.position.set(0, 1.18, 0);
    strap.rotation.z = 0.52;
    body.add(strap);
    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
    clasp.position.set(0, 1.24, 0.35);
    body.add(clasp);
  } else {
    // Sorceress gold collar & arcane focus amulet
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 6, 14), metalMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.56;
    body.add(collar);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), accentMat);
    gem.position.set(0, 1.38, 0.34);
    body.add(gem);
  }

  // Belt with metallic buckle & waist tassets
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 0.17, 10), clothMat);
  belt.scale.set(1.04, 1, 0.82);
  belt.position.y = 0.8;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.14), metalMat);
  buckle.position.set(0, 0.8, 0.34);
  body.add(buckle);

  // Layered Pauldrons with Spikes / Finials
  const pauldronGeo = new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
  for (const side of [-1, 1]) {
    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.54, 1.48, 0);
    const shell = new THREE.Mesh(pauldronGeo, metalMat);
    shell.rotation.z = -side * 0.38;
    shell.castShadow = true;
    pGroup.add(shell);

    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 6, 12), accentMat);
    trim.rotation.x = Math.PI / 2;
    trim.rotation.y = side * 0.35;
    trim.position.y = 0.04;
    pGroup.add(trim);

    if (classId === 'barbarian' || classId === 'necromancer') {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.38, 6), metalMat);
      spike.position.set(side * 0.18, 0.24, 0);
      spike.rotation.z = -side * 0.55;
      pGroup.add(spike);
    }
    body.add(pGroup);
  }

  // Sculpted tapered dark-fantasy cloak (ExtrudeGeometry)
  const cloakShape = new THREE.Shape();
  cloakShape.moveTo(-0.34, 0.65);
  cloakShape.lineTo(0.34, 0.65);
  cloakShape.lineTo(0.48, -0.62);
  cloakShape.lineTo(0, -0.76);
  cloakShape.lineTo(-0.48, -0.62);
  cloakShape.closePath();
  const cloakGeo = new THREE.ExtrudeGeometry(cloakShape, {
    depth: 0.04,
    bevelEnabled: false,
  });
  const cloak = new THREE.Mesh(cloakGeo, clothMat);
  cloak.position.set(0, 0.96, -0.34);
  cloak.rotation.x = 0.16;
  cloak.castShadow = true;
  body.add(cloak);

  // Head + Class-specific Sculpted Helm / Crown / Hood
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), skinMat);
  head.position.y = 1.82;
  head.castShadow = true;
  body.add(head);

  if (classId === 'barbarian') {
    const helm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.3, 0.28, 10),
      metalMat
    );
    helm.position.y = 1.9;
    body.add(helm);
    // Curved Barbarian War Horns (TubeGeometry)
    body.add(
      makeCurvedHorn(
        [
          [-0.25, 1.94, 0],
          [-0.46, 2.04, 0.06],
          [-0.52, 2.28, 0.14],
        ],
        0.075,
        makeMat({ color: 0xded5c1, roughness: 0.5, metalness: 0.1 })
      )
    );
    body.add(
      makeCurvedHorn(
        [
          [0.25, 1.94, 0],
          [0.46, 2.04, 0.06],
          [0.52, 2.28, 0.14],
        ],
        0.075,
        makeMat({ color: 0xded5c1, roughness: 0.5, metalness: 0.1 })
      )
    );
  } else if (classId === 'sorceress') {
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.042, 6, 16), metalMat);
    circlet.rotation.x = Math.PI / 2;
    circlet.position.y = 1.96;
    body.add(circlet);
    const crownSpire = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
    crownSpire.position.set(0, 2.06, 0.24);
    body.add(crownSpire);
    // Floating arcane halo behind head
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.025, 6, 20), accentMat);
    halo.position.set(0, 1.98, -0.26);
    body.add(halo);
  } else if (classId === 'necromancer') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.64, 9), clothMat);
    hood.position.set(0, 2.02, -0.05);
    hood.rotation.x = -0.18;
    body.add(hood);
    const boneCrown = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 6, 12), metalMat);
    boneCrown.rotation.x = Math.PI / 2;
    boneCrown.position.y = 1.9;
    body.add(boneCrown);
    // Glowing green eyes under dark cowl
    for (const sx of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), accentMat);
      eye.position.set(sx, 1.84, 0.23);
      body.add(eye);
    }
  } else {
    // Paladin Winged Templar Greathelm
    const helm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.28, 0.44, 8),
      metalMat
    );
    helm.position.y = 1.88;
    body.add(helm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), accentMat);
    visor.position.set(0, 1.9, 0.14);
    body.add(visor);
    // Sculpted side wings on helm
    for (const side of [-1, 1]) {
      const wing = makeCurvedHorn(
        [
          [side * 0.26, 1.94, 0],
          [side * 0.44, 2.15, -0.14],
          [side * 0.48, 2.38, -0.32],
        ],
        0.05,
        accentMat
      );
      body.add(wing);
    }
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 1.42, 0);
  const lArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.66, 8), armorMat);
  lArmMesh.position.y = -0.3;
  leftArm.add(lArmMesh);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 1.42, 0);
  const rArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.66, 8), armorMat);
  rArmMesh.position.y = -0.3;
  rightArm.add(rArmMesh);
  body.add(rightArm);

  // Sculpted Offhand Gear
  if (classId === 'paladin') {
    const shield = makeKiteShield(metalMat);
    shield.rotation.y = Math.PI / 2;
    shield.position.set(-0.14, -0.36, 0.28);
    leftArm.add(shield);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.1), accentMat);
    crossV.position.set(-0.16, -0.36, 0.28);
    leftArm.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.42), accentMat);
    crossH.position.set(-0.16, -0.24, 0.28);
    leftArm.add(crossH);
  } else if (classId === 'sorceress') {
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), accentMat);
    orb.position.set(-0.12, -0.5, 0.34);
    leftArm.add(orb);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.025, 6, 16), metalMat);
    ring.position.copy(orb.position);
    ring.rotation.x = Math.PI / 3;
    leftArm.add(ring);
  } else if (classId === 'necromancer') {
    const phylactery = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), metalMat);
    phylactery.position.set(-0.12, -0.45, 0.3);
    leftArm.add(phylactery);
    const soulCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
    soulCore.position.set(-0.12, -0.45, 0.38);
    leftArm.add(soulCore);
  } else {
    // Barbarian Offhand Beveled Battleaxe
    const offShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 7), clothMat);
    offShaft.position.set(0, -0.45, 0.42);
    offShaft.rotation.x = Math.PI / 2.2;
    leftArm.add(offShaft);
    const offBlade = makeBeveledAxeBlade(0.85, metalMat);
    offBlade.rotation.y = Math.PI / 2;
    offBlade.position.set(0, -0.38, 0.85);
    leftArm.add(offBlade);
  }

  // Primary Sculpted Weapon on rightArm
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, -0.54, 0.2);
  rightArm.add(weaponPivot);

  if (classId === 'barbarian') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 1.72, 8), clothMat);
    shaft.rotation.x = Math.PI / 2.35;
    shaft.position.z = 0.62;
    weaponPivot.add(shaft);
    const bladeR = makeBeveledAxeBlade(1.22, metalMat);
    bladeR.rotation.y = Math.PI / 2;
    bladeR.position.set(0, 0.18, 1.24);
    weaponPivot.add(bladeR);
    const bladeL = makeBeveledAxeBlade(1.0, accentMat);
    bladeL.rotation.y = -Math.PI / 2;
    bladeL.position.set(0, 0.16, 1.12);
    weaponPivot.add(bladeL);
  } else if (classId === 'sorceress') {
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 2.05, 8), metalMat);
    staff.rotation.x = Math.PI / 3;
    staff.position.set(0, 0.14, 0.62);
    weaponPivot.add(staff);
    const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 6, 14), metalMat);
    cradle.position.set(0, 0.62, 1.44);
    weaponPivot.add(cradle);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), accentMat);
    crystal.position.set(0, 0.62, 1.44);
    weaponPivot.add(crystal);
  } else if (classId === 'necromancer') {
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 2.0, 8), metalMat);
    staff.rotation.x = Math.PI / 2.8;
    staff.position.set(0, 0.12, 0.6);
    weaponPivot.add(staff);
    const scythe = makeScytheBlade(accentMat);
    scythe.position.set(0, 0.56, 1.38);
    scythe.rotation.y = Math.PI * 0.42;
    weaponPivot.add(scythe);
  } else {
    // Paladin Radiant Holy Flail / Warhammer
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.5, 8), clothMat);
    handle.rotation.x = Math.PI / 2.3;
    handle.position.z = 0.52;
    weaponPivot.add(handle);
    const headBase = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), metalMat);
    headBase.position.set(0, 0.16, 1.18);
    weaponPivot.add(headBase);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 12), accentMat);
    haloRing.position.set(0, 0.16, 1.18);
    weaponPivot.add(haloRing);
  }

  return {
    root,
    body,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponPivot,
    hitFlashMaterials,
  };
}

/**
 * Builds detailed dark-fantasy 3D Enemy Models for each of the 5 AI archetypes.
 */
export function buildEnemyModel(
  archetype: EnemyArchetypeId,
  biome: 'monastery' | 'desert' | 'swamp' | 'hell',
  isElite: boolean,
  shadowTex: THREE.CanvasTexture
): { root: THREE.Group; body: THREE.Group; flashMats: THREE.MeshStandardMaterial[] } {
  const root = new THREE.Group();
  const scale = isElite ? 1.35 : archetype === 'juggernaut' ? 1.38 : archetype === 'swarmer' ? 0.86 : 1.04;
  addContactShadow(root, shadowTex, 0.9 * scale);

  const body = new THREE.Group();
  body.scale.setScalar(scale);
  root.add(body);

  const biomeHue: Record<typeof biome, number> = {
    monastery: 0x7a2424,
    desert: 0x996f36,
    swamp: 0x356b3e,
    hell: 0x9e1f14,
  };

  const baseColor = isElite ? 0xc98f2a : biomeHue[biome];
  const skinMat = makeMat({ color: baseColor, roughness: 0.68, metalness: 0.15 });
  const boneMat = makeMat({ color: 0xd0c7b4, roughness: 0.5, metalness: 0.18 });
  const ironMat = makeMat({ color: 0x3d434d, roughness: 0.28, metalness: 0.86 });
  const eyeColor = isElite ? 0xffe055 : archetype === 'summoner' ? 0x52ff96 : 0xff4522;
  const eyeMat = makeMat({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 1.6,
    roughness: 0.18,
  });
  const flashMats = [skinMat, boneMat, ironMat];

  if (archetype === 'swarmer') {
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), skinMat);
    torso.scale.set(1.0, 1.12, 0.9);
    torso.position.y = 0.74;
    torso.castShadow = true;
    body.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 9, 8), skinMat);
    head.position.set(0, 1.18, 0.2);
    body.add(head);

    body.add(
      makeCurvedHorn(
        [
          [-0.14, 1.34, 0.14],
          [-0.28, 1.54, 0.04],
          [-0.26, 1.72, -0.06],
        ],
        0.055,
        boneMat
      )
    );
    body.add(
      makeCurvedHorn(
        [
          [0.14, 1.34, 0.14],
          [0.28, 1.54, 0.04],
          [0.26, 1.72, -0.06],
        ],
        0.055,
        boneMat
      )
    );

    const cleaver = makeBeveledAxeBlade(0.8, ironMat);
    cleaver.rotation.y = Math.PI / 2;
    cleaver.position.set(0.46, 0.78, 0.44);
    body.add(cleaver);

    const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.54, 7), skinMat);
    lLeg.position.set(-0.18, 0.27, 0);
    body.add(lLeg);
    const rLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.54, 7), skinMat);
    rLeg.position.set(0.18, 0.27, 0);
    body.add(rLeg);
  } else if (archetype === 'kiter') {
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.85, 6), boneMat);
    spine.position.y = 1.05;
    body.add(spine);
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.24 - r * 0.02, 0.032, 6, 10), boneMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.y = 1.28 - r * 0.16;
      body.add(rib);
    }
    const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25, 1), boneMat);
    skull.position.y = 1.66;
    body.add(skull);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.48, 7), skinMat);
    hood.position.set(0, 1.82, -0.04);
    body.add(hood);

    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.045, 6, 14, Math.PI), ironMat);
    bow.position.set(0.36, 1.18, 0.36);
    bow.rotation.y = Math.PI / 2;
    body.add(bow);
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 5), eyeMat);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0.36, 1.18, 0.62);
    body.add(arrow);

    const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.72, 6), boneMat);
    lLeg.position.set(-0.16, 0.36, 0);
    body.add(lLeg);
    const rLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.72, 6), boneMat);
    rLeg.position.set(0.16, 0.36, 0);
    body.add(rLeg);
  } else if (archetype === 'charger') {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.96, 0.64), ironMat);
    torso.position.y = 1.12;
    torso.castShadow = true;
    body.add(torso);

    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.62, 6), ironMat);
    helm.position.y = 1.84;
    body.add(helm);

    const shield = makeKiteShield(ironMat);
    shield.rotation.y = Math.PI / 2;
    shield.position.set(-0.56, 1.06, 0.25);
    body.add(shield);

    const lance = new THREE.Mesh(new THREE.ConeGeometry(0.12, 2.2, 6), eyeMat);
    lance.rotation.x = Math.PI / 2;
    lance.position.set(0.52, 1.08, 0.95);
    body.add(lance);

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.7, 0.28), ironMat);
    lLeg.position.set(-0.24, 0.35, 0);
    body.add(lLeg);
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.7, 0.28), ironMat);
    rLeg.position.set(0.24, 0.35, 0);
    body.add(rLeg);
  } else if (archetype === 'summoner') {
    const robePts = [
      new THREE.Vector2(0.58, 0),
      new THREE.Vector2(0.42, 0.65),
      new THREE.Vector2(0.32, 1.25),
      new THREE.Vector2(0.4, 1.56),
    ];
    const robe = new THREE.Mesh(new THREE.LatheGeometry(robePts, 9), skinMat);
    robe.castShadow = true;
    body.add(robe);

    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.58, 8), ironMat);
    hood.position.y = 1.8;
    body.add(hood);

    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 2.15, 6), boneMat);
    staff.position.set(0.5, 1.08, 0.24);
    body.add(staff);

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), eyeMat);
    orb.position.set(0.5, 2.22, 0.24);
    body.add(orb);
  } else {
    // Juggernaut Demon Brute with curved tusks, spiked pauldrons & colossal warhammer
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.76, 1), ironMat);
    torso.scale.set(1.12, 1.18, 0.86);
    torso.position.y = 1.28;
    torso.castShadow = true;
    body.add(torso);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), skinMat);
    head.position.set(0, 2.02, 0.16);
    body.add(head);

    body.add(
      makeCurvedHorn(
        [
          [-0.6, 1.72, 0],
          [-0.95, 1.98, 0.1],
          [-0.98, 2.38, 0.18],
        ],
        0.12,
        boneMat
      )
    );
    body.add(
      makeCurvedHorn(
        [
          [0.6, 1.72, 0],
          [0.95, 1.98, 0.1],
          [0.98, 2.38, 0.18],
        ],
        0.12,
        boneMat
      )
    );

    const maul = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 1.38), ironMat);
    maul.position.set(0.82, 1.08, 0.6);
    body.add(maul);
    const maulCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), eyeMat);
    maulCore.position.set(0.82, 1.08, 1.22);
    body.add(maulCore);

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.74, 0.38), ironMat);
    lLeg.position.set(-0.34, 0.37, 0);
    body.add(lLeg);
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.74, 0.38), ironMat);
    rLeg.position.set(0.34, 0.37, 0);
    body.add(rLeg);
  }

  // Glowing eyes for crisp dark-scene silhouette readability
  const eyeGeo = new THREE.SphereGeometry(0.058, 6, 6);
  const eyeY = archetype === 'swarmer' ? 1.2 : archetype === 'juggernaut' ? 2.04 : 1.68;
  const eyeZ = archetype === 'swarmer' ? 0.44 : 0.27;
  const le = new THREE.Mesh(eyeGeo, eyeMat);
  le.position.set(-0.095, eyeY, eyeZ);
  body.add(le);
  const re = new THREE.Mesh(eyeGeo, eyeMat);
  re.position.set(0.095, eyeY, eyeZ);
  body.add(re);

  if (isElite) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.14, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffcc44,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    root.add(ring);
  }

  return { root, body, flashMats };
}

/**
 * Builds 4 unmistakably unique towering PoE2/Diablo II Act Bosses:
 * - Andariel (4 curved arachnid dorsal venom claws + demoness crown)
 * - Duriel (segmented scarab carapace + twin glacial scythe blades)
 * - Mephisto (levitating skeletal lich over swirling emerald soul vortex)
 * - Diablo (curved obsidian horns, molten rib-chest, dorsal lava spines, whipping tail)
 */
export function buildBossModel(
  boss: BossDefinition,
  shadowTex: THREE.CanvasTexture
): { root: THREE.Group; body: THREE.Group; flashMats: THREE.MeshStandardMaterial[] } {
  const root = new THREE.Group();
  addContactShadow(root, shadowTex, 2.45);

  const body = new THREE.Group();
  body.scale.setScalar(boss.scale);
  root.add(body);

  const mainMat = makeMat({
    color: boss.primaryColor,
    roughness: 0.4,
    metalness: 0.42,
  });
  const chitinMat = makeMat({
    color: 0x221b1e,
    roughness: 0.24,
    metalness: 0.78,
  });
  const boneMat = makeMat({
    color: 0xd6ccb8,
    roughness: 0.45,
    metalness: 0.2,
  });
  const glowMat = makeMat({
    color: boss.emissiveColor,
    emissive: boss.emissiveColor,
    emissiveIntensity: 1.85,
    roughness: 0.18,
  });
  const flashMats = [mainMat, chitinMat, boneMat];

  if (boss.id === 'boss_mephisto') {
    // Mephisto: Levitating Lord of Hatred above swirling soul-vortex tail
    const vortex = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 1.65, 12, 1, true),
      makeMat({
        color: boss.emissiveColor,
        emissive: boss.emissiveColor,
        emissiveIntensity: 1.3,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    vortex.rotation.x = Math.PI;
    vortex.position.y = 0.88;
    body.add(vortex);

    // Skeletal ribcage torso
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.35, 8), boneMat);
    spine.position.y = 1.95;
    body.add(spine);
    for (let r = 0; r < 4; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.56 - r * 0.06, 0.06, 6, 14), boneMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.y = 2.35 - r * 0.24;
      body.add(rib);
    }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glowMat);
    core.position.set(0, 2.05, 0.22);
    body.add(core);
  } else if (boss.id === 'boss_duriel') {
    // Duriel: Hulking segmented maggot-beetle carapace with 4 armored legs
    for (const side of [-1, 1]) {
      for (const zOff of [-0.45, 0.35]) {
        const leg = makeCurvedHorn(
          [
            [side * 0.5, 0.85, zOff],
            [side * 1.15, 0.72, zOff + 0.1],
            [side * 1.25, 0.04, zOff + 0.22],
          ],
          0.16,
          chitinMat
        );
        body.add(leg);
      }
    }
    const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.88, 12, 10), mainMat);
    abdomen.scale.set(1.08, 0.9, 1.42);
    abdomen.position.set(0, 1.12, -0.45);
    abdomen.castShadow = true;
    body.add(abdomen);

    const thorax = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 1), chitinMat);
    thorax.position.set(0, 1.75, 0.22);
    thorax.castShadow = true;
    body.add(thorax);

    const frostCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glowMat);
    frostCore.position.set(0, 1.78, 0.82);
    body.add(frostCore);
  } else {
    // Andariel & Diablo: Towering biped Prime Evil anatomy
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 1.05, 8), chitinMat);
    legL.position.set(-0.4, 0.52, 0);
    legL.castShadow = true;
    body.add(legL);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 1.05, 8), chitinMat);
    legR.position.set(0.4, 0.52, 0);
    legR.castShadow = true;
    body.add(legR);

    const torsoPts = [
      new THREE.Vector2(0.42, -0.58),
      new THREE.Vector2(0.55, -0.15),
      new THREE.Vector2(0.82, 0.35),
      new THREE.Vector2(0.68, 0.65),
      new THREE.Vector2(0.36, 0.78),
    ];
    const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 10), mainMat);
    torso.scale.set(1.06, 1.0, 0.82);
    torso.position.y = 1.62;
    torso.castShadow = true;
    body.add(torso);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), glowMat);
    core.position.set(0, 1.72, 0.62);
    body.add(core);
  }

  // Sculpted Skull / Demon Head + Sweeping Curved Horns
  const headY = boss.id === 'boss_mephisto' ? 2.82 : 2.66;
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), boss.id === 'boss_mephisto' ? boneMat : mainMat);
  head.position.set(0, headY, 0.2);
  body.add(head);

  for (const sx of [-0.14, 0.14]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), glowMat);
    eye.position.set(sx, headY + 0.04, 0.55);
    body.add(eye);
  }

  for (const side of [-1, 1]) {
    body.add(
      makeCurvedHorn(
        [
          [side * 0.32, headY + 0.18, 0.15],
          [side * 0.78, headY + 0.58, -0.05],
          [side * 0.68, headY + 1.05, 0.25],
        ],
        0.13,
        chitinMat
      )
    );
  }

  // Iconic Dorsal Spines / Spider-Claws / Infernal Tail
  if (boss.id === 'boss_andariel') {
    // 4 curved venomous spider limbs bursting from back
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        body.add(
          makeCurvedHorn(
            [
              [side * 0.42, 2.05 - k * 0.36, -0.35],
              [side * (1.45 + k * 0.25), 2.75 - k * 0.45, -0.55],
              [side * (1.75 + k * 0.15), 1.65 - k * 0.4, 0.35],
            ],
            0.1,
            k === 0 ? glowMat : chitinMat
          )
        );
      }
    }
  } else if (boss.id === 'boss_diablo') {
    // Dorsal obsidian lava ridge + whipping demon tail
    for (let i = 0; i < 4; i++) {
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.95 - i * 0.12, 5), glowMat);
      spine.position.set(0, 2.5 - i * 0.36, -0.62);
      spine.rotation.x = -0.85;
      body.add(spine);
    }
    body.add(
      makeCurvedHorn(
        [
          [0, 1.0, -0.55],
          [0.35, 0.65, -1.45],
          [-0.45, 0.95, -2.15],
          [0.1, 1.35, -2.55],
        ],
        0.16,
        mainMat
      )
    );
  } else {
    // Curved shoulder claws for Duriel / Mephisto
    for (const side of [-1, 1]) {
      body.add(
        makeCurvedHorn(
          [
            [side * 0.72, 2.15, -0.25],
            [side * 1.25, 2.55, -0.45],
            [side * 1.38, 2.95, -0.1],
          ],
          0.11,
          chitinMat
        )
      );
    }
  }

  // Twin Arms with Sculpted Claws / Scythes
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 1.22, 8), mainMat);
    arm.position.set(side * 1.04, 1.68, 0.26);
    arm.rotation.x = -0.58;
    arm.rotation.z = side * 0.16;
    body.add(arm);

    const claw = makeScytheBlade(boss.id === 'boss_duriel' ? glowMat : chitinMat);
    claw.position.set(side * 1.15, 1.25, 0.72);
    claw.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    claw.rotation.x = 0.5;
    body.add(claw);
  }

  // Boss Presence Ground Ring
  const bossRing = new THREE.Mesh(
    new THREE.RingGeometry(1.85, 2.18, 36),
    new THREE.MeshBasicMaterial({
      color: boss.emissiveColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    })
  );
  bossRing.rotation.x = -Math.PI / 2;
  bossRing.position.y = 0.04;
  root.add(bossRing);

  return { root, body, flashMats };
}

export function buildAlliedSkeletonModel(shadowTex: THREE.CanvasTexture): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, shadowTex, 0.7);

  const boneMat = makeMat({ color: 0xe0d9c8, roughness: 0.42, metalness: 0.22 });
  const ironMat = makeMat({ color: 0x3b4048, roughness: 0.3, metalness: 0.82 });
  const glowMat = makeMat({
    color: 0x4ef588,
    emissive: 0x35e06d,
    emissiveIntensity: 1.6,
    roughness: 0.18,
  });

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.76, 7), boneMat);
  spine.position.y = 0.94;
  root.add(spine);

  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), ironMat);
  pauldronL.position.set(-0.28, 1.26, 0);
  root.add(pauldronL);
  const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), ironMat);
  pauldronR.position.set(0.28, 1.26, 0);
  root.add(pauldronR);

  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), boneMat);
  head.position.y = 1.48;
  root.add(head);

  const shield = makeKiteShield(ironMat);
  shield.scale.setScalar(0.65);
  shield.rotation.y = Math.PI / 2;
  shield.position.set(-0.34, 0.95, 0.24);
  root.add(shield);

  const blade = makeBeveledAxeBlade(0.75, glowMat);
  blade.rotation.y = Math.PI / 2;
  blade.position.set(0.36, 0.98, 0.45);
  root.add(blade);

  const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.58, 6), boneMat);
  lLeg.position.set(-0.14, 0.29, 0);
  root.add(lLeg);
  const rLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.58, 6), boneMat);
  rLeg.position.set(0.14, 0.29, 0);
  root.add(rLeg);

  return root;
}

/**
 * Builds Barbarian's summoned Ancestral War Totem (glowing carved monolith).
 */
export function buildAncestralTotem(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = makeMat({ color: 0x453b36, roughness: 0.8, metalness: 0.2 });
  const goldMat = makeMat({
    color: 0xffb83d,
    emissive: 0xff7b1a,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.35, 8), stoneMat);
  base.position.y = 0.175;
  g.add(base);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 2.2, 6), stoneMat);
  pillar.position.y = 1.35;
  pillar.castShadow = true;
  g.add(pillar);

  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), goldMat);
  crown.position.y = 2.75;
  g.add(crown);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 16), goldMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.85;
  g.add(ring);

  return g;
}

/**
 * Builds the iconic Diablo II Sanctuary Campfire (stone hearth ring, crossed logs, layered flickering flames).
 */
export function buildSanctuaryBonfire(): { group: THREE.Group; flame: THREE.Object3D } {
  const group = new THREE.Group();
  const stoneMat = makeMat({ color: 0x3b3532, roughness: 0.9, metalness: 0.06 });
  const woodMat = makeMat({ color: 0x2e1a10, roughness: 0.94, metalness: 0.02 });
  const coalMat = makeMat({
    color: 0xcc3300,
    emissive: 0xff3b08,
    emissiveIntensity: 1.9,
    roughness: 0.7,
  });

  const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, 0.2, 12), coalMat);
  coals.position.y = 0.1;
  group.add(coals);

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 0), stoneMat);
    stone.scale.set(1.18, 0.65, 1.0);
    stone.position.set(Math.cos(a) * 1.24, 0.19, Math.sin(a) * 1.24);
    group.add(stone);
  }

  for (let i = 0; i < 5; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.85, 7), woodMat);
    log.rotation.z = Math.PI / 2 - 0.28;
    log.rotation.y = (i / 5) * Math.PI;
    log.position.y = 0.34;
    group.add(log);
  }

  // Volumetric animated GLSL bonfire flames (replaces flat cone geometry)
  const flame = createVolumetricFlameMesh(1.95, 2.55, 0xff5a18, 0xfff2a8);
  flame.position.y = 0.2;
  group.add(flame);

  return { group, flame };
}

/**
 * Builds a forged Iron Gothic Fire Brazier (Lathe bowl + ember bed + GLSL volumetric flame).
 */
export function buildIronBrazier(flameHex = 0xff621a): { group: THREE.Group; flame: THREE.Object3D } {
  const group = new THREE.Group();
  const ironMat = makeMat({ color: 0x262528, roughness: 0.35, metalness: 0.85 });
  const emberMat = makeMat({
    color: flameHex,
    emissive: flameHex,
    emissiveIntensity: 2.2,
    roughness: 0.6,
  });

  // Sculpted Lathe pedestal & fire bowl
  const bowlPts = [
    new THREE.Vector2(0.55, 0),
    new THREE.Vector2(0.32, 0.25),
    new THREE.Vector2(0.22, 1.15),
    new THREE.Vector2(0.68, 1.48),
    new THREE.Vector2(0.76, 1.72),
    new THREE.Vector2(0.62, 1.72),
    new THREE.Vector2(0.45, 1.48),
  ];
  const stand = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 10), ironMat);
  stand.castShadow = true;
  group.add(stand);

  // Glowing coal bed inside the brazier bowl
  const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.38, 0.16, 10), emberMat);
  emberBed.position.y = 1.6;
  group.add(emberBed);

  // Volumetric animated GLSL flame tongues
  const coreHex = flameHex === 0x52c4ff ? 0xe0f8ff : flameHex === 0x54e879 ? 0xd9ffe4 : flameHex === 0xa65eff ? 0xf0dbff : 0xfff0a8;
  const flame = createVolumetricFlameMesh(1.28, 1.72, flameHex, coreHex);
  flame.position.y = 1.56;
  group.add(flame);

  return { group, flame };
}

/**
 * Builds a gnarled dark-fantasy dead tree using branching TubeGeometry splines.
 */
export function buildGnarledTree(biome: 'monastery' | 'desert' | 'swamp' | 'hell'): THREE.Group {
  const g = new THREE.Group();
  const barkColors = {
    monastery: 0x2f2724,
    desert: 0x5c4632,
    swamp: 0x253324,
    hell: 0x211414,
  };
  const barkMat = makeMat({ color: barkColors[biome], roughness: 0.94, metalness: 0.04 });

  const trunk = makeCurvedHorn(
    [
      [0, 0, 0],
      [0.25, 1.8, 0.15],
      [-0.2, 3.6, -0.1],
      [0.35, 5.2, 0.25],
    ],
    0.42,
    barkMat
  );
  g.add(trunk);

  const branches: [number, number, number][][] = [
    [
      [0.12, 2.5, 0.06],
      [1.2, 3.4, 0.65],
      [2.1, 4.4, 0.95],
    ],
    [
      [-0.1, 3.1, -0.05],
      [-1.3, 4.0, 0.4],
      [-2.0, 4.9, 0.7],
    ],
    [
      [-0.08, 3.6, -0.1],
      [0.3, 4.7, -1.2],
      [0.5, 5.6, -1.9],
    ],
  ];
  for (const b of branches) {
    g.add(makeCurvedHorn(b, 0.18, barkMat));
  }
  return g;
}

/**
 * Builds an Ancient Stone Sarcophagus / Ruined Crypt Tomb.
 */
export function buildStoneSarcophagus(biome: 'monastery' | 'desert' | 'swamp' | 'hell'): THREE.Group {
  const g = new THREE.Group();
  const stoneTex = getChiseledStoneTextures();
  const col = biome === 'desert' ? 0x9c7e52 : biome === 'hell' ? 0x3b2626 : 0x56504e;
  const stoneMat = makeMat({
    color: col,
    map: stoneTex.map,
    bumpMap: stoneTex.bump,
    bumpScale: 0.14,
    roughness: 0.86,
    metalness: 0.08,
  });
  const trimMat = makeMat({ color: 0x292524, roughness: 0.5, metalness: 0.55 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.32, 1.65), trimMat);
  plinth.position.y = 0.16;
  g.add(plinth);

  const casket = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 1.22), stoneMat);
  casket.position.y = 0.7;
  casket.castShadow = true;
  g.add(casket);

  // Slightly ajar stone lid for Gothic storytelling
  const lid = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.22, 1.32), stoneMat);
  lid.position.set(0.18, 1.18, 0.12);
  lid.rotation.y = 0.12;
  lid.castShadow = true;
  g.add(lid);

  return g;
}

/**
 * Builds a cluster of weathered wooden barrels & crates (SimReady / Diablo camp props).
 */
export function buildBarrelCluster(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = makeMat({ color: 0x4f3522, roughness: 0.9, metalness: 0.04 });
  const bandMat = makeMat({ color: 0x2b2d30, roughness: 0.38, metalness: 0.84 });

  const barrelPts = [
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.42, 0.45),
    new THREE.Vector2(0.32, 0.92),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelPts, 10);

  const offsets = [
    [0, 0, 0],
    [0.85, 0, 0.28],
    [0.36, 0, -0.78],
  ];
  for (const [ox, oy, oz] of offsets) {
    const b = new THREE.Mesh(barrelGeo, woodMat);
    b.position.set(ox, oy, oz);
    b.castShadow = true;
    g.add(b);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.03, 6, 12), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(ox, 0.45, oz);
    g.add(band);
  }
  return g;
}

/**
 * Builds sculpted Gothic Pointed Cathedral Ruin Arch / Obelisk Landmark (ExtrudeGeometry arch + chiseled stone PBR).
 */
export function buildGothicLandmark(
  biome: 'monastery' | 'desert' | 'swamp' | 'hell',
  tall = true
): THREE.Group {
  const g = new THREE.Group();
  const stoneTex = getChiseledStoneTextures();
  const stoneColors = {
    monastery: 0x5c5350,
    desert: 0xa88a5e,
    swamp: 0x455946,
    hell: 0x3b2524,
  };
  const accentColors = {
    monastery: 0xd9612b,
    desert: 0x52c4ff,
    swamp: 0x4be073,
    hell: 0xff451a,
  };

  const stoneMat = makeMat({
    color: stoneColors[biome],
    map: stoneTex.map,
    bumpMap: stoneTex.bump,
    bumpScale: 0.16,
    roughness: 0.84,
    metalness: 0.08,
  });
  const trimMat = makeMat({ color: 0x272324, roughness: 0.42, metalness: 0.68 });
  const runeMat = makeMat({
    color: accentColors[biome],
    emissive: accentColors[biome],
    emissiveIntensity: 1.7,
    roughness: 0.22,
  });

  if (tall) {
    // Pointed Gothic Cathedral Arch via ExtrudeGeometry with inner pointed cutout
    const outer = new THREE.Shape();
    outer.moveTo(-3.2, 0);
    outer.lineTo(-3.2, 6.2);
    outer.quadraticCurveTo(-2.6, 8.6, 0, 9.6);
    outer.quadraticCurveTo(2.6, 8.6, 3.2, 6.2);
    outer.lineTo(3.2, 0);
    outer.lineTo(1.85, 0);
    outer.lineTo(1.85, 5.5);
    outer.quadraticCurveTo(1.5, 7.1, 0, 7.9);
    outer.quadraticCurveTo(-1.5, 7.1, -1.85, 5.5);
    outer.lineTo(-1.85, 0);
    outer.closePath();

    const archGeo = new THREE.ExtrudeGeometry(outer, {
      depth: 1.15,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 2,
    });
    archGeo.translate(0, 0, -0.575);
    const archMesh = new THREE.Mesh(archGeo, stoneMat);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    g.add(archMesh);

    // Fluted side buttress pedestals
    for (const side of [-1, 1]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.9, 1.85), trimMat);
      ped.position.set(side * 2.55, 0.45, 0);
      g.add(ped);
    }

    // Glowing Cathedral Keystone & Hanging Iron Chain
    const sigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), runeMat);
    sigil.position.set(0, 8.65, 0.72);
    g.add(sigil);

    const chain = makeCurvedHorn(
      [
        [0, 7.8, 0],
        [0.08, 6.4, 0.05],
        [-0.06, 5.1, -0.04],
      ],
      0.06,
      trimMat
    );
    g.add(chain);
  } else {
    // Ancient Sculpted Runic Obelisk
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 1.9), trimMat);
    plinth.position.y = 0.31;
    g.add(plinth);

    const shaftPts = [
      new THREE.Vector2(0.72, 0.6),
      new THREE.Vector2(0.56, 2.2),
      new THREE.Vector2(0.46, 4.4),
      new THREE.Vector2(0.18, 5.1),
    ];
    const shaft = new THREE.Mesh(new THREE.LatheGeometry(shaftPts, 6), stoneMat);
    shaft.castShadow = true;
    g.add(shaft);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), runeMat);
    crystal.position.y = 5.65;
    g.add(crystal);
  }

  return g;
}

/**
 * Builds a glowing Diablo II Town Waypoint / Rift Portal Pad.
 */
export function buildPortalPad(
  runeTex: THREE.CanvasTexture,
  colorHex: number
): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(
    new THREE.CylinderGeometry(2.25, 2.65, 0.38, 12),
    makeMat({ color: 0x353136, roughness: 0.72, metalness: 0.28 })
  );
  stone.position.y = 0.19;
  g.add(stone);

  const runePlane = new THREE.Mesh(
    new THREE.CircleGeometry(2.05, 24),
    new THREE.MeshBasicMaterial({
      map: runeTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  runePlane.rotation.x = -Math.PI / 2;
  runePlane.position.y = 0.4;
  g.add(runePlane);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.25, 1.55, 4.5, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  beam.position.y = 2.45;
  g.add(beam);

  return g;
}

/**
 * Builds a vertical glowing Loot Pillar on the battlefield (color-coded by Diablo II rarity).
 */
export function buildLootDropMesh(beamHex: number, isHighTier: boolean): THREE.Group {
  const g = new THREE.Group();

  const chest = new THREE.Mesh(
    new THREE.OctahedronGeometry(isHighTier ? 0.38 : 0.26, 0),
    makeMat({
      color: beamHex,
      emissive: beamHex,
      emissiveIntensity: isHighTier ? 1.8 : 0.95,
      roughness: 0.18,
      metalness: 0.85,
    })
  );
  chest.position.y = 0.46;
  g.add(chest);

  const beamH = isHighTier ? 5.8 : 2.8;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.24, beamH, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: beamHex,
      transparent: true,
      opacity: isHighTier ? 0.65 : 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  beam.position.y = beamH / 2 + 0.1;
  g.add(beam);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.58, 18),
    new THREE.MeshBasicMaterial({
      color: beamHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);

  return g;
}
