import * as THREE from 'three';

export interface BiomeTextureSet {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

function hash2d(x: number, y: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Generates high-resolution 512px tileable procedural PBR ground albedo + bump + roughness maps
 * for each dark-fantasy biome and procedural dungeon flagstone.
 */
export function createBiomeTextures(
  biome: 'monastery' | 'desert' | 'swamp' | 'hell' | 'dungeon',
  maxAnisotropy: number
): BiomeTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  if (biome === 'monastery' || biome === 'dungeon') {
    const isDungeon = biome === 'dungeon';
    // Dark recessed mortar bed
    ctx.fillStyle = isDungeon ? '#17151a' : '#1f1b1a';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e8e8e8';
    rCtx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 4;
    const cellH = size / rows;
    const cellW = size / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cellW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const n = hash2d(c + 10, r + 10, isDungeon ? 11 : 3);
        const n2 = hash2d(c + 31, r + 19, 17);
        const x = c * cellW + offset + 3;
        const y = r * cellH + 3;
        const w = cellW - 6;
        const h = cellH - 6;

        const baseLum = isDungeon ? 44 + Math.floor(n * 24) : 58 + Math.floor(n * 26);
        const warmShift = isDungeon ? -2 : 9;
        ctx.fillStyle = `rgb(${baseLum + warmShift}, ${baseLum + Math.floor(warmShift * 0.4)}, ${baseLum + (isDungeon ? 6 : 0)})`;
        ctx.fillRect(x, y, w, h);

        // Chiseled stone bevel highlight & bottom shadow
        ctx.fillStyle = `rgba(255, 240, 220, ${0.07 + n * 0.06})`;
        ctx.fillRect(x, y, w, 3);
        ctx.fillRect(x, y, 2, h);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.fillRect(x, y + h - 3, w, 3);

        // Weathered cracks across stones
        if (n2 > 0.55) {
          ctx.strokeStyle = 'rgba(12, 10, 10, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x + w * 0.2, y + h * 0.15);
          ctx.lineTo(x + w * 0.52, y + h * 0.55);
          ctx.lineTo(x + w * 0.78, y + h * 0.85);
          ctx.stroke();

          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 2;
          bCtx.beginPath();
          bCtx.moveTo(x + w * 0.2, y + h * 0.15);
          bCtx.lineTo(x + w * 0.52, y + h * 0.55);
          bCtx.lineTo(x + w * 0.78, y + h * 0.85);
          bCtx.stroke();
        }

        const bumpVal = 155 + Math.floor(n * 75);
        bCtx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
        bCtx.fillRect(x + 2, y + 2, w - 4, h - 4);

        // Damp rain sheen variation in roughness map
        const rVal = 145 + Math.floor((1 - n2) * 85);
        rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
        rCtx.fillRect(x, y, w, h);
      }
    }

