import * as THREE from 'three';
import {
  DARK_ABYSS_BRIDGES,
  DARK_ABYSS_LANDMARKS,
  DARK_ABYSS_ZONES,
  type DarkAbyssZoneDef,
} from './darkAbyssData';

export interface DarkAbyssBonfireNode {
  id: string;
  name: string;
  x: number;
  z: number;
  lit: boolean;
  flameMesh: THREE.Mesh;
  light?: THREE.PointLight;
}

export interface DarkAbyssChestNode {
  id: string;
  name: string;
  x: number;
  z: number;
  opened: boolean;
  lidGroup: THREE.Group;
  glowMesh: THREE.Mesh;
}

export interface DarkAbyssWorldHandle {
  group: THREE.Group;
  bonfires: DarkAbyssBonfireNode[];
  chests: DarkAbyssChestNode[];
  update: (tSec: number, dt: number) => void;
  dispose: () => void;
}

interface AbyssTextureBundle {
  flagstoneColor: THREE.CanvasTexture;
  flagstoneBump: THREE.CanvasTexture;
  flagstoneRough: THREE.CanvasTexture;
  masonryColor: THREE.CanvasTexture;
  masonryBump: THREE.CanvasTexture;
  clockworkAltar: THREE.CanvasTexture;
  abyssMotherSeal: THREE.CanvasTexture;
  sanctuaryCrimsonRing: THREE.CanvasTexture;
  genericRunicSeal: THREE.CanvasTexture;
  bannerTex: THREE.CanvasTexture;
  all: THREE.Texture[];
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  maxAniso: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-detail procedural Gothic stone, carved masonry, banner, and Boss altar PBR textures
 * matching the weathered dark ash-slate & warm ember palette of Reference Images 1-4.
 */
function createDarkAbyssTextureBundle(maxAniso: number): AbyssTextureBundle {
  const rand = seededNoise(918273);
  const all: THREE.Texture[] = [];

  // 1. High-Detail Weathered Gothic Flagstone (1024x1024 Albedo + Bump + Roughness)
  const [fc, fctx] = makeCanvas(1024);
  const [fb, fbctx] = makeCanvas(1024);
  const [fr, frctx] = makeCanvas(1024);

  fctx.fillStyle = '#121014';
  fctx.fillRect(0, 0, 1024, 1024);
  fbctx.fillStyle = '#0e0e0e';
  fbctx.fillRect(0, 0, 1024, 1024);
  frctx.fillStyle = '#e0e0e0';
  frctx.fillRect(0, 0, 1024, 1024);

  const rows = 12;
  const rowH = 1024 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 6 + (r % 2);
    const colW = 1024 / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + 4;
      const y = r * rowH + 4;
      const w = colW - 8;
      const h = rowH - 8;
      const baseLum = 40 + Math.floor(rand() * 28);
      const warmTint = Math.floor(rand() * 10) - 3;
      const coolTint = Math.floor(rand() * 8) - 2;

      // Rich stone slab gradient (top-left worn highlight -> bottom-right shadowed chisel edge)
      const slabGrad = fctx.createLinearGradient(x, y, x + w, y + h);
      slabGrad.addColorStop(0, `rgb(${baseLum + warmTint + 10}, ${baseLum + 8}, ${baseLum + coolTint + 11})`);
      slabGrad.addColorStop(0.55, `rgb(${baseLum + warmTint + 2}, ${baseLum + 1}, ${baseLum + coolTint + 4})`);
      slabGrad.addColorStop(1, `rgb(${Math.max(16, baseLum - 9)}, ${Math.max(14, baseLum - 10)}, ${Math.max(18, baseLum - 7)})`);
      fctx.fillStyle = slabGrad;
      fctx.fillRect(x, y, w, h);

      // Crisp chiseled stone top-left rim light & bottom-right bevel shadow
      fctx.strokeStyle = `rgba(176, 168, 162, ${0.18 + rand() * 0.14})`;
      fctx.lineWidth = 2;
      fctx.beginPath();
      fctx.moveTo(x + 2, y + h - 2);
      fctx.lineTo(x + 2, y + 2);
      fctx.lineTo(x + w - 2, y + 2);
      fctx.stroke();

      fctx.strokeStyle = 'rgba(8, 7, 10, 0.72)';
      fctx.lineWidth = 2.5;
      fctx.beginPath();
      fctx.moveTo(x + w - 2, y + 2);
      fctx.lineTo(x + w - 2, y + h - 2);
      fctx.lineTo(x + 2, y + h - 2);
      fctx.stroke();

      // Occasional carved gothic inner border trim on accent flagstones
      if (rand() < 0.24) {
        fctx.strokeStyle = 'rgba(20, 18, 22, 0.45)';
        fctx.lineWidth = 1.5;
        fctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
        fbctx.strokeStyle = '#484848';
        fbctx.lineWidth = 2;
        fbctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
      }

      // Bump height per stone slab + beveled edges
      const bVal = 152 + Math.floor(rand() * 72);
      fbctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      fbctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      fbctx.strokeStyle = '#2c2c2c';
      fbctx.lineWidth = 4;
      fbctx.strokeRect(x, y, w, h);

      // Roughness variation (slightly burnished slate centers vs gritty rough mortar)
      const rVal = 132 + Math.floor(rand() * 74);
      frctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      frctx.fillRect(x + 2, y + 2, w - 4, h - 4);

      // Branching weathered fracture cracks across flagstones
      if (rand() < 0.48) {
        const sx = x + rand() * w;
        const sy = y + rand() * h;
        const mx = x + rand() * w;
        const my = y + rand() * h;
        const ex = x + rand() * w;
        const ey = y + rand() * h;
        fctx.strokeStyle = 'rgba(9, 8, 12, 0.78)';
        fctx.lineWidth = 1.6;
        fctx.beginPath();
        fctx.moveTo(sx, sy);
        fctx.lineTo(mx, my);
        fctx.lineTo(ex, ey);
        fctx.stroke();

        // Subtle warm volcanic ash settled inside some cracks
        if (rand() < 0.3) {
          fctx.strokeStyle = 'rgba(130, 56, 22, 0.28)';
          fctx.lineWidth = 3.2;
          fctx.stroke();
        }

        fbctx.strokeStyle = '#141414';
        fbctx.lineWidth = 2.4;
        fbctx.beginPath();
        fbctx.moveTo(sx, sy);
        fbctx.lineTo(mx, my);
        fbctx.lineTo(ex, ey);
        fbctx.stroke();
      }
    }
  }
  // Subtle soot patches & dried ember dust washes across floor
  for (let i = 0; i < 42; i++) {
    const px = rand() * 1024;
    const py = rand() * 1024;
    const rad = 28 + rand() * 68;
    const g = fctx.createRadialGradient(px, py, 2, px, py, rad);
    if (rand() < 0.35) {
      g.addColorStop(0, 'rgba(95, 42, 18, 0.14)');
      g.addColorStop(1, 'rgba(95, 42, 18, 0)');
    } else {
      g.addColorStop(0, 'rgba(6, 5, 8, 0.28)');
      g.addColorStop(1, 'rgba(6, 5, 8, 0)');
    }
    fctx.fillStyle = g;
    fctx.beginPath();
    fctx.arc(px, py, rad, 0, Math.PI * 2);
    fctx.fill();
  }
  // Fine stone chisel grit & mineral flecks
  for (let i = 0; i < 11000; i++) {
    const px = rand() * 1024;
    const py = rand() * 1024;
    const v = rand() < 0.5 ? 245 : 8;
    fctx.fillStyle = `rgba(${v},${v},${v},${0.03 + rand() * 0.055})`;
    fctx.fillRect(px, py, 2, 2);
    fbctx.fillStyle = `rgba(${v},${v},${v},0.09)`;
    fbctx.fillRect(px, py, 2, 2);
  }

  const flagstoneColor = finalizeTexture(fc, 1, 1, true, maxAniso);
  const flagstoneBump = finalizeTexture(fb, 1, 1, false, maxAniso);
  const flagstoneRough = finalizeTexture(fr, 1, 1, false, maxAniso);
  all.push(flagstoneColor, flagstoneBump, flagstoneRough);

  // 2. High-Detail Gothic Cathedral Ashlar Masonry (1024x1024 Walls / Buttresses / Bridge Piers)
  const [mc, mctx] = makeCanvas(1024);
  const [mb, mbctx] = makeCanvas(1024);
  mctx.fillStyle = '#111014';
  mctx.fillRect(0, 0, 1024, 1024);
  mbctx.fillStyle = '#121212';
  mbctx.fillRect(0, 0, 1024, 1024);
  for (let r = 0; r < 16; r++) {
    const h = 1024 / 16;
    const cols = 6;
    const w = 1024 / cols;
    const off = (r % 2) * (w * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * w + off + 3;
      const by = r * h + 3;
      const bw = w - 6;
      const bh = h - 6;
      const lum = 36 + Math.floor(rand() * 26);
      const grad = mctx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, `rgb(${lum + 9}, ${lum + 6}, ${lum + 8})`);
      grad.addColorStop(1, `rgb(${Math.max(14, lum - 6)}, ${Math.max(12, lum - 7)}, ${Math.max(15, lum - 5)})`);
      mctx.fillStyle = grad;
      mctx.fillRect(bx, by, bw, bh);
      mctx.strokeStyle = 'rgba(180, 170, 165, 0.14)';
      mctx.lineWidth = 1.5;
      mctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

      const bv = 148 + Math.floor(rand() * 76);
      mbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      mbctx.fillRect(bx, by, bw, bh);
    }
  }
  // Vertical soot, rain streaks & underlit lava scorch
  for (let i = 0; i < 95; i++) {
    const sx = rand() * 1024;
    const grad = mctx.createLinearGradient(sx, 0, sx, 1024);
    grad.addColorStop(0, 'rgba(6,6,8,0.42)');
    grad.addColorStop(0.55, 'rgba(8,8,10,0.08)');
    grad.addColorStop(1, 'rgba(62,22,8,0.28)');
    mctx.fillStyle = grad;
    mctx.fillRect(sx, 0, 5 + rand() * 14, 1024);
  }
  const masonryColor = finalizeTexture(mc, 2, 2, true, maxAniso);
  const masonryBump = finalizeTexture(mb, 2, 2, false, maxAniso);
  all.push(masonryColor, masonryBump);

  // 3. Boss I — Clockwork Molten Rune Altar Decal (Reference Image 2)
  const [cc, cctx] = makeCanvas(512);
  cctx.clearRect(0, 0, 512, 512);
  const cx = 256;
  const cy = 256;
  // Carved concentric stone rings
  const ringRadii = [242, 224, 186, 148, 108, 68, 36];
  ringRadii.forEach((r, idx) => {
    cctx.beginPath();
    cctx.arc(cx, cy, r, 0, Math.PI * 2);
    cctx.strokeStyle = idx >= 4 ? '#ff7c24' : 'rgba(20, 17, 16, 0.92)';
    cctx.lineWidth = idx >= 4 ? 5 : 4;
    cctx.stroke();
    if (idx < 4) {
      cctx.beginPath();
      cctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
      cctx.strokeStyle = 'rgba(152, 140, 128, 0.38)';
      cctx.lineWidth = 2;
      cctx.stroke();
    }
  });
  // Radial mechanical clockwork spokes & notches
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    cctx.strokeStyle = i % 2 === 0 ? 'rgba(18, 16, 15, 0.95)' : 'rgba(255, 126, 36, 0.55)';
    cctx.lineWidth = i % 2 === 0 ? 4 : 2;
    cctx.beginPath();
    cctx.moveTo(cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
    cctx.lineTo(cx + Math.cos(a) * 240, cy + Math.sin(a) * 240);
    cctx.stroke();
  }
  // Glowing molten orange center ring & core (matching Image 2 center)
  const moltenGrad = cctx.createRadialGradient(cx, cy, 8, cx, cy, 96);
  moltenGrad.addColorStop(0, 'rgba(255, 225, 140, 0.96)');
  moltenGrad.addColorStop(0.35, 'rgba(255, 118, 28, 0.85)');
  moltenGrad.addColorStop(0.75, 'rgba(255, 68, 12, 0.25)');
  moltenGrad.addColorStop(1, 'rgba(255, 60, 10, 0)');
  cctx.fillStyle = moltenGrad;
  cctx.beginPath();
  cctx.arc(cx, cy, 96, 0, Math.PI * 2);
  cctx.fill();
  cctx.strokeStyle = '#ffbe55';
  cctx.lineWidth = 4;
  cctx.beginPath();
  cctx.arc(cx, cy, 52, 0, Math.PI * 2);
  cctx.stroke();
  const clockworkAltar = finalizeTexture(cc, 1, 1, true, maxAniso);
  clockworkAltar.wrapS = THREE.ClampToEdgeWrapping;
  clockworkAltar.wrapT = THREE.ClampToEdgeWrapping;
  all.push(clockworkAltar);

  // 4. Boss V — The Abyssal Mother Radial 8-Pointed Stone Compass Seal (Reference Image 3)
  const [ac, actx] = makeCanvas(512);
  actx.clearRect(0, 0, 512, 512);
  // Concentric runic stone bands
  [244, 218, 184, 152, 112, 74].forEach((r, idx) => {
    actx.beginPath();
    actx.arc(cx, cy, r, 0, Math.PI * 2);
    actx.strokeStyle = idx % 2 === 0 ? 'rgba(182, 174, 196, 0.45)' : 'rgba(22, 18, 28, 0.92)';
    actx.lineWidth = idx === 0 ? 7 : 4;
    actx.stroke();
  });
  // 16 radial gothic stone compass blades & rune ticks
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const inner = i % 2 === 0 ? 40 : 112;
    const outer = i % 2 === 0 ? 242 : 218;
    actx.strokeStyle = 'rgba(176, 168, 188, 0.42)';
    actx.lineWidth = i % 2 === 0 ? 4 : 2;
    actx.beginPath();
    actx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    actx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    actx.stroke();

    // Pointed star triangle between rings (iconic Image 3 compass teeth)
    if (i % 2 === 0) {
      const aL = a - 0.11;
      const aR = a + 0.11;
      actx.fillStyle = 'rgba(155, 146, 168, 0.35)';
      actx.beginPath();
      actx.moveTo(cx + Math.cos(a) * 184, cy + Math.sin(a) * 184);
      actx.lineTo(cx + Math.cos(aL) * 142, cy + Math.sin(aL) * 142);
      actx.lineTo(cx + Math.cos(aR) * 142, cy + Math.sin(aR) * 142);
      actx.closePath();
      actx.fill();
    }
  }
  // Intense glowing violet-magenta vortex center + crimson veins (Image 3)
  const voidGrad = actx.createRadialGradient(cx, cy, 4, cx, cy, 118);
  voidGrad.addColorStop(0, 'rgba(255, 210, 255, 0.98)');
  voidGrad.addColorStop(0.24, 'rgba(218, 72, 255, 0.88)');
  voidGrad.addColorStop(0.55, 'rgba(145, 28, 215, 0.42)');
  voidGrad.addColorStop(1, 'rgba(90, 12, 130, 0)');
  actx.fillStyle = voidGrad;
  actx.beginPath();
  actx.arc(cx, cy, 118, 0, Math.PI * 2);
  actx.fill();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    actx.strokeStyle = 'rgba(235, 28, 52, 0.86)';
    actx.lineWidth = 4;
    actx.beginPath();
    actx.moveTo(cx, cy);
    actx.quadraticCurveTo(
      cx + Math.cos(a + 0.25) * 115,
      cy + Math.sin(a + 0.25) * 115,
      cx + Math.cos(a) * 236,
      cy + Math.sin(a) * 236
    );
    actx.stroke();
  }
  const abyssMotherSeal = finalizeTexture(ac, 1, 1, true, maxAniso);
  abyssMotherSeal.wrapS = THREE.ClampToEdgeWrapping;
  abyssMotherSeal.wrapT = THREE.ClampToEdgeWrapping;
  all.push(abyssMotherSeal);

  // 5. Boss VI — Glowing Double Concentric Crimson Summoning Circle (Reference Image 4)
  const [sc, sctx] = makeCanvas(512);
  sctx.clearRect(0, 0, 512, 512);
  const drawCrimsonRing = (radius: number, width: number, glow: number) => {
    sctx.save();
    sctx.shadowColor = '#ff2020';
    sctx.shadowBlur = glow;
    sctx.strokeStyle = '#ff543d';
    sctx.lineWidth = width;
    sctx.beginPath();
    sctx.arc(cx, cy, radius, 0, Math.PI * 2);
    sctx.stroke();
    sctx.restore();
  };
  drawCrimsonRing(218, 6, 26);
  drawCrimsonRing(170, 5, 20);
  drawCrimsonRing(118, 3, 14);
  // Radial glowing blood cracks & rune glyphs between rings
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    sctx.save();
    sctx.shadowColor = '#ff1c1c';
    sctx.shadowBlur = 12;
    sctx.strokeStyle = 'rgba(255, 76, 52, 0.88)';
    sctx.lineWidth = 3;
    sctx.beginPath();
    sctx.moveTo(cx + Math.cos(a) * 170, cy + Math.sin(a) * 170);
    sctx.lineTo(cx + Math.cos(a) * 246, cy + Math.sin(a) * 246);
    sctx.stroke();
    // Small rune diamond
    const rx = cx + Math.cos(a + Math.PI / 12) * 194;
    const ry = cy + Math.sin(a + Math.PI / 12) * 194;
    sctx.strokeRect(rx - 7, ry - 7, 14, 14);
    sctx.restore();
  }
  const redGlow = sctx.createRadialGradient(cx, cy, 40, cx, cy, 240);
  redGlow.addColorStop(0, 'rgba(255, 42, 32, 0.16)');
  redGlow.addColorStop(0.75, 'rgba(255, 36, 24, 0.24)');
  redGlow.addColorStop(1, 'rgba(255, 20, 12, 0)');
  sctx.fillStyle = redGlow;
  sctx.beginPath();
  sctx.arc(cx, cy, 240, 0, Math.PI * 2);
  sctx.fill();
  const sanctuaryCrimsonRing = finalizeTexture(sc, 1, 1, true, maxAniso);
  sanctuaryCrimsonRing.wrapS = THREE.ClampToEdgeWrapping;
  sanctuaryCrimsonRing.wrapT = THREE.ClampToEdgeWrapping;
  all.push(sanctuaryCrimsonRing);

  // 6. Generic Gothic Runic Medallion (White alpha so vertex/material tint adapts to each Hell!)
  const [gc, gctx] = makeCanvas(512);
  gctx.clearRect(0, 0, 512, 512);
  gctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  gctx.lineWidth = 5;
  gctx.beginPath();
  gctx.arc(cx, cy, 226, 0, Math.PI * 2);
  gctx.stroke();
  gctx.lineWidth = 3;
  gctx.beginPath();
  gctx.arc(cx, cy, 182, 0, Math.PI * 2);
  gctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    gctx.beginPath();
    gctx.moveTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
    gctx.lineTo(cx + Math.cos(a) * 226, cy + Math.sin(a) * 226);
    gctx.stroke();
  }
  const genGrad = gctx.createRadialGradient(cx, cy, 6, cx, cy, 140);
  genGrad.addColorStop(0, 'rgba(255,255,255,0.75)');
  genGrad.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  genGrad.addColorStop(1, 'rgba(255,255,255,0)');
  gctx.fillStyle = genGrad;
  gctx.beginPath();
  gctx.arc(cx, cy, 140, 0, Math.PI * 2);
  gctx.fill();
  const genericRunicSeal = finalizeTexture(gc, 1, 1, true, maxAniso);
  genericRunicSeal.wrapS = THREE.ClampToEdgeWrapping;
  genericRunicSeal.wrapT = THREE.ClampToEdgeWrapping;
  all.push(genericRunicSeal);

  // 7. Gothic Winged Sigil War Banner (Reference Image 2 right foreground)
  const [bc, bctx] = makeCanvas(256);
  bctx.fillStyle = '#171418';
  bctx.fillRect(0, 0, 256, 256);
  bctx.strokeStyle = '#9a7a42';
  bctx.lineWidth = 8;
  bctx.strokeRect(12, 12, 232, 232);
  // Stylized silver-gold wings & crimson ruby gem
  bctx.fillStyle = '#c8bca2';
  bctx.beginPath();
  bctx.moveTo(128, 124);
  bctx.lineTo(36, 54);
  bctx.lineTo(54, 132);
  bctx.lineTo(128, 166);
  bctx.lineTo(202, 132);
  bctx.lineTo(220, 54);
  bctx.closePath();
  bctx.fill();
  bctx.fillStyle = '#d6242c';
  bctx.beginPath();
  bctx.arc(128, 118, 18, 0, Math.PI * 2);
  bctx.fill();
  const bannerTex = finalizeTexture(bc, 1, 1, true, maxAniso);
  all.push(bannerTex);

  return {
    flagstoneColor,
    flagstoneBump,
    flagstoneRough,
    masonryColor,
    masonryBump,
    clockworkAltar,
    abyssMotherSeal,
    sanctuaryCrimsonRing,
    genericRunicSeal,
    bannerTex,
    all,
  };
}

