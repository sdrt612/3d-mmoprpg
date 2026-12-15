/**
 * Anatomical glTF 2.0 Multi-Boss Auto-Rigger for Dark Abyss (黑暗深渊 · 八狱之序).
 *
 * Rigs all 4 custom sculpted Boss GLB models with bespoke anatomical skeletons:
 * 1. `44.glb` -> `public/models/chaos_dragon_rigged.glb` (26-bone Winged Chaos Dragon)
 * 2. `88124e92...glb` -> `public/models/abyss_mother_rigged.glb` (26-bone Eldritch 7-Tentacle-Chain Horror)
 * 3. `3D 模型 2.glb` -> `public/models/crypt_king_rigged.glb` (24-bone Crowned Skeletal Greatsword King)
 * 4. `38699d1f...glb` -> `public/models/fallen_lord_rigged.glb` (26-bone Winged Demon Sovereign)
 *
 * For each model:
 * - Translates mesh vertices so feet/base sit flush on Y = 0 and centered on X/Z
 * - Optimizes oversized embedded 4K PNG textures to crisp 1024x1024 JPEGs (via ImageMagick `convert`)
 * - Computes smooth top-4 capsule-distance skinning weights (JOINTS_0 UNSIGNED_BYTE VEC4, WEIGHTS_0 FLOAT VEC4)
 *   with strict anatomical region/sector gating to prevent cross-limb bleeding
 * - Writes standard glTF 2.0 SkinnedMesh GLB + verification report + skeleton overlay PNG
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const PREVIEW_DIR = path.resolve('.playwright-cli/glb_preview');
fs.mkdirSync(PREVIEW_DIR, { recursive: true });
fs.mkdirSync(path.resolve('public/models'), { recursive: true });

// ---------------------------------------------------------------------------
// Geometry & PNG utilities
// ---------------------------------------------------------------------------
function pad4(buf) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

function distToSegment(px, py, pz, s) {
  const vx = s.bx - s.ax;
  const vy = s.by - s.ay;
  const vz = s.bz - s.az;
  const wx = px - s.ax;
  const wy = py - s.ay;
  const wz = pz - s.az;
  const c1 = vx * wx + vy * wy + vz * wz;
  if (c1 <= 0) return Math.hypot(wx, wy, wz);
  const c2 = vx * vx + vy * vy + vz * vz;
  if (c2 <= c1) return Math.hypot(px - s.bx, py - s.by, pz - s.bz);
  const t = c1 / c2;
  return Math.hypot(px - (s.ax + t * vx), py - (s.ay + t * vy), pz - (s.az + t * vz));
}

function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tb = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0);
  return Buffer.concat([len, tb, data, crc]);
}

function writeSkeletonOverlayPng(outPng, positions, vertCount, bones) {
  const W = 720;
  const H = 360;
  const img = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    img[i * 4] = 16;
    img[i * 4 + 1] = 18;
    img[i * 4 + 2] = 24;
    img[i * 4 + 3] = 255;
  }
  const setPx = (x, y, r, g, b) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const o = (y * W + x) * 4;
    img[o] = r;
    img[o + 1] = g;
    img[o + 2] = b;
    img[o + 3] = 255;
  };
  const drawLine = (x0, y0, x1, y1, r, g, b) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) setPx(x + dx, y + dy, r, g, b);
      }
    }
  };
  const drawDot = (cx, cy, rad, r, g, b) => {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy <= rad * rad) setPx(cx + dx, cy + dy, r, g, b);
      }
    }
  };

  let maxH = 0.01;
  let maxW = 0.01;
  for (let i = 0; i < vertCount; i += 4) {
    maxW = Math.max(maxW, Math.abs(positions[i * 3]), Math.abs(positions[i * 3 + 2]));
    maxH = Math.max(maxH, positions[i * 3 + 1]);
  }
  const scale = Math.min(285 / maxH, 155 / maxW);

  for (let i = 0; i < vertCount; i += 2) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    setPx(Math.round(180 + x * scale), Math.round(335 - y * scale), 78, 70, 84);
    setPx(Math.round(540 + z * scale), Math.round(335 - y * scale), 66, 78, 92);
  }
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    const fx = Math.round(180 + b.pos[0] * scale);
    const fy = Math.round(335 - b.pos[1] * scale);
    const sx = Math.round(540 + b.pos[2] * scale);
    const sy = Math.round(335 - b.pos[1] * scale);
    if (b.parent >= 0) {
      const p = bones[b.parent];
      drawLine(Math.round(180 + p.pos[0] * scale), Math.round(335 - p.pos[1] * scale), fx, fy, 45, 240, 180);
      drawLine(Math.round(540 + p.pos[2] * scale), Math.round(335 - p.pos[1] * scale), sx, sy, 45, 240, 180);
    }
  }
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    drawDot(Math.round(180 + b.pos[0] * scale), Math.round(335 - b.pos[1] * scale), 4, 255, 105, 55);
    drawDot(Math.round(540 + b.pos[2] * scale), Math.round(335 - b.pos[1] * scale), 4, 255, 105, 55);
  }

  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 4 + 1)] = 0;
    img.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  fs.writeFileSync(
    outPng,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', zlib.deflateSync(raw)),
      pngChunk('IEND', Buffer.alloc(0)),
    ])
  );
}

// ---------------------------------------------------------------------------
// Texture optimization: shrink >1.8MB embedded PNGs to crisp 1024x1024 JPEG
// while preserving glTF bufferView integrity cleanly by rebuilding BIN buffer!
// ---------------------------------------------------------------------------
function optimizeEmbeddedImages(json, srcBin, tag) {
  const imageBvIndices = new Set();
  for (const img of json.images || []) {
    if (img.bufferView !== undefined) imageBvIndices.add(img.bufferView);
  }

  const newParts = [];
  let cursor = 0;
  const newBufferViews = json.bufferViews.map((bv, idx) => {
    const start = bv.byteOffset || 0;
    let slice = srcBin.subarray(start, start + bv.byteLength);

    if (imageBvIndices.has(idx) && slice.length > 1_800_000) {
      const imgObj = json.images.find((im) => im.bufferView === idx);
      const isPng = (imgObj?.mimeType || '').includes('png');
      const tmpIn = path.join(PREVIEW_DIR, `tmp_${tag}_${idx}.${isPng ? 'png' : 'jpg'}`);
      const tmpOut = path.join(PREVIEW_DIR, `tmp_${tag}_${idx}_opt.jpg`);
      try {
        fs.writeFileSync(tmpIn, slice);
        execFileSync('convert', [tmpIn, '-resize', '1024x1024>', '-quality', '86', tmpOut], {
          stdio: 'ignore',
        });
        const optBuf = fs.readFileSync(tmpOut);
        if (optBuf.length > 1000 && optBuf.length < slice.length) {
          slice = optBuf;
          if (imgObj) imgObj.mimeType = 'image/jpeg';
        }
      } catch {
        // Keep original image buffer on any conversion failure
      } finally {
        try { fs.unlinkSync(tmpIn); } catch {}
        try { fs.unlinkSync(tmpOut); } catch {}
      }
    }

    const padded = pad4(Buffer.from(slice));
    const outBv = { ...bv, byteOffset: cursor, byteLength: slice.length };
    newParts.push(padded);
    cursor += padded.length;
    return outBv;
  });

  json.bufferViews = newBufferViews;
  return Buffer.concat(newParts);
}

// ---------------------------------------------------------------------------
// Generic Anatomical Rigging Engine
// ---------------------------------------------------------------------------
function rigGlbModel(config) {
  const { tag, inputFile, outputFile, rigName, bones, penaltyFn } = config;
  const srcBuf = fs.readFileSync(path.resolve(inputFile));
  if (srcBuf.toString('ascii', 0, 4) !== 'glTF') {
    throw new Error(`${inputFile} is not a valid GLB`);
  }
  const jsonLen = srcBuf.readUInt32LE(12);
  const json = JSON.parse(srcBuf.toString('utf8', 20, 20 + jsonLen));
  const binChunkHeader = 20 + jsonLen;
  const binLen = srcBuf.readUInt32LE(binChunkHeader);
  const srcBin = srcBuf.subarray(binChunkHeader + 8, binChunkHeader + 8 + binLen);

  // Rebuild BIN with optimized embedded textures first
  const newBinBase = optimizeEmbeddedImages(json, srcBin, tag);

  const prim = json.meshes[0].primitives[0];
  const posAcc = json.accessors[prim.attributes.POSITION];
  const posBv = json.bufferViews[posAcc.bufferView];
  const posByteStart = (posBv.byteOffset || 0) + (posAcc.byteOffset || 0);
  const vertCount = posAcc.count;

  // Ground to Y = 0 and center horizontally on X/Z
  const cxOff = -((posAcc.min[0] + posAcc.max[0]) * 0.5);
  const yOff = -posAcc.min[1];
  const czOff = -((posAcc.min[2] + posAcc.max[2]) * 0.5);

  const positions = new Float32Array(vertCount * 3);
  let newMinX = Infinity, newMinY = Infinity, newMinZ = Infinity;
  let newMaxX = -Infinity, newMaxY = -Infinity, newMaxZ = -Infinity;

  for (let i = 0; i < vertCount; i++) {
    const off = posByteStart + i * 12;
    const x = newBinBase.readFloatLE(off) + cxOff;
    const y = newBinBase.readFloatLE(off + 4) + yOff;
    const z = newBinBase.readFloatLE(off + 8) + czOff;
    newBinBase.writeFloatLE(x, off);
    newBinBase.writeFloatLE(y, off + 4);
    newBinBase.writeFloatLE(z, off + 8);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    if (x < newMinX) newMinX = x;
    if (y < newMinY) newMinY = y;
    if (z < newMinZ) newMinZ = z;
    if (x > newMaxX) newMaxX = x;
    if (y > newMaxY) newMaxY = y;
    if (z > newMaxZ) newMaxZ = z;
  }
  posAcc.min = [newMinX, newMinY, newMinZ];
  posAcc.max = [newMaxX, newMaxY, newMaxZ];

  // Build capsule segments for skinning bones (index 1..N-1)
  const segments = bones.map((b, idx) => {
    if (idx === 0) return null;
    const p = b.pos;
    if (b.tip) {
      return { ax: p[0], ay: p[1], az: p[2], bx: b.tip[0], by: b.tip[1], bz: b.tip[2] };
    }
    const child = bones.find((c) => c.parent === idx && c.region === b.region);
    if (child) {
      return { ax: p[0], ay: p[1], az: p[2], bx: child.pos[0], by: child.pos[1], bz: child.pos[2] };
    }
    const par = bones[b.parent].pos;
    const dx = p[0] - par[0];
    const dy = p[1] - par[1];
    const dz = p[2] - par[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ext = b.ext ?? 0.14;
    return {
      ax: p[0],
      ay: p[1],
      az: p[2],
      bx: p[0] + (dx / len) * ext,
      by: p[1] + (dy / len) * ext,
      bz: p[2] + (dz / len) * ext,
    };
  });

  // Compute smooth normalized top-4 JOINTS_0 & WEIGHTS_0
  const jointsBuf = Buffer.alloc(vertCount * 4);
  const weightsBuf = Buffer.alloc(vertCount * 16);
  const boneVertCounts = new Int32Array(bones.length);
  let maxWeightErr = 0;

  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];

    let j0 = 1, j1 = 2, j2 = 3, j3 = 4;
    let w0 = 0, w1 = 0, w2 = 0, w3 = 0;

    for (let bi = 1; bi < bones.length; bi++) {
      const b = bones[bi];
      const penalty = penaltyFn(x, y, z, b);
      if (penalty >= 1e5) continue;

      const d = distToSegment(x, y, z, segments[bi]) + penalty;
      const w = 1.0 / Math.pow(d + 0.025, 3.2);

      if (w > w0) {
        w3 = w2; j3 = j2;
        w2 = w1; j2 = j1;
        w1 = w0; j1 = j0;
        w0 = w;  j0 = bi;
      } else if (w > w1) {
        w3 = w2; j3 = j2;
        w2 = w1; j2 = j1;
        w1 = w;  j1 = bi;
      } else if (w > w2) {
        w3 = w2; j3 = j2;
        w2 = w;  j2 = bi;
      } else if (w > w3) {
        w3 = w;  j3 = bi;
      }
    }

    const sum = w0 + w1 + w2 + w3 || 1;
    const nw0 = w0 / sum;
    const nw1 = w1 / sum;
    const nw2 = w2 / sum;
    const nw3 = w3 / sum;
    const err = Math.abs(nw0 + nw1 + nw2 + nw3 - 1);
    if (err > maxWeightErr) maxWeightErr = err;

    boneVertCounts[j0]++;
    const jOff = i * 4;
    jointsBuf[jOff] = j0;
    jointsBuf[jOff + 1] = j1;
    jointsBuf[jOff + 2] = j2;
    jointsBuf[jOff + 3] = j3;

    const wOff = i * 16;
    weightsBuf.writeFloatLE(nw0, wOff);
    weightsBuf.writeFloatLE(nw1, wOff + 4);
    weightsBuf.writeFloatLE(nw2, wOff + 8);
    weightsBuf.writeFloatLE(nw3, wOff + 12);
  }

  // Inverse Bind Matrices (translation(-pos))
  const ibmBuf = Buffer.alloc(bones.length * 64);
  for (let i = 0; i < bones.length; i++) {
    const [x, y, z] = bones[i].pos;
    const o = i * 64;
    ibmBuf.writeFloatLE(1, o + 0);
    ibmBuf.writeFloatLE(1, o + 20);
    ibmBuf.writeFloatLE(1, o + 40);
    ibmBuf.writeFloatLE(-x, o + 48);
    ibmBuf.writeFloatLE(-y, o + 52);
    ibmBuf.writeFloatLE(-z, o + 56);
    ibmBuf.writeFloatLE(1, o + 60);
  }

  const basePadded = pad4(newBinBase);
  const jointsOffset = basePadded.length;
  const jointsPadded = pad4(jointsBuf);
  const weightsOffset = jointsOffset + jointsPadded.length;
  const weightsPadded = pad4(weightsBuf);
  const ibmOffset = weightsOffset + weightsPadded.length;
  const ibmPadded = pad4(ibmBuf);

  const finalBin = Buffer.concat([basePadded, jointsPadded, weightsPadded, ibmPadded]);
  json.buffers[0].byteLength = finalBin.length;

  const jointsBvIdx = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset: jointsOffset, byteLength: jointsBuf.length, target: 34962 });
  const weightsBvIdx = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset: weightsOffset, byteLength: weightsBuf.length, target: 34962 });
  const ibmBvIdx = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset: ibmOffset, byteLength: ibmBuf.length });

  const jointsAccIdx = json.accessors.length;
  json.accessors.push({ bufferView: jointsBvIdx, byteOffset: 0, componentType: 5121, count: vertCount, type: 'VEC4' });
  const weightsAccIdx = json.accessors.length;
  json.accessors.push({ bufferView: weightsBvIdx, byteOffset: 0, componentType: 5126, count: vertCount, type: 'VEC4' });
  const ibmAccIdx = json.accessors.length;
  json.accessors.push({ bufferView: ibmBvIdx, byteOffset: 0, componentType: 5126, count: bones.length, type: 'MAT4' });

  prim.attributes.JOINTS_0 = jointsAccIdx;
  prim.attributes.WEIGHTS_0 = weightsAccIdx;

  const boneNodeStart = json.nodes.length;
  const jointNodeIndices = [];
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    jointNodeIndices.push(boneNodeStart + i);
    let tx = b.pos[0];
    let ty = b.pos[1];
    let tz = b.pos[2];
    if (b.parent >= 0) {
      const pp = bones[b.parent].pos;
      tx -= pp[0];
      ty -= pp[1];
      tz -= pp[2];
    }
    const childIndices = [];
    for (let c = 0; c < bones.length; c++) {
      if (bones[c].parent === i) childIndices.push(boneNodeStart + c);
    }
    const nodeObj = { name: b.name, translation: [tx, ty, tz] };
    if (childIndices.length > 0) nodeObj.children = childIndices;
    json.nodes.push(nodeObj);
  }

  json.skins = [
    {
      name: rigName,
      inverseBindMatrices: ibmAccIdx,
      skeleton: boneNodeStart,
      joints: jointNodeIndices,
    },
  ];
  json.nodes[0].skin = 0;
  const sceneNodes = json.scenes[0].nodes;
  if (!sceneNodes.includes(boneNodeStart)) sceneNodes.push(boneNodeStart);

  let jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const jPad = (4 - (jsonBytes.length % 4)) % 4;
  if (jPad > 0) jsonBytes = Buffer.concat([jsonBytes, Buffer.from(' '.repeat(jPad), 'utf8')]);

  const totalLen = 12 + 8 + jsonBytes.length + 8 + finalBin.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 4, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const c0Hdr = Buffer.alloc(8);
  c0Hdr.writeUInt32LE(jsonBytes.length, 0);
  c0Hdr.writeUInt32LE(0x4e4f534a, 4);

  const c1Hdr = Buffer.alloc(8);
  c1Hdr.writeUInt32LE(finalBin.length, 0);
  c1Hdr.writeUInt32LE(0x004e4942, 4);

  const outPath = path.resolve(outputFile);
  fs.writeFileSync(outPath, Buffer.concat([header, c0Hdr, jsonBytes, c1Hdr, finalBin]));

  const overlayPath = path.join(PREVIEW_DIR, `${tag}_rig_overlay.png`);
  writeSkeletonOverlayPng(overlayPath, positions, vertCount, bones);

  console.log(
    `[OK] ${tag} -> ${outputFile} (${(fs.statSync(outPath).size / 1e6).toFixed(2)} MB, ${bones.length} bones, ${vertCount} verts, err=${maxWeightErr.toExponential(2)})`
  );
}

// ============================================================================
// 1. BOSS I: 终焉·混沌之龙 (`44.glb`) — 26-Bone Winged Chaos Dragon Rig
// Grounded bbox: X [-1.0..1.0], Y [0.0..1.36], Z [-0.81..0.81] (+Z = snout)
// ============================================================================
rigGlbModel({
  tag: 'chaos_dragon',
  inputFile: '44.glb',
  outputFile: 'public/models/chaos_dragon_rigged.glb',
  rigName: 'ChaosDragonRig',
  bones: [
    { name: 'root',      parent: -1, pos: [ 0.00, 0.00,  0.00], region: 'root' },
    { name: 'hip',       parent:  0, pos: [ 0.00, 0.44, -0.02], region: 'torso' },
    { name: 'spine_01',  parent:  1, pos: [ 0.00, 0.68,  0.10], region: 'torso' },
    { name: 'spine_02',  parent:  2, pos: [ 0.00, 0.88,  0.22], region: 'torso' },
    { name: 'neck',      parent:  3, pos: [ 0.00, 1.04,  0.34], region: 'head' },
    { name: 'head',      parent:  4, pos: [ 0.00, 1.12,  0.54], region: 'head', tip: [0.0, 1.12, 0.78] },
    { name: 'jaw',       parent:  5, pos: [ 0.00, 0.94,  0.56], region: 'jaw',  tip: [0.0, 0.90, 0.74] },

    { name: 'tail_01',   parent:  1, pos: [ 0.00, 0.34, -0.24], region: 'tail' },
    { name: 'tail_02',   parent:  7, pos: [ 0.08, 0.18, -0.50], region: 'tail' },
    { name: 'tail_03',   parent:  8, pos: [ 0.28, 0.10, -0.74], region: 'tail', tip: [0.56, 0.08, -0.78] },

    { name: 'wing_l_01', parent:  3, pos: [-0.26, 0.94,  0.08], region: 'wing_l' },
    { name: 'wing_l_02', parent: 10, pos: [-0.58, 1.14, -0.10], region: 'wing_l' },
    { name: 'wing_l_03', parent: 11, pos: [-0.88, 0.72, -0.16], region: 'wing_l', tip: [-0.96, 0.36, -0.18] },

    { name: 'wing_r_01', parent:  3, pos: [ 0.26, 0.94,  0.08], region: 'wing_r' },
    { name: 'wing_r_02', parent: 13, pos: [ 0.58, 1.14, -0.10], region: 'wing_r' },
    { name: 'wing_r_03', parent: 14, pos: [ 0.88, 0.72, -0.16], region: 'wing_r', tip: [ 0.96, 0.36, -0.18] },

    { name: 'arm_l_01',  parent:  3, pos: [-0.26, 0.78,  0.26], region: 'arm_l' },
    { name: 'arm_l_02',  parent: 16, pos: [-0.34, 0.52,  0.42], region: 'arm_l', tip: [-0.36, 0.44, 0.54] },

    { name: 'arm_r_01',  parent:  3, pos: [ 0.26, 0.78,  0.26], region: 'arm_r' },
    { name: 'arm_r_02',  parent: 18, pos: [ 0.34, 0.52,  0.42], region: 'arm_r', tip: [ 0.36, 0.44, 0.54] },

    { name: 'leg_l_01',  parent:  1, pos: [-0.24, 0.44,  0.04], region: 'leg_l' },
    { name: 'leg_l_02',  parent: 20, pos: [-0.28, 0.22,  0.00], region: 'leg_l' },
    { name: 'foot_l',    parent: 21, pos: [-0.28, 0.05,  0.14], region: 'leg_l', tip: [-0.28, 0.04, 0.28] },

    { name: 'leg_r_01',  parent:  1, pos: [ 0.24, 0.44,  0.04], region: 'leg_r' },
    { name: 'leg_r_02',  parent: 23, pos: [ 0.28, 0.22,  0.00], region: 'leg_r' },
    { name: 'foot_r',    parent: 24, pos: [ 0.28, 0.05,  0.14], region: 'leg_r', tip: [ 0.28, 0.04, 0.28] },
  ],
  penaltyFn: (x, y, z, b) => {
    const r = b.region;
    if ((r === 'wing_l' || r === 'arm_l' || r === 'leg_l') && x > 0.02) return 1e6;
    if ((r === 'wing_r' || r === 'arm_r' || r === 'leg_r') && x < -0.02) return 1e6;
    let p = 0;
    if ((r === 'wing_l' || r === 'wing_r') && (Math.abs(x) < 0.22 || z > 0.26)) p += 0.55;
    if ((r === 'arm_l' || r === 'arm_r') && (Math.abs(x) > 0.48 || z < 0.14)) p += 0.48;
    if ((r === 'leg_l' || r === 'leg_r') && (y > 0.58 || Math.abs(x) > 0.48 || z < -0.22)) p += 0.48;
    if (r === 'tail' && (z > -0.10 || y > 0.48)) p += 0.52;
    if ((r === 'head' || r === 'jaw') && (y < 0.84 || z < 0.20)) p += 0.45;
    if (r === 'jaw' && y > 1.04) p += 0.35;
    return p;
  },
});

// ============================================================================
// 2. BOSS V: 深渊之母·纳西特拉 (`88124e92...glb`) — 26-Bone Eldritch Tentacle Rig
// Grounded bbox: X [-1.0..1.0], Y [0.0..1.54], Z [-0.79..0.79] (+Z = face/front)
// 5 core bones + 7 radial 3-segment tentacle chains (21 tentacle bones) = 26 bones!
// ============================================================================
const MOTHER_TENTACLE_ANGLES = [
  -2.65, -1.88, -1.10, -0.35, 0.35, 1.10, 1.88,
];
const motherBones = [
  { name: 'root',     parent: -1, pos: [0.00, 0.00, 0.00], region: 'root' },
  { name: 'hip',      parent:  0, pos: [0.00, 0.52, 0.00], region: 'core' },
  { name: 'spine_01', parent:  1, pos: [0.00, 0.86, 0.04], region: 'core' },
  { name: 'spine_02', parent:  2, pos: [0.00, 1.18, 0.08], region: 'core' },
  { name: 'head',     parent:  3, pos: [0.00, 1.38, 0.12], region: 'head', tip: [0.0, 1.52, 0.22] },
];
MOTHER_TENTACLE_ANGLES.forEach((ang, idx) => {
  // Angle 0 = +Z (front), +/-PI/2 = +/-X (sides), +/-PI = -Z (rear)
  const ux = Math.sin(ang);
  const uz = Math.cos(ang);
  const isLower = idx % 2 === 1;
  const baseY = isLower ? 0.56 : 0.92;
  const midY = isLower ? 0.30 : 0.72;
  const tipY = isLower ? 0.08 : 0.42;
  const pA = [ux * 0.28, baseY, uz * 0.26];
  const pB = [ux * 0.62, midY, uz * 0.54];
  const pC = [ux * 0.92, tipY, uz * 0.72];
  const parentIdx = isLower ? 1 : 2;
  const iA = motherBones.length;
  motherBones.push({ name: `tent_${idx}_a`, parent: parentIdx, pos: pA, region: `tent_${idx}`, ang, isLower });
  motherBones.push({ name: `tent_${idx}_b`, parent: iA,        pos: pB, region: `tent_${idx}`, ang, isLower });
  motherBones.push({ name: `tent_${idx}_c`, parent: iA + 1,    pos: pC, region: `tent_${idx}`, ang, isLower, ext: 0.16 });
});

rigGlbModel({
  tag: 'abyss_mother',
  inputFile: '88124e92849786aabbaa2bf6bd81528a95d59d2487b2e8e5fefc0e097e44c216.glb',
  outputFile: 'public/models/abyss_mother_rigged.glb',
  rigName: 'AbyssMotherRig',
  bones: motherBones,
  penaltyFn: (x, y, z, b) => {
    const r = b.region;
    const rad = Math.hypot(x, z);
    if (r === 'core' || r === 'head') {
      return rad > 0.36 ? (rad - 0.36) * 1.4 : 0;
    }
    if (r.startsWith('tent_')) {
      const vAng = Math.atan2(x, z);
      let diff = Math.abs(vAng - b.ang);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff > 1.15) return 1e6; // Hard angular sector gate so tentacles never pull opposite side!
      let p = diff * 0.35;
      if (rad < 0.22) p += 0.35;
      if (b.isLower && y > 0.78) p += 0.32;
      if (!b.isLower && y < 0.36) p += 0.28;
      return p;
    }
    return 0;
  },
});

// ============================================================================
// 3. BOSS VII: 墓穴之王·戈尔瑟克 (`3D 模型 2.glb`) — 24-Bone Skeletal Greatsword King Rig
// Grounded bbox: X [-0.60..0.60], Y [0.0..2.00], Z [-0.50..0.50] (+Z = front, sword at +X)
// ============================================================================
rigGlbModel({
  tag: 'crypt_king',
  inputFile: '3D 模型 2.glb',
  outputFile: 'public/models/crypt_king_rigged.glb',
  rigName: 'CryptKingRig',
  bones: [
    { name: 'root',       parent: -1, pos: [ 0.00, 0.00,  0.00], region: 'root' },
    { name: 'hip',        parent:  0, pos: [ 0.00, 0.94,  0.02], region: 'torso' },
    { name: 'spine_01',   parent:  1, pos: [ 0.00, 1.18,  0.04], region: 'torso' },
    { name: 'spine_02',   parent:  2, pos: [ 0.00, 1.44,  0.04], region: 'torso' },
    { name: 'neck',       parent:  3, pos: [ 0.00, 1.62,  0.06], region: 'head' },
    { name: 'head',       parent:  4, pos: [ 0.00, 1.78,  0.08], region: 'head', tip: [0.0, 1.98, 0.08] },

    { name: 'cloak_01',   parent:  3, pos: [ 0.00, 1.32, -0.22], region: 'cloak' },
    { name: 'cloak_02',   parent:  6, pos: [ 0.00, 0.72, -0.34], region: 'cloak', tip: [0.0, 0.22, -0.42] },

    // Right arm (-X in front view, free armored gauntlet)
    { name: 'shoulder_r', parent:  3, pos: [-0.24, 1.50,  0.04], region: 'arm_r' },
    { name: 'arm_r_01',   parent:  8, pos: [-0.34, 1.24,  0.06], region: 'arm_r' },
    { name: 'arm_r_02',   parent:  9, pos: [-0.36, 0.96,  0.12], region: 'arm_r' },
    { name: 'hand_r',     parent: 10, pos: [-0.36, 0.80,  0.14], region: 'arm_r', ext: 0.12 },

    // Left arm (+X in front view, gripping the colossal planted runic greatsword!)
    { name: 'shoulder_l', parent:  3, pos: [ 0.24, 1.50,  0.04], region: 'arm_l' },
    { name: 'arm_l_01',   parent: 12, pos: [ 0.34, 1.28,  0.12], region: 'arm_l' },
    { name: 'hand_l',     parent: 13, pos: [ 0.42, 1.24,  0.26], region: 'arm_l' },
    { name: 'sword_mid',  parent: 14, pos: [ 0.44, 0.78,  0.28], region: 'sword' },
    { name: 'sword_tip',  parent: 15, pos: [ 0.44, 0.12,  0.28], region: 'sword', tip: [0.44, 0.02, 0.28] },
    { name: 'sword_hilt', parent: 14, pos: [ 0.44, 1.56,  0.28], region: 'sword', tip: [0.44, 1.66, 0.28] },

    { name: 'leg_r_01',   parent:  1, pos: [-0.15, 0.82,  0.02], region: 'leg_r' },
    { name: 'leg_r_02',   parent: 18, pos: [-0.16, 0.44,  0.04], region: 'leg_r' },
    { name: 'foot_r',     parent: 19, pos: [-0.18, 0.08,  0.10], region: 'leg_r', tip: [-0.18, 0.05, 0.22] },

    { name: 'leg_l_01',   parent:  1, pos: [ 0.15, 0.82,  0.02], region: 'leg_l' },
    { name: 'leg_l_02',   parent: 21, pos: [ 0.16, 0.44,  0.04], region: 'leg_l' },
    { name: 'foot_l',     parent: 22, pos: [ 0.18, 0.08,  0.10], region: 'leg_l', tip: [ 0.18, 0.05, 0.22] },
  ],
  penaltyFn: (x, y, z, b) => {
    const r = b.region;
    if ((r === 'arm_r' || r === 'leg_r') && x > 0.02) return 1e6;
    if ((r === 'arm_l' || r === 'leg_l' || r === 'sword') && x < -0.02) return 1e6;
    let p = 0;
    if (r === 'cloak' && z > -0.10) p += 0.55;
    if ((r === 'leg_l' || r === 'leg_r') && (y > 0.96 || z < -0.18 || x > 0.30)) p += 0.48;
    if (r === 'sword' && (x < 0.28 || z < 0.08)) p += 0.45;
    if (r === 'arm_r' && (x > -0.18 || y < 0.70 || z < -0.12)) p += 0.42;
    if (r === 'arm_l' && (x < 0.18 || y < 1.05 || z < -0.10)) p += 0.42;
    if (r === 'head' && y < 1.54) p += 0.45;
    return p;
  },
});

// ============================================================================
// 4. BOSS III: 失落的城主·瓦尔基斯 (`38699d1f...glb`) — 26-Bone Winged Demon Sovereign Rig
// Grounded bbox: X [-1.0..1.0], Y [0.0..1.55], Z [-0.47..0.47] (+Z = front)
// ============================================================================
rigGlbModel({
  tag: 'fallen_lord',
  inputFile: '38699d1fdceb452da29446df4ee4a54d74fdb4dda13be294cd0afd8a7654c040.glb',
  outputFile: 'public/models/fallen_lord_rigged.glb',
  rigName: 'FallenDemonLordRig',
  bones: [
    { name: 'root',      parent: -1, pos: [ 0.00, 0.00,  0.22], region: 'root' },
    { name: 'hip',       parent:  0, pos: [ 0.00, 0.72,  0.24], region: 'torso' },
    { name: 'spine_01',  parent:  1, pos: [ 0.00, 0.94,  0.26], region: 'torso' },
    { name: 'spine_02',  parent:  2, pos: [ 0.00, 1.14,  0.26], region: 'torso' },
    { name: 'neck',      parent:  3, pos: [ 0.00, 1.26,  0.27], region: 'head' },
    { name: 'head',      parent:  4, pos: [ 0.00, 1.38,  0.28], region: 'head', tip: [0.0, 1.54, 0.28] },

    { name: 'tail_01',   parent:  1, pos: [ 0.00, 0.62,  0.10], region: 'tail' },
    { name: 'tail_02',   parent:  6, pos: [ 0.06, 0.34, -0.14], region: 'tail' },
    { name: 'tail_03',   parent:  7, pos: [ 0.32, 0.14, -0.36], region: 'tail', tip: [0.56, 0.10, -0.44] },

    { name: 'wing_l_01', parent:  3, pos: [-0.26, 1.14,  0.10], region: 'wing_l' },
    { name: 'wing_l_02', parent:  9, pos: [-0.62, 1.30, -0.02], region: 'wing_l' },
    { name: 'wing_l_03', parent: 10, pos: [-0.90, 0.76, -0.04], region: 'wing_l', tip: [-0.96, 0.34, -0.06] },

    { name: 'wing_r_01', parent:  3, pos: [ 0.26, 1.14,  0.10], region: 'wing_r' },
    { name: 'wing_r_02', parent: 12, pos: [ 0.62, 1.30, -0.02], region: 'wing_r' },
    { name: 'wing_r_03', parent: 13, pos: [ 0.90, 0.76, -0.04], region: 'wing_r', tip: [ 0.96, 0.34, -0.06] },

    { name: 'arm_l_01',  parent:  3, pos: [-0.22, 1.14,  0.26], region: 'arm_l' },
    { name: 'arm_l_02',  parent: 15, pos: [-0.28, 0.84,  0.28], region: 'arm_l', tip: [-0.30, 0.66, 0.30] },

    { name: 'arm_r_01',  parent:  3, pos: [ 0.22, 1.14,  0.26], region: 'arm_r' },
    { name: 'arm_r_02',  parent: 17, pos: [ 0.28, 0.84,  0.28], region: 'arm_r', tip: [ 0.30, 0.66, 0.30] },

    { name: 'leg_l_01',  parent:  1, pos: [-0.14, 0.64,  0.25], region: 'leg_l' },
    { name: 'leg_l_02',  parent: 19, pos: [-0.15, 0.34,  0.25], region: 'leg_l' },
    { name: 'foot_l',    parent: 20, pos: [-0.16, 0.06,  0.30], region: 'leg_l', tip: [-0.16, 0.04, 0.38] },

    { name: 'leg_r_01',  parent:  1, pos: [ 0.14, 0.64,  0.25], region: 'leg_r' },
    { name: 'leg_r_02',  parent: 22, pos: [ 0.15, 0.34,  0.25], region: 'leg_r' },
    { name: 'foot_r',    parent: 23, pos: [ 0.16, 0.06,  0.30], region: 'leg_r', tip: [ 0.16, 0.04, 0.38] },

    { name: 'skirt_tail', parent: 1, pos: [ 0.00, 0.44,  0.24], region: 'torso', ext: 0.20 },
  ],
  penaltyFn: (x, y, z, b) => {
    const r = b.region;
    if ((r === 'wing_l' || r === 'arm_l' || r === 'leg_l') && x > 0.02) return 1e6;
    if ((r === 'wing_r' || r === 'arm_r' || r === 'leg_r') && x < -0.02) return 1e6;
    let p = 0;
    if ((r === 'wing_l' || r === 'wing_r') && (Math.abs(x) < 0.24 || z > 0.20)) p += 0.58;
    if ((r === 'arm_l' || r === 'arm_r') && (Math.abs(x) > 0.38 || z < 0.14)) p += 0.48;
    if ((r === 'leg_l' || r === 'leg_r') && (y > 0.74 || Math.abs(x) > 0.32 || z < 0.10)) p += 0.50;
    if (r === 'tail' && (z > 0.12 || y > 0.72)) p += 0.50;
    if (r === 'head' && y < 1.22) p += 0.45;
    return p;
  },
});

console.log('All 4 Dark Abyss Boss GLBs rigged successfully!');