    // Grime, moss & blood/soot mottling
    for (let i = 0; i < 950; i++) {
      const gx = hash2d(i, 1, 7) * size;
      const gy = hash2d(i, 2, 7) * size;
      const rad = 1.5 + hash2d(i, 3, 7) * 5;
      ctx.fillStyle =
        i % 6 === 0
          ? 'rgba(38, 58, 34, 0.28)'
          : i % 13 === 0
            ? 'rgba(72, 22, 18, 0.22)'
            : 'rgba(10, 8, 8, 0.28)';
      ctx.fillRect(gx, gy, rad, rad);
    }
  } else if (biome === 'desert') {
    ctx.fillStyle = '#8b683e';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, 0, size, size);

    // Sculpted wind-carved sand dunes
    for (let y = 0; y < size; y += 3) {
      const wave = Math.sin((y / size) * Math.PI * 10) * 16 + Math.cos((y / size) * Math.PI * 4) * 8;
      ctx.fillStyle = `rgba(186, 146, 94, ${0.15 + ((wave + 24) / 48) * 0.22})`;
      ctx.fillRect(0, y, size, 3);
      const bv = Math.max(40, Math.min(230, Math.round(128 + wave * 2.5)));
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.fillRect(0, y, size, 3);
    }
    // Buried sandstone tomb slabs with carved border reliefs
    for (let i = 0; i < 20; i++) {
      const tx = Math.floor(hash2d(i, 5, 2) * 4) * 128 + 10;
      const ty = Math.floor(hash2d(i, 6, 2) * 4) * 128 + 10;
      ctx.fillStyle = 'rgba(130, 102, 66, 0.56)';
      ctx.fillRect(tx, ty, 106, 106);
      ctx.strokeStyle = 'rgba(65, 44, 24, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(tx, ty, 106, 106);
      ctx.strokeStyle = 'rgba(210, 175, 118, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx + 8, ty + 8, 90, 90);
      rCtx.fillStyle = '#a8a8a8';
      rCtx.fillRect(tx, ty, 106, 106);
    }
  } else if (biome === 'swamp') {
    ctx.fillStyle = '#1b261d';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#4a4a4a';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#555555'; // Wet glossy mud
    rCtx.fillRect(0, 0, size, size);

    // Ancient mossy Kurast temple flagstones
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const n = hash2d(c, r, 19);
        const x = c * 128 + 5;
        const y = r * 128 + 5;
        ctx.fillStyle = `rgb(${38 + Math.floor(n * 18)}, ${56 + Math.floor(n * 24)}, ${40 + Math.floor(n * 16)})`;
        ctx.fillRect(x, y, 118, 118);
        ctx.strokeStyle = 'rgba(18, 28, 20, 0.7)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 8, y + 8, 102, 102);

        const bv = 148 + Math.floor(n * 70);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, 118, 118);
        rCtx.fillStyle = '#b0b0b0';
        rCtx.fillRect(x + 4, y + 4, 110, 110);
      }
    }
    for (let i = 0; i < 420; i++) {
      const px = hash2d(i, 9, 21) * size;
      const py = hash2d(i, 10, 21) * size;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(65, 130, 62, 0.35)' : 'rgba(14, 24, 20, 0.45)';
      ctx.fillRect(px, py, 6, 6);
    }
  } else {
    // Hell fractured basalt & incandescent magma veins
    ctx.fillStyle = '#180d0d';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#909090';
    rCtx.fillRect(0, 0, size, size);

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const n = hash2d(c, r, 66);
        const x = c * 128 + 7;
        const y = r * 128 + 7;
        const v = 28 + Math.floor(n * 24);
        ctx.fillStyle = `rgb(${v + 14}, ${v}, ${v + 2})`;
        ctx.fillRect(x, y, 114, 114);
        const bv = 165 + Math.floor(n * 65);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, 114, 114);
      }
    }
    // Glowing lava rivers along seams
    ctx.strokeStyle = 'rgba(255, 86, 20, 0.85)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      const p = i * 128;
      ctx.beginPath();
      ctx.moveTo(0, p + 2);
      ctx.lineTo(size, p + 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p + 2, 0);
      ctx.lineTo(p + 2, size);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 218, 92, 0.78)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const p = i * 128;
      ctx.beginPath();
      ctx.moveTo(0, p + 2);
      ctx.lineTo(size, p + 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p + 2, 0);
      ctx.lineTo(p + 2, size);
      ctx.stroke();
    }
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(20, 20);
  albedo.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(20, 20);
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(20, 20);
  roughness.anisotropy = maxAnisotropy;

  return { albedo, bump, roughness };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRuneCircleTexture(colorHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 128, 66, 0, Math.PI * 2);
  ctx.stroke();

  // Outer gothic runic ticks
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 94, 128 + Math.sin(a) * 94);
    ctx.lineTo(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112);
    ctx.stroke();
  }

  // Inner hexagram star
  for (let i = 0; i < 6; i++) {
    const a1 = (i / 6) * Math.PI * 2;
    const a2 = ((i + 2) / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a1) * 90, 128 + Math.sin(a1) * 90);
    ctx.lineTo(128 + Math.cos(a2) * 90, 128 + Math.sin(a2) * 90);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