/**
 * Animated GLSL molten lava chasm shader for the abyss floor at Y = -7.5.
 */
function createMoltenLavaShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p *= 2.05;
          amp *= 0.5;
        }
        return v;
      }
      void main() {
        vec2 p = vWorldPos.xz * 0.055;
        float flow1 = fbm(p + vec2(uTime * 0.07, -uTime * 0.05));
        float flow2 = fbm(p * 1.9 - vec2(uTime * 0.09, uTime * 0.06) + flow1 * 1.4);
        float cracks = smoothstep(0.46, 0.78, flow2);
        float hot = smoothstep(0.68, 0.9, flow2);

        vec3 crust = vec3(0.05, 0.03, 0.04);
        vec3 deepMagma = vec3(0.62, 0.11, 0.02);
        vec3 brightLava = vec3(1.0, 0.42, 0.05);
        vec3 whiteHot = vec3(1.0, 0.88, 0.46);

        vec3 col = mix(crust, deepMagma, smoothstep(0.32, 0.55, flow2));
        col = mix(col, brightLava, cracks);
        col = mix(col, whiteHot, hot * (0.78 + 0.22 * sin(uTime * 2.4 + flow1 * 6.0)));

        // Subtle distance atmospheric fade at extreme 4x expanded map border
        float dist = length(vWorldPos.xz);
        float rimFade = 1.0 - smoothstep(185.0, 265.0, dist);
        gl_FragColor = vec4(col * rimFade, 1.0);
      }
    `,
    side: THREE.FrontSide,
  });
}

/**
 * Animated GLSL molten Clockwork Sun Portal shader (Reference Image 2 centerpiece behind Boss I).
 */
function createClockworkSunShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float n1 = noise(p * 4.5 + vec2(uTime * 0.22, -uTime * 0.18));
        float n2 = noise(p * 11.0 - vec2(uTime * 0.35, uTime * 0.2));

        // Concentric solar clockwork rings & cracked lightning veins
        float ring1 = smoothstep(0.04, 0.0, abs(r - 0.88));
        float ring2 = smoothstep(0.035, 0.0, abs(r - 0.56));
        float ring3 = smoothstep(0.03, 0.0, abs(r - 0.28));
        float spokes = smoothstep(0.05, 0.0, abs(sin((ang + uTime * 0.06) * 6.0))) * step(0.28, r);
        float cracks = smoothstep(0.62, 0.72, n1 * 0.65 + n2 * 0.35);

        vec3 edgeCol = vec3(0.42, 0.08, 0.01);
        vec3 midCol = vec3(0.98, 0.42, 0.06);
        vec3 coreCol = vec3(1.0, 0.9, 0.56);

        float heat = (1.0 - r * 0.65) + cracks * 0.38;
        vec3 col = mix(edgeCol, midCol, clamp(heat, 0.0, 1.0));
        col = mix(col, coreCol, smoothstep(0.68, 1.15, heat));

        // Darken iron clockwork ribs silhouetted against the sun
        float iron = clamp((ring1 + ring2 * 0.85 + ring3 * 0.7 + spokes * 0.55), 0.0, 0.82);
        col = mix(col, vec3(0.16, 0.07, 0.04), iron * 0.72);
        col += vec3(1.0, 0.62, 0.2) * ring1 * 0.6;

        float alpha = smoothstep(1.0, 0.86, r);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

/**
 * Helper to create a catenary hanging iron chain between two 3D points.
 */
function buildHangingChain(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  sag: number,
  linkCount: number,
  linkGeo: THREE.BufferGeometry,
  ironMat: THREE.Material,
  parent: THREE.Group
) {
  const dummy = new THREE.Object3D();
  const inst = new THREE.InstancedMesh(linkGeo, ironMat, linkCount);
  for (let i = 0; i < linkCount; i++) {
    const t = i / Math.max(1, linkCount - 1);
    const pos = new THREE.Vector3().lerpVectors(p0, p1, t);
    pos.y -= Math.sin(t * Math.PI) * sag;
    const nextT = Math.min(1, t + 0.05);
    const nextPos = new THREE.Vector3().lerpVectors(p0, p1, nextT);
    nextPos.y -= Math.sin(nextT * Math.PI) * sag;
    dummy.position.copy(pos);
    dummy.lookAt(nextPos);
    dummy.rotateZ((i % 2) * (Math.PI * 0.5));
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);
}

/**
 * Helper to build a pointed-arch Gothic Cathedral Spire / Tower with buttresses.
 */
function buildGothicSpire(
  height: number,
  width: number,
  stoneMat: THREE.Material,
  darkMat: THREE.Material,
  accentColor: number | null,
  castShadow: boolean
): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), stoneMat);
  body.position.y = height * 0.5;
  body.castShadow = castShadow;
  body.receiveShadow = true;
  g.add(body);

  // Corner buttress ribs
  const ribW = width * 0.24;
  const ribH = height * 0.92;
  const offsets = [
    [-width * 0.48, -width * 0.48],
    [width * 0.48, -width * 0.48],
    [-width * 0.48, width * 0.48],
    [width * 0.48, width * 0.48],
  ];
  for (const [ox, oz] of offsets) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(ribW, ribH, ribW), darkMat);
    rib.position.set(ox, ribH * 0.5, oz);
    g.add(rib);
  }

  // Pointed gothic spire roof
  const spireH = height * 0.52;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(width * 0.72, spireH, 4), darkMat);
  roof.position.y = height + spireH * 0.5;
  roof.rotation.y = Math.PI * 0.25;
  g.add(roof);

  // Optional glowing lancet gothic window slit
  if (accentColor !== null) {
    const winMat = new THREE.MeshBasicMaterial({ color: accentColor });
    const win = new THREE.Mesh(new THREE.BoxGeometry(width * 0.22, height * 0.28, width * 1.04), winMat);
    win.position.y = height * 0.62;
    g.add(win);
  }

  return g;
}

/**
 * Helper to build a Gothic Iron Flame Brazier with flickering flame mesh.
 */
function buildIronBrazier(
  x: number,
  y: number,
  z: number,
  ironMat: THREE.Material,
  flameMat: THREE.Material,
  parent: THREE.Group,
  flamesOut: THREE.Mesh[]
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 1.05, 6), ironMat);
  ped.position.y = 0.52;
  g.add(ped);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.28, 0.42, 6), ironMat);
  bowl.position.y = 1.18;
  g.add(bowl);

  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.18, 6), flameMat);
  flame.position.y = 1.85;
  g.add(flame);
  flamesOut.push(flame);

  parent.add(g);
}

/**
 * Helper to scatter bone/skull clusters along gothic rims (Reference Images 2, 3, 4).
 */
function addBoneCluster(
  x: number,
  z: number,
  boneMat: THREE.Material,
  parent: THREE.Group,
  seed: number
) {
  const rand = seededNoise(seed);
  const g = new THREE.Group();
  g.position.set(x, 0.08, z);

  const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), boneMat);
  skull.position.set((rand() - 0.5) * 0.5, 0.16, (rand() - 0.5) * 0.5);
  skull.rotation.set(rand(), rand() * 3, rand());
  g.add(skull);

  for (let i = 0; i < 4; i++) {
    const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.72 + rand() * 0.45, 5), boneMat);
    bone.position.set((rand() - 0.5) * 1.2, 0.06, (rand() - 0.5) * 1.2);
    bone.rotation.set(Math.PI * 0.5, rand() * Math.PI, (rand() - 0.5) * 0.25);
    g.add(bone);
  }
  parent.add(g);
}

/**
 * Builds the complete 1:1 3D Dark Abyss 8-Hell Gothic Dungeon World
 * faithfully recreating Reference Image 1 (interconnected bridges & lava chasm),
 * Image 2 (Clockwork Sun + Gear Ring + Chaos Dragon Dais),
 * Image 3 (Abyssal Mother Radial Compass Plaza + Gothic Spires + Crimson Siphon Veins),
 * and Image 4 (Colossal Carved Stone Face Cathedral + Chains + Crimson Circle + Arcane Orbs).
 */
export function buildDarkAbyssWorld(
  maxAniso: number,
  isSoftwareGl: boolean
): DarkAbyssWorldHandle {
  const group = new THREE.Group();
  const castShadow = !isSoftwareGl;
  const textures = createDarkAbyssTextureBundle(maxAniso);

  const bonfires: DarkAbyssBonfireNode[] = [];
  const chests: DarkAbyssChestNode[] = [];
  const flickeringFlames: THREE.Mesh[] = [];
  const rotatingGears: { mesh: THREE.Object3D; speed: number; axis: 'z' | 'y' }[] = [];
  const orbitingOrbs: {
    mesh: THREE.Group;
    cx: number;
    cz: number;
    radius: number;
    baseY: number;
    angleOffset: number;
    speed: number;
  }[] = [];
  const pulsingMaterials: { mat: THREE.MeshBasicMaterial; baseOpacity: number; phase: number }[] = [];
  const voidMistRings: THREE.Mesh[] = [];

  // Shared PBR Gothic Materials
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.flagstoneColor,
    bumpMap: textures.flagstoneBump,
    bumpScale: 0.16,
    roughnessMap: textures.flagstoneRough,
    roughness: 0.86,
    metalness: 0.08,
  });

  const masonryMat = new THREE.MeshStandardMaterial({
    map: textures.masonryColor,
    bumpMap: textures.masonryBump,
    bumpScale: 0.22,
    roughness: 0.9,
    metalness: 0.08,
    color: 0x9c969a,
  });

  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: textures.masonryColor,
    bumpMap: textures.masonryBump,
    bumpScale: 0.24,
    roughness: 0.92,
    metalness: 0.1,
    color: 0x5c575c,
  });

  const carvedFaceStoneMat = new THREE.MeshStandardMaterial({
    map: textures.masonryColor,
    bumpMap: textures.masonryBump,
    bumpScale: 0.18,
    roughness: 0.84,
    metalness: 0.12,
    color: 0xb6aca4,
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x353236,
    roughness: 0.48,
    metalness: 0.78,
  });

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x1a1519,
    roughness: 0.42,
    metalness: 0.36,
  });

  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xb8ad9c,
    roughness: 0.86,
    metalness: 0.04,
  });

  const goldenRouteMat = new THREE.MeshBasicMaterial({
    color: 0xffb84d,
    transparent: true,
    opacity: 0.74,
  });

  const flameOrangeMat = new THREE.MeshBasicMaterial({
    color: 0xff7b22,
  });

  const flameBlueMat = new THREE.MeshBasicMaterial({
    color: 0x62d6ff,
  });

  const flameVioletMat = new THREE.MeshBasicMaterial({
    color: 0xc24dff,
  });

  const chainLinkGeo = new THREE.TorusGeometry(0.28, 0.085, 6, 10);

  // ============================================================================
  // 1. CONTINUOUS 16X MOLTEN LAVA CHASM FLOOR (Y = -9.5) + VOLCANIC CRAG SPIRES
  // ============================================================================
  const lavaShader = createMoltenLavaShader();
  const lavaMesh = new THREE.Mesh(new THREE.PlaneGeometry(1180, 980, 1, 1), lavaShader);
  lavaMesh.rotation.x = -Math.PI * 0.5;
  lavaMesh.position.set(0, -9.5, 0);
  group.add(lavaMesh);

  // Instanced dark obsidian-basalt crag spires rising out of the lava chasm for rich surrounding depth
  const cragGeo = new THREE.ConeGeometry(5.8, 20, 6);
  const cragMat = new THREE.MeshStandardMaterial({
    color: 0x1e191d,
    roughness: 0.92,
    metalness: 0.16,
    flatShading: true,
  });
  const cragCoords: [number, number, number, number][] = [];
  const cragRand = seededNoise(554433);
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2 + (cragRand() - 0.5) * 0.12;
    const dist = i < 36 ? 268 + cragRand() * 88 : 96 + cragRand() * 155;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist * 0.8;
    // Skip any crag close to a Boss platform, Landmark, or Bridge so sightlines stay clean
    let tooClose = false;
    for (const z of DARK_ABYSS_ZONES) {
      if (Math.hypot(cx - z.center.x, cz - z.center.z) < z.radius + 18) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      for (const p of DARK_ABYSS_LANDMARKS) {
        if (Math.hypot(cx - p.center.x, cz - p.center.z) < p.radius + 14) {
          tooClose = true;
          break;
        }
      }
    }
    if (!tooClose) {
      cragCoords.push([cx, cz, 0.85 + cragRand() * 1.25, 0.72 + cragRand() * 0.95]);
    }
  }
  if (cragCoords.length > 0) {
    const cragInst = new THREE.InstancedMesh(cragGeo, cragMat, cragCoords.length);
    const dummy = new THREE.Object3D();
    cragCoords.forEach(([cx, cz, sXZ, sY], idx) => {
      dummy.position.set(cx, -9.5 + 6.5 * sY, cz);
      dummy.scale.set(sXZ, sY, sXZ);
      dummy.rotation.set((cragRand() - 0.5) * 0.18, cragRand() * Math.PI * 2, (cragRand() - 0.5) * 0.18);
      dummy.updateMatrix();
      cragInst.setMatrixAt(idx, dummy.matrix);
    });
    cragInst.instanceMatrix.needsUpdate = true;
    cragInst.computeBoundingSphere();
    group.add(cragInst);
  }

  // ============================================================================
  // 2. ALL 14 INTERCONNECTED ARCHED STONE BRIDGES (matching Reference Image 1)
  // Trimmed flush with connected circular platform outer rims so bridges NEVER slice into Boss altars!
  // ============================================================================
  const curbGeo = new THREE.BoxGeometry(0.46, 0.78, 1);
  const pierGeo = new THREE.BoxGeometry(1.55, 10.6, 1.55);

  const getPadTrimRadius = (pt: { x: number; z: number }): number => {
    for (const z of DARK_ABYSS_ZONES) {
      if (Math.hypot(pt.x - z.center.x, pt.z - z.center.z) < 2.0) return z.radius - 0.7;
    }
    for (const p of DARK_ABYSS_LANDMARKS) {
      if (Math.hypot(pt.x - p.center.x, pt.z - p.center.z) < 2.0) return p.radius - 0.7;
    }
    return 0;
  };

  for (let bIdx = 0; bIdx < DARK_ABYSS_BRIDGES.length; bIdx++) {
    const b = DARK_ABYSS_BRIDGES[bIdx];
    const fullDx = b.to.x - b.from.x;
    const fullDz = b.to.z - b.from.z;
    const fullLen = Math.hypot(fullDx, fullDz);
    const ux = fullDx / Math.max(0.001, fullLen);
    const uz = fullDz / Math.max(0.001, fullLen);

    const trimStart = getPadTrimRadius(b.from);
    const trimEnd = getPadTrimRadius(b.to);
    const spanLen = Math.max(2.5, fullLen - trimStart - trimEnd);

    const startX = b.from.x + ux * trimStart;
    const startZ = b.from.z + uz * trimStart;
    const endX = b.to.x - ux * trimEnd;
    const endZ = b.to.z - uz * trimEnd;
    const angle = Math.atan2(ux, uz);

    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set((startX + endX) * 0.5, 0, (startZ + endZ) * 0.5);
    bridgeGroup.rotation.y = angle;

    // Stone road deck (flush at Y = -0.02 with crisp 1024px PBR flagstone bump & roughness maps)
    const deckRepeatX = Math.max(1, Math.round(b.width / 3.6));
    const deckRepeatY = Math.max(2, Math.round(spanLen / 3.6));
    const deckMat = floorMat.clone();
    deckMat.map = textures.flagstoneColor.clone();
    deckMat.map.repeat.set(deckRepeatX, deckRepeatY);
    deckMat.map.needsUpdate = true;
    deckMat.bumpMap = textures.flagstoneBump.clone();
    deckMat.bumpMap.repeat.set(deckRepeatX, deckRepeatY);
    deckMat.bumpMap.needsUpdate = true;
    deckMat.roughnessMap = textures.flagstoneRough.clone();
    deckMat.roughnessMap.repeat.set(deckRepeatX, deckRepeatY);
    deckMat.roughnessMap.needsUpdate = true;
    deckMat.bumpScale = 0.2;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 1.2, spanLen + 1.8), deckMat);
    deck.position.y = -0.64;
    deck.receiveShadow = true;
    bridgeGroup.add(deck);

    // Underside masonry arch apron
    const apron = new THREE.Mesh(new THREE.BoxGeometry(b.width - 0.5, 1.8, spanLen), darkStoneMat);
    apron.position.y = -2.02;
    bridgeGroup.add(apron);

    // Golden glowing main-route inlay (matching Image 1's iconic golden trail!)
    if (b.isMainRoute) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.52, spanLen + 0.4), goldenRouteMat);
      strip.rotation.x = -Math.PI * 0.5;
      strip.position.y = 0.03;
      bridgeGroup.add(strip);
    }

    // Carved side curbs & gothic stone balustrade pillars (strictly outside platform edges!)
    const sideOffset = b.width * 0.5 - 0.25;
    if (spanLen > 2.2) {
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, masonryMat);
        curb.scale.set(1, 1, spanLen - 0.8);
        curb.position.set(side * sideOffset, 0.36, 0);
        bridgeGroup.add(curb);
      }
    }

    // Support stone piers descending all the way into Y = -9.5 molten lava chasm + bridge torches
    const pierCount = Math.max(2, Math.floor(spanLen / 10.5));
    for (let i = 1; i < pierCount; i++) {
      const zOff = -spanLen * 0.5 + (i / pierCount) * spanLen;
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(pierGeo, darkStoneMat);
        pier.position.set(side * (b.width * 0.42), -5.4, zOff);
        bridgeGroup.add(pier);

        // Gothic post finial atop bridge balustrade
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.35, 0.68), masonryMat);
        post.position.set(side * sideOffset, 0.68, zOff);
        bridgeGroup.add(post);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.65, 4), darkStoneMat);
        cap.position.set(side * sideOffset, 1.68, zOff);
        cap.rotation.y = Math.PI * 0.25;
        bridgeGroup.add(cap);
      }

      // Iron fire brazier on alternate bridge spans
      if (i % 2 === 1 && Math.abs(zOff) < spanLen * 0.4) {
        buildIronBrazier(sideOffset + 0.15, 0, zOff, ironMat, flameOrangeMat, bridgeGroup, flickeringFlames);
      }
    }

    group.add(bridgeGroup);
  }

  // Helper to check if an angle around a platform center points into a connected bridge
  const isAngleNearBridge = (cx: number, cz: number, radius: number, angle: number): boolean => {
    const px = cx + Math.cos(angle) * radius;
    const pz = cz + Math.sin(angle) * radius;
    for (const b of DARK_ABYSS_BRIDGES) {
      const vx = b.to.x - b.from.x;
      const vz = b.to.z - b.from.z;
      const lenSq = vx * vx + vz * vz;
      const t = Math.max(0, Math.min(1, ((px - b.from.x) * vx + (pz - b.from.z) * vz) / lenSq));
      const d = Math.hypot(px - (b.from.x + t * vx), pz - (b.from.z + t * vz));
      if (d < b.width * 0.68 + 1.6) return true;
    }
    return false;
  };

  // ============================================================================
  // 3. ALL 8 BOSS SANCTUM PLATFORMS + 1:1 BESPOKE ARCHITECTURAL MONUMENTS
  // ============================================================================
  const clockworkSunShader = createClockworkSunShader();

  for (const zone of DARK_ABYSS_ZONES) {
    const zGroup = new THREE.Group();
    zGroup.position.set(zone.center.x, 0, zone.center.z);

    // Platform top flagstone disc (9x9 sharp weathered slate tiling on doubled 21-22m arenas!)
    const zFloorMat = floorMat.clone();
    zFloorMat.map = textures.flagstoneColor.clone();
    zFloorMat.map.repeat.set(9, 9);
    zFloorMat.map.needsUpdate = true;
    zFloorMat.bumpMap = textures.flagstoneBump.clone();
    zFloorMat.bumpMap.repeat.set(9, 9);
    zFloorMat.bumpMap.needsUpdate = true;
    zFloorMat.roughnessMap = textures.flagstoneRough.clone();
    zFloorMat.roughnessMap.repeat.set(9, 9);
    zFloorMat.roughnessMap.needsUpdate = true;
    zFloorMat.bumpScale = 0.24;

    const topSlab = new THREE.Mesh(
      new THREE.CylinderGeometry(zone.radius, zone.radius + 0.55, 1.4, 32),
      zFloorMat
    );
    topSlab.position.y = -0.71;
    topSlab.receiveShadow = true;
    zGroup.add(topSlab);

    // Ornate carved stone outer coping ring & recessed runic perimeter border trim!
    const copingRing = new THREE.Mesh(
      new THREE.TorusGeometry(zone.radius - 0.25, 0.34, 8, 48),
      darkStoneMat
    );
    copingRing.rotation.x = Math.PI * 0.5;
    copingRing.position.y = 0.02;
    zGroup.add(copingRing);

    const innerRimTrim = new THREE.Mesh(
      new THREE.RingGeometry(zone.radius - 2.35, zone.radius - 1.92, 48),
      new THREE.MeshBasicMaterial({
        color: zone.accentColor,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    innerRimTrim.rotation.x = -Math.PI * 0.5;
    innerRimTrim.position.y = 0.03;
    zGroup.add(innerRimTrim);

    // Deep gothic masonry foundation pedestal + 12 outer flying buttress ribs plunging into lava chasm!
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(zone.radius - 0.55, zone.radius + 3.6, 9.6, 20),
      darkStoneMat
    );
    pedestal.position.y = -6.1;
    zGroup.add(pedestal);

    for (let b = 0; b < 12; b++) {
      const bang = (b / 12) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9.4, 2.2), masonryMat);
      rib.position.set(
        Math.cos(bang) * (zone.radius + 0.45),
        -5.6,
        Math.sin(bang) * (zone.radius + 0.45)
      );
      rib.rotation.y = -bang + Math.PI * 0.5;
      zGroup.add(rib);
    }

    // Crenellated stone parapet rim & gothic lantern bollards (leaving wide clean openings for bridges!)
    const segCount = 32;
    for (let i = 0; i < segCount; i++) {
      const ang = (i / segCount) * Math.PI * 2;
      if (isAngleNearBridge(zone.center.x, zone.center.z, zone.radius, ang)) continue;

      const rx = Math.cos(ang) * (zone.radius - 0.48);
      const rz = Math.sin(ang) * (zone.radius - 0.48);

      const merlon = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.25, 0.92), masonryMat);
      merlon.position.set(rx, 0.58, rz);
      merlon.rotation.y = -ang + Math.PI * 0.5;
      zGroup.add(merlon);

      if (i % 4 === 0) {
        const finial = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.55, 1.1), darkStoneMat);
        finial.position.set(rx, 1.22, rz);
        finial.rotation.y = -ang;
        zGroup.add(finial);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.95, 4), ironMat);
        cap.position.set(rx, 2.95, rz);
        cap.rotation.y = -ang + Math.PI * 0.25;
        zGroup.add(cap);
      }
    }

    // Zone-specific altar floor medallion decal (scaled for 2x arena floor area!)
    let altarTex = textures.genericRunicSeal;
    let altarTint = zone.accentColor;
    let altarSize = zone.radius * 1.46;
    if (zone.architectureStyle === 'clockwork_cathedral') {
      altarTex = textures.clockworkAltar;
      altarTint = 0xffffff;
      altarSize = 20.5;
    } else if (zone.architectureStyle === 'abyssal_mother_plaza') {
      altarTex = textures.abyssMotherSeal;
      altarTint = 0xffffff;
      altarSize = 33.0;
    } else if (zone.architectureStyle === 'sanctuary_colossus') {
      altarTex = textures.sanctuaryCrimsonRing;
      altarTint = 0xffffff;
      altarSize = 26.5;
    }

    const altarMat = new THREE.MeshBasicMaterial({
      map: altarTex,
      color: altarTint,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const altarDecal = new THREE.Mesh(new THREE.PlaneGeometry(altarSize, altarSize), altarMat);
    altarDecal.rotation.x = -Math.PI * 0.5;
    altarDecal.position.y = zone.architectureStyle === 'clockwork_cathedral' ? 0.52 : 0.04;
    zGroup.add(altarDecal);
    pulsingMaterials.push({ mat: altarMat, baseOpacity: 0.88, phase: zone.order * 0.9 });

    // Local Zone Accent Point Light (kept lightweight on software GL)
    if (!isSoftwareGl || zone.order === 1 || zone.order === 5 || zone.order === 6 || zone.order === 7) {
      const zLight = new THREE.PointLight(zone.accentColor, 2.8, 48, 1.35);
      zLight.position.set(0, 8.0, 0);
      zGroup.add(zLight);
    }

    // ------------------------------------------------------------------------
    // BESPOKE 1:1 SET-PIECES MATCHING REFERENCE IMAGES 2, 3, 4 & IMAGE 1 ZONES
    // ------------------------------------------------------------------------
    buildZoneMonument(
      zone,
      zGroup,
      {
        masonryMat,
        darkStoneMat,
        carvedFaceStoneMat,
        ironMat,
        obsidianMat,
        boneMat,
        flameOrangeMat,
        flameBlueMat,
        flameVioletMat,
        bannerTex: textures.bannerTex,
        clockworkSunShader,
        chainLinkGeo,
        castShadow,
      },
      {
        flickeringFlames,
        rotatingGears,
        orbitingOrbs,
        voidMistRings,
      }
    );

    group.add(zGroup);
  }

  // ============================================================================
  // 4. LANDMARK COURTYARDS WITH INTERACTIVE DARK BONFIRES & TREASURE CHESTS
  // ============================================================================
  const chestGoldMat = new THREE.MeshStandardMaterial({
    color: 0xd89f3c,
    roughness: 0.34,
    metalness: 0.82,
    emissive: 0x3b2205,
  });
  const chestWoodMat = new THREE.MeshStandardMaterial({
    color: 0x382115,
    roughness: 0.82,
    metalness: 0.18,
  });

  for (const pad of DARK_ABYSS_LANDMARKS) {
    const pGroup = new THREE.Group();
    pGroup.position.set(pad.center.x, 0, pad.center.z);

    const padFloorMat = floorMat.clone();
    padFloorMat.map = textures.flagstoneColor.clone();
    padFloorMat.map.repeat.set(5, 5);
    padFloorMat.map.needsUpdate = true;

    const slab = new THREE.Mesh(
      new THREE.CylinderGeometry(pad.radius, pad.radius + 0.5, 1.4, 20),
      padFloorMat
    );
    slab.position.y = -0.71;
    slab.receiveShadow = true;
    pGroup.add(slab);

    const padCoping = new THREE.Mesh(
      new THREE.TorusGeometry(pad.radius - 0.25, 0.28, 6, 28),
      darkStoneMat
    );
    padCoping.rotation.x = Math.PI * 0.5;
    padCoping.position.y = 0.02;
    pGroup.add(padCoping);

    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(pad.radius - 0.4, pad.radius + 2.6, 9.6, 14),
      darkStoneMat
    );
    ped.position.y = -6.1;
    pGroup.add(ped);

    if (pad.kind === 'graveyard') {
      // Gothic tombstones & central obelisk cross (Image 1 bottom-left 遗忘墓地)
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.4, 1.1), masonryMat);
      crossV.position.set(-5.8, 3.7, -5.4);
      pGroup.add(crossV);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 0.95), masonryMat);
      crossH.position.set(-5.8, 5.5, -5.4);
      pGroup.add(crossH);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 1.45 + 0.55;
        const tomb = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.42), darkStoneMat);
        tomb.position.set(Math.cos(ang) * 9.8, 1.1, Math.sin(ang) * 9.8);
        tomb.rotation.y = -ang;
        tomb.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
        pGroup.add(tomb);
      }
    } else if (pad.kind === 'keep') {
      // Shattered Keep gothic battlements (Image 1 top-center 破碎要塞)
      for (const [kx, kz, kh] of [
        [-8.5, -7.8, 14],
        [8.5, -7.8, 13],
        [0, -11.0, 17],
      ]) {
        const tower = buildGothicSpire(kh, 4.0, masonryMat, darkStoneMat, 0xff5a1a, castShadow);
        tower.position.set(kx, -1.5, kz);
        pGroup.add(tower);
      }
    } else if (pad.kind === 'bastion' || pad.kind === 'junction') {
      // Intermediate Route Guard Bastion: corner stone watch pillars, twin braziers & ruined archways
      for (let bi = 0; bi < 4; bi++) {
        const ang = (bi / 4) * Math.PI * 2 + Math.PI * 0.25;
        if (isAngleNearBridge(pad.center.x, pad.center.z, pad.radius, ang)) continue;
        const px = Math.cos(ang) * (pad.radius - 1.4);
        const pz = Math.sin(ang) * (pad.radius - 1.4);
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.4, 1.5), masonryMat);
        pillar.position.set(px, 2.2, pz);
        pGroup.add(pillar);
        const spireCap = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.6, 4), darkStoneMat);
        spireCap.position.set(px, 5.2, pz);
        spireCap.rotation.y = Math.PI * 0.25;
        pGroup.add(spireCap);
      }
      buildIronBrazier(pad.radius * 0.56, 0, pad.radius * 0.45, ironMat, flameOrangeMat, pGroup, flickeringFlames);
      buildIronBrazier(-pad.radius * 0.56, 0, -pad.radius * 0.45, ironMat, flameOrangeMat, pGroup, flickeringFlames);
    }

    // Dark Bonfire (黑暗篝火)
    if (pad.hasBonfire) {
      const bfGroup = new THREE.Group();
      bfGroup.position.set(0, 0, 0);

      const ashMound = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.55, 8), obsidianMat);
      ashMound.position.y = 0.22;
      bfGroup.add(ashMound);

      // Coiled greatsword planted in bonfire
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.35, 0.08), ironMat);
      blade.position.y = 1.25;
      blade.rotation.z = 0.14;
      bfGroup.add(blade);
      const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.14), ironMat);
      hilt.position.set(0.12, 1.9, 0);
      hilt.rotation.z = 0.14;
      bfGroup.add(hilt);

      const bfFlame = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.85, 7), flameOrangeMat.clone());
      bfFlame.position.y = 1.05;
      bfGroup.add(bfFlame);
      flickeringFlames.push(bfFlame);

      let bfLight: THREE.PointLight | undefined;
      if (!isSoftwareGl) {
        bfLight = new THREE.PointLight(0xff842b, 2.2, 18, 1.5);
        bfLight.position.set(0, 2.2, 0);
        bfGroup.add(bfLight);
      }

      pGroup.add(bfGroup);
      bonfires.push({
        id: pad.id,
        name: pad.name,
        x: pad.center.x,
        z: pad.center.z,
        lit: false,
        flameMesh: bfFlame,
        light: bfLight,
      });
    }

    // Gothic Treasure Chest (宝箱)
    if (pad.hasChest) {
      const cxOff = pad.kind === 'graveyard' ? 4.2 : -4.4;
      const czOff = pad.kind === 'graveyard' ? -3.4 : 2.6;
      const chestGroup = new THREE.Group();
      chestGroup.position.set(cxOff, 0, czOff);
      chestGroup.rotation.y = 0.55;

      const baseBox = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 1.12), chestWoodMat);
      baseBox.position.y = 0.42;
      chestGroup.add(baseBox);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.22, 1.18), chestGoldMat);
      trim.position.y = 0.78;
      chestGroup.add(trim);

      const lidGroup = new THREE.Group();
      lidGroup.position.set(0, 0.85, -0.56);
      const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.42, 1.14), chestGoldMat);
      lidMesh.position.set(0, 0.21, 0.56);
      lidGroup.add(lidMesh);
      chestGroup.add(lidGroup);

      const glowMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.25, 2.6, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffc64b,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      glowMesh.position.y = 1.4;
      chestGroup.add(glowMesh);

      pGroup.add(chestGroup);
      chests.push({
        id: `${pad.id}_chest`,
        name: `${pad.name} 远古宝箱`,
        x: pad.center.x + cxOff,
        z: pad.center.z + czOff,
        opened: false,
        lidGroup,
        glowMesh,
      });
    }

    group.add(pGroup);
  }

  // ============================================================================
  // 5. PER-FRAME ANIMATION UPDATE & CLEAN GPU DISPOSAL
  // ============================================================================
  const update = (tSec: number, dt: number) => {
    lavaShader.uniforms.uTime.value = tSec;
    clockworkSunShader.uniforms.uTime.value = tSec;

    for (const g of rotatingGears) {
      if (g.axis === 'z') g.mesh.rotation.z += g.speed * dt;
      else g.mesh.rotation.y += g.speed * dt;
    }

    for (let i = 0; i < flickeringFlames.length; i++) {
      const f = flickeringFlames[i];
      const flicker = 0.88 + Math.sin(tSec * 9.5 + i * 1.7) * 0.14 + Math.cos(tSec * 15.2 + i) * 0.08;
      f.scale.set(0.92 + (flicker - 1) * 0.4, flicker, 0.92 + (flicker - 1) * 0.4);
    }

    for (const orb of orbitingOrbs) {
      const ang = orb.angleOffset + tSec * orb.speed;
      orb.mesh.position.set(
        orb.cx + Math.cos(ang) * orb.radius,
        orb.baseY + Math.sin(tSec * 2.2 + orb.angleOffset) * 0.75,
        orb.cz + Math.sin(ang) * orb.radius
      );
      orb.mesh.rotation.y = tSec * 1.6;
    }

    for (const p of pulsingMaterials) {
      p.mat.opacity = p.baseOpacity + Math.sin(tSec * 2.1 + p.phase) * 0.1;
    }

    for (let i = 0; i < voidMistRings.length; i++) {
      const m = voidMistRings[i];
      m.rotation.z = tSec * (i % 2 === 0 ? 0.25 : -0.18);
      const pulse = 1 + Math.sin(tSec * 1.7 + i) * 0.05;
      m.scale.set(pulse, pulse, 1);
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    for (const t of textures.all) {
      t.dispose();
    }
    lavaShader.dispose();
    clockworkSunShader.dispose();
  };

  return { group, bonfires, chests, update, dispose };
}

interface MonumentMaterials {
  masonryMat: THREE.Material;
  darkStoneMat: THREE.Material;
  carvedFaceStoneMat: THREE.Material;
  ironMat: THREE.Material;
  obsidianMat: THREE.Material;
  boneMat: THREE.Material;
  flameOrangeMat: THREE.Material;
  flameBlueMat: THREE.Material;
  flameVioletMat: THREE.Material;
  bannerTex: THREE.CanvasTexture;
  clockworkSunShader: THREE.ShaderMaterial;
  chainLinkGeo: THREE.BufferGeometry;
  castShadow: boolean;
}

interface MonumentAnimLists {
  flickeringFlames: THREE.Mesh[];
  rotatingGears: { mesh: THREE.Object3D; speed: number; axis: 'z' | 'y' }[];
  orbitingOrbs: {
    mesh: THREE.Group;
    cx: number;
    cz: number;
    radius: number;
    baseY: number;
    angleOffset: number;
    speed: number;
  }[];
  voidMistRings: THREE.Mesh[];
}

function buildZoneMonument(
  zone: DarkAbyssZoneDef,
  zGroup: THREE.Group,
  mats: MonumentMaterials,
  anim: MonumentAnimLists
) {
  if (zone.architectureStyle === 'clockwork_cathedral') {
    // =========================================================================
    // BOSS I — 终焉·混沌之龙 (Reference Image 2: 机械古城, 2x arena scale)
    // =========================================================================
    // 1. Stepped 3-tier elevated circular mechanical altar dais
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 12.1, 0.28, 32), mats.darkStoneMat);
    tier1.position.y = 0.14;
    tier1.receiveShadow = true;
    zGroup.add(tier1);
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(10.0, 10.4, 0.22, 32), mats.masonryMat);
    tier2.position.y = 0.39;
    tier2.receiveShadow = true;
    zGroup.add(tier2);

    // 2. Colossal Glowing Molten Clockwork Sun Portal + Suspended Toothed Iron Gear Ring
    const clockworkRig = new THREE.Group();
    clockworkRig.position.set(-14.5, 10.2, -17.0);
    clockworkRig.lookAt(11.0, 7.6, 17.5);

    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(12.2, 44), mats.clockworkSunShader);
    clockworkRig.add(sunDisc);

    const outerFrame = new THREE.Mesh(new THREE.TorusGeometry(11.9, 0.62, 8, 40), mats.ironMat);
    clockworkRig.add(outerFrame);

    // Suspended Toothed Iron Gear Ring
    const gearGroup = new THREE.Group();
    gearGroup.position.set(1.1, -3.2, 2.4);
    const gearRim = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.65, 8, 32), mats.ironMat);
    gearGroup.add(gearRim);
    const gearInner = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.28, 6, 24), mats.ironMat);
    gearGroup.add(gearInner);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.8), mats.ironMat);
      tooth.position.set(Math.cos(a) * 5.9, Math.sin(a) * 5.9, 0);
      tooth.rotation.z = a + Math.PI * 0.5;
      gearGroup.add(tooth);
    }
    clockworkRig.add(gearGroup);
    anim.rotatingGears.push({ mesh: gearGroup, speed: 0.18, axis: 'z' });

    zGroup.add(clockworkRig);

    // 3. Massive Hanging Iron Chains suspending the clockwork gear from the cathedral vaults
    buildHangingChain(
      new THREE.Vector3(-24.5, 26, -20),
      new THREE.Vector3(-16.5, 9.2, -15.5),
      2.0,
      20,
      mats.chainLinkGeo,
      mats.ironMat,
      zGroup
    );
    buildHangingChain(
      new THREE.Vector3(-10.5, 27, -25),
      new THREE.Vector3(-15.5, 9.8, -15.0),
      1.6,
      20,
      mats.chainLinkGeo,
      mats.ironMat,
      zGroup
    );
    buildHangingChain(
      new THREE.Vector3(-27, 15.5, -7.5),
      new THREE.Vector3(-19.0, 6.2, -14.0),
      1.8,
      16,
      mats.chainLinkGeo,
      mats.ironMat,
      zGroup
    );

    // 4. Flanking Gothic Cathedral Spires
    const spireNE = buildGothicSpire(21.0, 4.8, mats.masonryMat, mats.darkStoneMat, 0xff7020, mats.castShadow);
    spireNE.position.set(19.5, -4.5, -14.5);
    zGroup.add(spireNE);

    const spireW = buildGothicSpire(20.5, 4.4, mats.masonryMat, mats.darkStoneMat, 0xff6418, mats.castShadow);
    spireW.position.set(-25.5, -4.5, -5.5);
    zGroup.add(spireW);

    // 5. Tall Winged War Banners flanking the doubled approach
    const bannerMat = new THREE.MeshStandardMaterial({
      map: mats.bannerTex,
      roughness: 0.78,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    for (const [bx, bz, rotY] of [
      [15.8, 8.8, -0.6],
      [-14.5, 14.8, 0.5],
      [16.2, -9.2, -2.3],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 7.6, 6), mats.ironMat);
      pole.position.set(bx, 3.8, bz);
      zGroup.add(pole);
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.18, 0.18), mats.ironMat);
      crossbar.position.set(bx, 6.8, bz);
      crossbar.rotation.y = rotY;
      zGroup.add(crossbar);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.2), bannerMat);
      cloth.position.set(bx, 4.6, bz);
      cloth.rotation.y = rotY;
      zGroup.add(cloth);
    }

    // 6. Skulls, bones & fiery gothic braziers around the doubled perimeter
    addBoneCluster(9.5, 14.2, mats.boneMat, zGroup, 101);
    addBoneCluster(-7.2, 15.8, mats.boneMat, zGroup, 102);
    buildIronBrazier(13.8, 0, 13.8, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-12.8, 0, 14.5, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-13.8, 0, -13.2, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.0, 0, -12.8, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
  } else if (zone.architectureStyle === 'abyssal_mother_plaza') {
    // =========================================================================
    // BOSS V — 深渊之母·纳西特拉 (Reference Image 3: THE ABYSSAL MOTHER, 2x arena)
    // =========================================================================
    const backdropAngles = [
      Math.PI * 1.06,
      Math.PI * 1.24,
      Math.PI * 1.43,
      Math.PI * 1.62,
      Math.PI * 1.82,
    ];
    backdropAngles.forEach((a, i) => {
      const dist = 28.5 + (i % 2) * 3.0;
      const h = 18.0 + (i % 3) * 3.5;
      const spire = buildGothicSpire(h, 4.4, mats.masonryMat, mats.darkStoneMat, 0xa838ff, mats.castShadow);
      spire.position.set(Math.cos(a) * dist, -6.5, Math.sin(a) * dist);
      spire.rotation.y = -a;
      zGroup.add(spire);
    });

    // Glowing Crimson Blood-Siphon Beams arching from the compass rim up to Boss V's maw
    const bloodBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff2238,
      transparent: true,
      opacity: 0.86,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 14.8, 0.25, Math.sin(a) * 14.8),
        new THREE.Vector3(Math.cos(a + 0.15) * 6.5, 0.55, Math.sin(a + 0.15) * 6.5),
        new THREE.Vector3(0, 0.75, 0),
        new THREE.Vector3(-1.8, 4.2, -3.0),
      ]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.13, 5, false), bloodBeamMat);
      zGroup.add(tube);
    }

    // Swirling Purple-Violet Void Mist Rings hovering above the central compass core
    const mistMat1 = new THREE.MeshBasicMaterial({
      color: 0xa22eff,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mistRing1 = new THREE.Mesh(new THREE.RingGeometry(2.0, 10.6, 32), mistMat1);
    mistRing1.rotation.x = -Math.PI * 0.5;
    mistRing1.position.set(-1.5, 0.18, -2.2);
    zGroup.add(mistRing1);
    anim.voidMistRings.push(mistRing1);

    // Scattered Ribcages & Bones ringing the circular stone parapet
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      addBoneCluster(Math.cos(a) * 17.5, Math.sin(a) * 17.5, mats.boneMat, zGroup, 500 + i);
    }

    // Violet Abyssal Braziers
    buildIronBrazier(14.8, 0, 12.2, mats.ironMat, mats.flameVioletMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-14.8, 0, 12.2, mats.ironMat, mats.flameVioletMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-14.8, 0, -13.2, mats.ironMat, mats.flameVioletMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.8, 0, -13.2, mats.ironMat, mats.flameVioletMat, zGroup, anim.flickeringFlames);
  } else if (zone.architectureStyle === 'sanctuary_colossus') {
    // =========================================================================
    // BOSS VI — 堕落的圣殿守卫 (Reference Image 4: 黑暗核心 / 巨像圣殿, 2x arena)
    // =========================================================================
    const cathedral = new THREE.Group();
    cathedral.position.set(-10.5, -2.0, -21.2);
    cathedral.lookAt(10.5, 0.6, 3.5);

    const mainWall = new THREE.Mesh(new THREE.BoxGeometry(24, 18.5, 4.4), mats.masonryMat);
    mainWall.position.y = 8.8;
    cathedral.add(mainWall);

    for (const sx of [-11.2, 11.2]) {
      const sideTower = buildGothicSpire(21.5, 4.4, mats.masonryMat, mats.darkStoneMat, null, mats.castShadow);
      sideTower.position.set(sx, 0, 0.4);
      cathedral.add(sideTower);
    }

    const archLeft = new THREE.Mesh(new THREE.BoxGeometry(1.7, 13.5, 2.6), mats.darkStoneMat);
    archLeft.position.set(-5.2, 7.2, 2.2);
    cathedral.add(archLeft);
    const archRight = new THREE.Mesh(new THREE.BoxGeometry(1.7, 13.5, 2.6), mats.darkStoneMat);
    archRight.position.set(5.2, 7.2, 2.2);
    cathedral.add(archRight);
    const crownPeakL = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.5, 2.7), mats.darkStoneMat);
    crownPeakL.position.set(-2.5, 14.4, 2.2);
    crownPeakL.rotation.z = 0.6;
    cathedral.add(crownPeakL);
    const crownPeakR = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.5, 2.7), mats.darkStoneMat);
    crownPeakR.position.set(2.5, 14.4, 2.2);
    crownPeakR.rotation.z = -0.6;
    cathedral.add(crownPeakR);

    // SCULPTED 3D COLOSSAL CARVED STONE FACE
    const face = new THREE.Group();
    face.position.set(0, 7.6, 2.6);
    face.scale.setScalar(1.02);

    const headBase = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 2.35, 8.8, 8), mats.carvedFaceStoneMat);
    headBase.scale.set(1.0, 1.0, 0.72);
    face.add(headBase);

    const crown = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.6, 6), mats.carvedFaceStoneMat);
    crown.position.set(0, 5.2, 0.25);
    crown.scale.set(1.0, 1.0, 0.55);
    face.add(crown);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 1.55), mats.carvedFaceStoneMat);
    brow.position.set(0, 1.55, 1.75);
    face.add(brow);

    const eyeSocketGeo = new THREE.BoxGeometry(1.55, 0.85, 0.7);
    for (const ex of [-1.42, 1.42]) {
      const socket = new THREE.Mesh(eyeSocketGeo, mats.obsidianMat);
      socket.position.set(ex, 0.62, 1.88);
      face.add(socket);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.24, 0.82), mats.carvedFaceStoneMat);
      lid.position.set(ex, 0.16, 1.92);
      face.add(lid);
    }

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.65, 1.45), mats.carvedFaceStoneMat);
    nose.position.set(0, -0.35, 2.22);
    nose.rotation.x = -0.14;
    face.add(nose);

    for (const cx of [-2.05, 2.05]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.65, 1.25), mats.carvedFaceStoneMat);
      cheek.position.set(cx, -0.75, 1.6);
      cheek.rotation.y = cx > 0 ? 0.35 : -0.35;
      face.add(cheek);
    }

    const upperLip = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.36, 0.95), mats.carvedFaceStoneMat);
    upperLip.position.set(0, -2.05, 1.95);
    face.add(upperLip);
    const mouthCrevice = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.95), mats.obsidianMat);
    mouthCrevice.position.set(0, -2.28, 1.98);
    face.add(mouthCrevice);
    const chin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 1.35), mats.carvedFaceStoneMat);
    chin.position.set(0, -3.25, 1.75);
    face.add(chin);

    cathedral.add(face);

    // Heavy Hanging Iron Chains
    buildHangingChain(
      new THREE.Vector3(-10.8, 16.5, 3.4),
      new THREE.Vector3(-3.2, 6.8, 4.2),
      2.2,
      16,
      mats.chainLinkGeo,
      mats.ironMat,
      cathedral
    );
    buildHangingChain(
      new THREE.Vector3(10.8, 16.5, 3.4),
      new THREE.Vector3(3.2, 6.8, 4.2),
      2.2,
      16,
      mats.chainLinkGeo,
      mats.ironMat,
      cathedral
    );
    buildHangingChain(
      new THREE.Vector3(-5.2, 17.5, 3.2),
      new THREE.Vector3(5.2, 17.5, 3.2),
      2.8,
      16,
      mats.chainLinkGeo,
      mats.ironMat,
      cathedral
    );

    const baseGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 6.5),
      new THREE.MeshBasicMaterial({
        color: 0xff6b1c,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    baseGlow.position.set(0, 2.2, 3.2);
    cathedral.add(baseGlow);

    zGroup.add(cathedral);

    // 2. Six Floating Glowing Violet-White Arcane Summoning Orbs orbiting around the doubled bastion
    const orbCoreMat = new THREE.MeshBasicMaterial({ color: 0xf4dcff });
    const orbHaloMat = new THREE.MeshBasicMaterial({
      color: 0xa246ff,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const orbG = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 10), orbCoreMat);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.96, 10, 10), orbHaloMat);
      orbG.add(core, halo);
      const ang = (i / 6) * Math.PI * 2;
      const rad = 14.5 + (i % 2) * 3.8;
      const baseY = 2.8 + (i % 3) * 1.5;
      orbG.position.set(Math.cos(ang) * rad, baseY, Math.sin(ang) * rad);
      zGroup.add(orbG);
      anim.orbitingOrbs.push({
        mesh: orbG,
        cx: 0,
        cz: 0,
        radius: rad,
        baseY,
        angleOffset: ang,
        speed: i % 2 === 0 ? 0.32 : -0.24,
      });
    }

    // 3. Fiery Gothic Iron Braziers & Scattered Bones flanking the doubled 22m bastion
    buildIronBrazier(-15.6, 0, 11.4, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(15.6, 0, 11.4, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-15.8, 0, -9.2, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(15.8, 0, -9.2, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    addBoneCluster(9.2, 15.6, mats.boneMat, zGroup, 601);
    addBoneCluster(-10.8, 14.8, mats.boneMat, zGroup, 602);
  } else if (
    zone.architectureStyle === 'lava_forge' ||
    zone.architectureStyle === 'flame_corridor'
  ) {
    // =========================================================================
    // BOSS II (熔岩之路) & BOSS VIII (火焰回廊): Volcanic Basalt Arches & Magma Spires (2x arena scale)
    // =========================================================================
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.45;
      if (Math.cos(a) > 0.35 && Math.sin(a) > 0.35) continue;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(2.9, 13.5 + (i % 3) * 3.8, 5),
        mats.obsidianMat
      );
      spike.position.set(Math.cos(a) * 23.0, 2.8, Math.sin(a) * 23.0);
      spike.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.15;
      zGroup.add(spike);
    }
    const forgeArch = buildGothicSpire(21, 5.6, mats.darkStoneMat, mats.obsidianMat, 0xff4410, mats.castShadow);
    forgeArch.position.set(-14.5, -3.8, -19.5);
    zGroup.add(forgeArch);
    const forgeArchR = buildGothicSpire(18, 4.6, mats.darkStoneMat, mats.obsidianMat, 0xff5418, mats.castShadow);
    forgeArchR.position.set(14.5, -3.8, -18.5);
    zGroup.add(forgeArchR);
    buildIronBrazier(-13.8, 0, 13.0, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(13.8, 0, 13.0, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-14.2, 0, -10.5, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.2, 0, -10.5, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
  } else if (
    zone.architectureStyle === 'forgotten_crypt_keep' ||
    zone.architectureStyle === 'shadow_catacombs'
  ) {
    // =========================================================================
    // BOSS III (遗忘墓地) & BOSS VII (幽暗墓穴): Gothic Tomb Keep & Spectral Crypt Pillars (2x arena scale)
    // =========================================================================
    const isCrypt = zone.architectureStyle === 'shadow_catacombs';
    const flame = isCrypt ? mats.flameBlueMat : mats.flameOrangeMat;
    const winCol = isCrypt ? 0x52c8ff : 0xd92b36;

    const keep = buildGothicSpire(22.5, 5.8, mats.masonryMat, mats.darkStoneMat, winCol, mats.castShadow);
    keep.position.set(-14.2, -3.2, -20.0);
    zGroup.add(keep);
    const keepSide = buildGothicSpire(17.5, 4.4, mats.masonryMat, mats.darkStoneMat, winCol, mats.castShadow);
    keepSide.position.set(13.5, -3.2, -19.2);
    zGroup.add(keepSide);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      // Keep foreground 3/4 camera sightline & approach bridge entrance unobstructed
      if (Math.cos(a) > 0.15 && Math.sin(a) > 0.25) continue;
      if (Math.cos(a) < -0.55 && Math.sin(a) > 0.2) continue;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.4, 1.5), mats.masonryMat);
      pillar.position.set(Math.cos(a) * 18.4, 2.7, Math.sin(a) * 18.4);
      zGroup.add(pillar);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.5, 4), mats.darkStoneMat);
      cap.position.set(Math.cos(a) * 18.4, 6.1, Math.sin(a) * 18.4);
      cap.rotation.y = Math.PI * 0.25;
      zGroup.add(cap);
    }
    buildIronBrazier(-14.0, 0, 12.2, mats.ironMat, flame, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.0, 0, 12.2, mats.ironMat, flame, zGroup, anim.flickeringFlames);
    buildIronBrazier(-14.0, 0, -10.0, mats.ironMat, flame, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.0, 0, -10.0, mats.ironMat, flame, zGroup, anim.flickeringFlames);
    addBoneCluster(-8.5, 14.2, mats.boneMat, zGroup, 300 + zone.order);
    addBoneCluster(9.8, 13.5, mats.boneMat, zGroup, 400 + zone.order);
  } else {
    // =========================================================================
    // BOSS IV (无尽深渊): Chasm Obsidian Ramparts & Gothic Arches (2x arena scale)
    // =========================================================================
    for (const [sx, sz] of [
      [-17.5, -17.5],
      [17.5, -17.5],
    ]) {
      const spire = buildGothicSpire(20.5, 4.8, mats.masonryMat, mats.darkStoneMat, 0xff5a22, mats.castShadow);
      spire.position.set(sx, -3.8, sz);
      zGroup.add(spire);
    }
    buildIronBrazier(-14.2, 0, 13.4, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.2, 0, 13.4, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(-14.2, 0, -11.0, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
    buildIronBrazier(14.2, 0, -11.0, mats.ironMat, mats.flameOrangeMat, zGroup, anim.flickeringFlames);
  }
}
