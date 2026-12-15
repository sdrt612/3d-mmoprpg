/**
 * Anatomical 22-bone glTF 2.0 Auto-Rigger for `crab_compressed.glb`.
 *
 * Reads the unrigged glTF 2.0 binary (`crab_compressed.glb`), translates the mesh so its feet rest
 * flush on Y = 0, constructs a 22-bone quadruped armored-behemoth skeleton matching the exact
 * anatomical landmarks of the mesh (spine, jaw/horns, 4 limbs, spiked mace tail), computes smooth
 * capsule-segment distance skinning weights (JOINTS_0, WEIGHTS_0, normalized to 1.0) with anatomical
 * region gating (preventing cross-limb bleeding), and writes a standard glTF 2.0 SkinnedMesh GLB
 * (`public/models/crab_rigged.glb`) plus a skeleton verification report.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const INPUT_GLB = path.resolve('crab_compressed.glb');
const OUTPUT_GLB = path.resolve('public/models/crab_rigged.glb');
const REPORT_PATH = path.resolve('public/models/crab_rig_report.json');
const PREVIEW_PNG = path.resolve('.playwright-cli/crab_skeleton_overlay.png');

// ---------------------------------------------------------------------------
// 1. Parse source GLB
// ---------------------------------------------------------------------------
const srcBuf = fs.readFileSync(INPUT_GLB);
if (srcBuf.toString('ascii', 0, 4) !== 'glTF') {
  throw new Error('Input file is not a valid GLB');
}
const jsonLen = srcBuf.readUInt32LE(12);
const json = JSON.parse(srcBuf.toString('utf8', 20, 20 + jsonLen));
const binChunkHeader = 20 + jsonLen;
const binLen = srcBuf.readUInt32LE(binChunkHeader);
const binStart = binChunkHeader + 8;
const srcBin = srcBuf.subarray(binStart, binStart + binLen);

const prim = json.meshes[0].primitives[0];
const posAcc = json.accessors[prim.attributes.POSITION];
const posBv = json.bufferViews[posAcc.bufferView];
const posByteStart = (posBv.byteOffset || 0) + (posAcc.byteOffset || 0);
const vertCount = posAcc.count;

// Copy source binary so we can shift Y in-place to ground the mesh cleanly at Y = 0
const newBinBase = Buffer.from(srcBin);
const minY = posAcc.min[1]; // ~ -0.56484
const yOffset = -minY;

const positions = new Float32Array(vertCount * 3);
let newMinX = Infinity, newMinY = Infinity, newMinZ = Infinity;
let newMaxX = -Infinity, newMaxY = -Infinity, newMaxZ = -Infinity;

for (let i = 0; i < vertCount; i++) {
  const off = posByteStart + i * 12;
  const x = newBinBase.readFloatLE(off);
  const y = newBinBase.readFloatLE(off + 4) + yOffset;
  const z = newBinBase.readFloatLE(off + 8);
  newBinBase.writeFloatLE(y, off + 4);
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

// ---------------------------------------------------------------------------
// 2. Define 22-bone anatomical skeleton (world-space rest positions after Y shift)
//    yOffset ≈ +0.565, so total height is 0.00 .. 1.133, Z is -1.00 (tail) .. +1.00 (horns)
// ---------------------------------------------------------------------------
const BONES = [
  { name: 'root',     parent: -1, pos: [ 0.00, 0.00,  0.00], region: 'root' },
  { name: 'hip',      parent:  0, pos: [ 0.00, 0.58, -0.26], region: 'torso' },
  { name: 'spine_01', parent:  1, pos: [ 0.00, 0.72,  0.00], region: 'torso' },
  { name: 'spine_02', parent:  2, pos: [ 0.00, 0.80,  0.26], region: 'torso' },
  { name: 'neck',     parent:  3, pos: [ 0.00, 0.76,  0.46], region: 'head' },
  { name: 'head',     parent:  4, pos: [ 0.00, 0.76,  0.64], region: 'head' },
  { name: 'jaw',      parent:  5, pos: [ 0.00, 0.52,  0.66], region: 'jaw' },

  { name: 'tail_01',  parent:  1, pos: [ 0.00, 0.48, -0.48], region: 'tail' },
  { name: 'tail_02',  parent:  7, pos: [ 0.00, 0.30, -0.68], region: 'tail' },
  { name: 'tail_03',  parent:  8, pos: [ 0.00, 0.18, -0.88], region: 'tail' },

  { name: 'upper_fl', parent:  3, pos: [-0.34, 0.64,  0.28], region: 'fl' },
  { name: 'lower_fl', parent: 10, pos: [-0.40, 0.35,  0.44], region: 'fl' },
  { name: 'paw_fl',   parent: 11, pos: [-0.38, 0.08,  0.58], region: 'fl' },

  { name: 'upper_fr', parent:  3, pos: [ 0.34, 0.64,  0.28], region: 'fr' },
  { name: 'lower_fr', parent: 13, pos: [ 0.40, 0.35,  0.44], region: 'fr' },
  { name: 'paw_fr',   parent: 14, pos: [ 0.38, 0.08,  0.58], region: 'fr' },

  { name: 'thigh_bl', parent:  1, pos: [-0.23, 0.46, -0.26], region: 'bl' },
  { name: 'shin_bl',  parent: 16, pos: [-0.24, 0.23, -0.35], region: 'bl' },
  { name: 'paw_bl',   parent: 17, pos: [-0.25, 0.06, -0.26], region: 'bl' },

  { name: 'thigh_br', parent:  1, pos: [ 0.23, 0.46, -0.26], region: 'br' },
  { name: 'shin_br',  parent: 19, pos: [ 0.24, 0.23, -0.35], region: 'br' },
  { name: 'paw_br',   parent: 20, pos: [ 0.25, 0.06, -0.26], region: 'br' },
];

// Define capsule segments for each skinning bone (index 1..21; root=0 is ground anchor)
// Each bone has a segment [ax,ay,az] -> [bx,by,bz] representing the anatomical limb/body section it controls.
const SEGMENTS = BONES.map((b, idx) => {
  if (idx === 0) return null; // root does not receive direct vertex weights
  const p = b.pos;
  // Find first child in same region, or extend slightly along parent->self direction
  const child = BONES.find((c) => c.parent === idx && c.region === b.region);
  if (child) {
    return { ax: p[0], ay: p[1], az: p[2], bx: child.pos[0], by: child.pos[1], bz: child.pos[2] };
  }
  const par = BONES[b.parent].pos;
  const dx = p[0] - par[0];
  const dy = p[1] - par[1];
  const dz = p[2] - par[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ext = b.name === 'head' ? 0.24 : b.name === 'tail_03' ? 0.14 : 0.08;
  return {
    ax: p[0],
    ay: p[1],
    az: p[2],
    bx: p[0] + (dx / len) * ext,
    by: p[1] + (dy / len) * ext,
    bz: p[2] + (dz / len) * ext,
  };
});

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

// ---------------------------------------------------------------------------
// 3. Compute normalized top-4 JOINTS_0 (UNSIGNED_BYTE VEC4) & WEIGHTS_0 (FLOAT VEC4)
//    with anatomical region gating so limbs/tail/jaw deform cleanly without cross-bleeding!
// ---------------------------------------------------------------------------
const jointsBuf = Buffer.alloc(vertCount * 4); // uint8 x 4
const weightsBuf = Buffer.alloc(vertCount * 16); // float32 x 4

const boneVertCounts = new Int32Array(BONES.length);
let maxWeightErr = 0;

for (let i = 0; i < vertCount; i++) {
  const x = positions[i * 3];
  const y = positions[i * 3 + 1];
  const z = positions[i * 3 + 2];

  // Top-4 candidate tracker
  let j0 = 1, j1 = 2, j2 = 3, j3 = 4;
  let w0 = 0, w1 = 0, w2 = 0, w3 = 0;

  for (let bi = 1; bi < BONES.length; bi++) {
    const b = BONES[bi];
    const reg = b.region;

    // Anatomical gating to prevent limb-to-limb / tail-to-leg / head-to-paw cross-bleeding
    let penalty = 0;
    if (reg === 'fl' && x > 0.04) continue;
    if (reg === 'fr' && x < -0.04) continue;
    if (reg === 'bl' && x > 0.04) continue;
    if (reg === 'br' && x < -0.04) continue;
    if ((reg === 'fl' || reg === 'fr') && z < -0.05) penalty += 0.35;
    if ((reg === 'bl' || reg === 'br') && z > 0.05) penalty += 0.35;
    if (reg === 'tail' && (z > -0.30 || Math.abs(x) > 0.22)) penalty += 0.45;
    if ((reg === 'head' || reg === 'jaw') && z < 0.30) penalty += 0.40;
    if (reg === 'jaw' && y > 0.65) penalty += 0.35;

    const d = distToSegment(x, y, z, SEGMENTS[bi]) + penalty;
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

// ---------------------------------------------------------------------------
// 4. Build Inverse Bind Matrices (22 x mat4 column-major float32)
//    Since all joints have identity rotation & scale in rest pose,
//    IBM = translation(-worldPos.x, -worldPos.y, -worldPos.z)
// ---------------------------------------------------------------------------
const ibmBuf = Buffer.alloc(BONES.length * 64);
for (let i = 0; i < BONES.length; i++) {
  const [x, y, z] = BONES[i].pos;
  const o = i * 64;
  // Column-major identity with translation in col 3 (indices 12, 13, 14)
  ibmBuf.writeFloatLE(1, o + 0);
  ibmBuf.writeFloatLE(1, o + 20);
  ibmBuf.writeFloatLE(1, o + 40);
  ibmBuf.writeFloatLE(-x, o + 48);
  ibmBuf.writeFloatLE(-y, o + 52);
  ibmBuf.writeFloatLE(-z, o + 56);
  ibmBuf.writeFloatLE(1, o + 60);
}

// ---------------------------------------------------------------------------
// 5. Append new bufferViews, accessors, skin & bone nodes to glTF JSON
// ---------------------------------------------------------------------------
function pad4(buf) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)]);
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
json.bufferViews.push({
  buffer: 0,
  byteOffset: jointsOffset,
  byteLength: jointsBuf.length,
  target: 34962,
});
const weightsBvIdx = json.bufferViews.length;
json.bufferViews.push({
  buffer: 0,
  byteOffset: weightsOffset,
  byteLength: weightsBuf.length,
  target: 34962,
});
const ibmBvIdx = json.bufferViews.length;
json.bufferViews.push({
  buffer: 0,
  byteOffset: ibmOffset,
  byteLength: ibmBuf.length,
});

const jointsAccIdx = json.accessors.length;
json.accessors.push({
  bufferView: jointsBvIdx,
  byteOffset: 0,
  componentType: 5121, // UNSIGNED_BYTE
  count: vertCount,
  type: 'VEC4',
});
const weightsAccIdx = json.accessors.length;
json.accessors.push({
  bufferView: weightsBvIdx,
  byteOffset: 0,
  componentType: 5126, // FLOAT
  count: vertCount,
  type: 'VEC4',
});
const ibmAccIdx = json.accessors.length;
json.accessors.push({
  bufferView: ibmBvIdx,
  byteOffset: 0,
  componentType: 5126, // FLOAT
  count: BONES.length,
  type: 'MAT4',
});

prim.attributes.JOINTS_0 = jointsAccIdx;
prim.attributes.WEIGHTS_0 = weightsAccIdx;

// Existing mesh node is node 0; create bone nodes at indices 1..22
const boneNodeStart = json.nodes.length; // 1
const jointNodeIndices = [];
for (let i = 0; i < BONES.length; i++) {
  const b = BONES[i];
  const nodeIdx = boneNodeStart + i;
  jointNodeIndices.push(nodeIdx);

  let tx = b.pos[0];
  let ty = b.pos[1];
  let tz = b.pos[2];
  if (b.parent >= 0) {
    const pp = BONES[b.parent].pos;
    tx -= pp[0];
    ty -= pp[1];
    tz -= pp[2];
  }
  const childIndices = [];
  for (let c = 0; c < BONES.length; c++) {
    if (BONES[c].parent === i) childIndices.push(boneNodeStart + c);
  }
  const nodeObj = {
    name: b.name,
    translation: [tx, ty, tz],
  };
  if (childIndices.length > 0) nodeObj.children = childIndices;
  json.nodes.push(nodeObj);
}

json.skins = [
  {
    name: 'CrabBehemothRig',
    inverseBindMatrices: ibmAccIdx,
    skeleton: boneNodeStart, // root bone node
    joints: jointNodeIndices,
  },
];

// Attach skin 0 to mesh node 0, and add root bone node to scene roots
json.nodes[0].skin = 0;
const sceneNodes = json.scenes[0].nodes;
if (!sceneNodes.includes(boneNodeStart)) {
  sceneNodes.push(boneNodeStart);
}

// ---------------------------------------------------------------------------
// 6. Write rigged GLB
// ---------------------------------------------------------------------------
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
c0Hdr.writeUInt32LE(0x4e4f534a, 4); // JSON

const c1Hdr = Buffer.alloc(8);
c1Hdr.writeUInt32LE(finalBin.length, 0);
c1Hdr.writeUInt32LE(0x004e4942, 4); // BIN

fs.mkdirSync(path.dirname(OUTPUT_GLB), { recursive: true });
fs.writeFileSync(OUTPUT_GLB, Buffer.concat([header, c0Hdr, jsonBytes, c1Hdr, finalBin]));

// Write rig report
const report = {
  status: 'ok',
  source: 'crab_compressed.glb',
  output: 'public/models/crab_rigged.glb',
  vertices: vertCount,
  bone_count: BONES.length,
  max_weight_error: maxWeightErr,
  bbox_grounded: { min: posAcc.min, max: posAcc.max },
  bones: BONES.map((b, i) => ({
    name: b.name,
    parent: b.parent >= 0 ? BONES[b.parent].name : '',
    position: b.pos,
    primary_vertices: boneVertCounts[i],
  })),
};
fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));

// ---------------------------------------------------------------------------
// 7. Render 2-view Skeleton Verification Overlay PNG (Front X-Y & Side Z-Y)
// ---------------------------------------------------------------------------
const W = 720, H = 360;
const img = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i*4]=16; img[i*4+1]=18; img[i*4+2]=24; img[i*4+3]=255; }

function setPx(x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 4;
  img[o] = r; img[o+1] = g; img[o+2] = b; img[o+3] = 255;
}
function drawLine(x0, y0, x1, y1, r, g, b) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / steps);
    const y = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) setPx(x + dx, y + dy, r, g, b);
  }
}
function drawDot(cx, cy, rad, r, g, b) {
  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      if (dx * dx + dy * dy <= rad * rad) setPx(cx + dx, cy + dy, r, g, b);
    }
  }
}

// Draw translucent vertex cloud first
for (let i = 0; i < vertCount; i += 2) {
  const x = positions[i * 3];
  const y = positions[i * 3 + 1];
  const z = positions[i * 3 + 2];
  // Front (X vs Y) left half
  const fx = Math.round(180 + x * 240);
  const fy = Math.round(330 - y * 240);
  setPx(fx, fy, 72, 62, 74);
  // Side (Z vs Y) right half
  const sx = Math.round(540 + z * 155);
  const sy = Math.round(330 - y * 240);
  setPx(sx, sy, 62, 74, 86);
}
// Draw bones and joints on top
for (let i = 0; i < BONES.length; i++) {
  const b = BONES[i];
  const fx = Math.round(180 + b.pos[0] * 240);
  const fy = Math.round(330 - b.pos[1] * 240);
  const sx = Math.round(540 + b.pos[2] * 155);
  const sy = Math.round(330 - b.pos[1] * 240);
  if (b.parent >= 0) {
    const p = BONES[b.parent];
    drawLine(Math.round(180 + p.pos[0] * 240), Math.round(330 - p.pos[1] * 240), fx, fy, 45, 240, 180);
    drawLine(Math.round(540 + p.pos[2] * 155), Math.round(330 - p.pos[1] * 240), sx, sy, 45, 240, 180);
  }
}
for (let i = 0; i < BONES.length; i++) {
  const b = BONES[i];
  drawDot(Math.round(180 + b.pos[0] * 240), Math.round(330 - b.pos[1] * 240), 4, 255, 105, 55);
  drawDot(Math.round(540 + b.pos[2] * 155), Math.round(330 - b.pos[1] * 240), 4, 255, 105, 55);
}

function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const tb = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0);
  return Buffer.concat([len, tb, data, crc]);
}
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0;
  img.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.mkdirSync(path.dirname(PREVIEW_PNG), { recursive: true });
fs.writeFileSync(
  PREVIEW_PNG,
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
);

console.log('Rigged crab GLB successfully!');
console.log('Output:', OUTPUT_GLB, `${(fs.statSync(OUTPUT_GLB).size / 1024 / 1024).toFixed(2)} MB`);
console.log('Max weight normalization error:', maxWeightErr);
console.log('Bone vertex distribution:', report.bones.map((b) => `${b.name}:${b.primary_vertices}`).join(', '));
