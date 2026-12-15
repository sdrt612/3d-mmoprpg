import * as THREE from 'three';

interface TimedVfxItem {
  mesh: THREE.Object3D;
  age: number;
  maxAge: number;
  update?: (t: number, dt: number) => void;
  disposeGeos?: THREE.BufferGeometry[];
  disposeMats?: THREE.Material[];
}

export type HazardKind = 'fire' | 'frost' | 'poison' | 'holy' | 'curse';

export interface ActiveGroundHazard {
  id: number;
  kind: HazardKind;
  x: number;
  z: number;
  radius: number;
  remaining: number;
  tickTimer: number;
  tickInterval: number;
  damagePerTick: number;
  healPerTick: number;
  fromEnemy?: boolean;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
}

// ============================================================================
// SHARED GLSL NOISE UTILITIES
// ============================================================================
const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}
`;

// ============================================================================
// 1. VOLUMETRIC PLASMA / ELEMENTAL ORB SHADER (Fireball, Meteor, Frozen Orb, etc.)
// ============================================================================
const ORB_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
varying vec3 vLocalPos;
uniform float uTime;
uniform float uPulse;

void main() {
  vUv = uv;
  vLocalPos = position;
  float disp = sin(position.x * 6.0 + uTime * 7.0) * cos(position.y * 6.0 - uTime * 6.0) * 0.06 * uPulse;
  vec3 displaced = position + normal * disp;
  vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const ORB_FRAG = /* glsl */ `
${GLSL_NOISE}
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
varying vec3 vLocalPos;
uniform float uTime;
uniform vec3 uCoreColor;
uniform vec3 uRimColor;

void main() {
  float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.0);
  float n = fbm(vUv * 5.0 + vec2(uTime * 1.4, -uTime * 1.1));
  float bands = smoothstep(0.28, 0.78, n + fresnel * 0.45);
  vec3 col = mix(uCoreColor * 1.35, uRimColor * 1.75, fresnel);
  col = mix(col, vec3(1.0, 0.98, 0.9), smoothstep(0.68, 0.95, (1.0 - fresnel) * (0.65 + n * 0.5)));
  float alpha = clamp(0.75 + fresnel * 0.25, 0.0, 1.0) * (0.7 + 0.3 * bands);
  gl_FragColor = vec4(col, alpha);
}
`;

// ============================================================================
// 2. CRESCENT SWORD / AXE / SCYTHE SLASH RIBBON SHADER
// ============================================================================
const SLASH_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SLASH_FRAG = /* glsl */ `
${GLSL_NOISE}
varying vec2 vUv;
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uHotColor;

void main() {
  // vUv.x = angle along arc (0..1), vUv.y = radial thickness (0 inner .. 1 outer)
  float head = uProgress * 1.35;
  float tail = head - 0.62;
  float sweepMask = smoothstep(tail, head - 0.08, vUv.x) * (1.0 - smoothstep(head - 0.04, head + 0.04, vUv.x));
  float n = fbm(vec2(vUv.x * 8.0 - uProgress * 4.0, vUv.y * 5.0));
  float edge = smoothstep(0.05, 0.72, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
  float hotEdge = smoothstep(0.58, 0.92, vUv.y) * smoothstep(head - 0.26, head - 0.02, vUv.x);
  float alpha = sweepMask * edge * (0.55 + n * 0.65) * (1.0 - uProgress * 0.75);
  if (alpha < 0.02) discard;
  vec3 col = mix(uColor * 1.35, uHotColor * 1.9, clamp(hotEdge + n * 0.35, 0.0, 1.0));
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

// ============================================================================
// 3. GROUND RUNE SEAL / SHOCKWAVE / PERSISTENT ELEMENTAL HAZARD SHADER
// ============================================================================
const RUNE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RUNE_FRAG = /* glsl */ `
${GLSL_NOISE}
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;
uniform float uExpand;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uMode; // 0 = expanding shockwave, 1 = rotating rune seal, 2 = bubbling elemental pool

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);

  float alpha = 0.0;
  vec3 col = uColorA;

  if (uMode < 0.5) {
    // Expanding shockwave ring + cracked interior flash
    float ringPos = clamp(uExpand, 0.08, 0.94);
    float ring = exp(-pow((r - ringPos) * 11.0, 2.0));
    float innerRing = exp(-pow((r - ringPos * 0.65) * 14.0, 2.0)) * 0.55;
    float rays = pow(abs(sin(ang * 8.0 + uTime * 3.0)), 4.0) * (1.0 - r) * 0.4;
    float n = fbm(p * 4.5 + uTime * 1.5);
    alpha = (ring * (0.75 + n * 0.45) + innerRing + rays) * uOpacity;
    col = mix(uColorA * 1.4, uColorB * 1.9, clamp(ring + n * 0.3, 0.0, 1.0));
  } else if (uMode < 1.5) {
    // Rotating gothic rune seal
    float outer = exp(-pow((r - 0.88) * 20.0, 2.0));
    float mid = exp(-pow((r - 0.64) * 24.0, 2.0));
    float ticks = step(0.45, sin(ang * 12.0 + uTime * 2.2)) * smoothstep(0.65, 0.72, r) * (1.0 - smoothstep(0.84, 0.88, r));
    float star = exp(-abs(sin(ang * 3.0 - uTime * 1.5) * 0.55 - (r - 0.38)) * 14.0) * step(r, 0.78);
    float core = exp(-r * r * 7.0) * 0.45;
    float n = fbm(p * 3.5 + vec2(uTime * 0.6, -uTime * 0.5));
    alpha = clamp(outer + mid * 0.8 + ticks * 0.55 + star * 0.65 + core + n * 0.16 * (1.0 - r), 0.0, 1.0) * uOpacity;
    col = mix(uColorA * 1.3, uColorB * 1.85, clamp(outer + star * 0.7 + core, 0.0, 1.0));
  } else {
    // Persistent elemental ground hazard (magma cracks / frost sheet / poison pool / consecration)
    float n1 = fbm(p * 4.2 + vec2(uTime * 0.55, -uTime * 0.42));
    float n2 = fbm(p * 8.5 - vec2(uTime * 0.75, uTime * 0.5));
    float rim = exp(-pow((r - 0.88) * 14.0, 2.0));
    float cracks = smoothstep(0.54, 0.76, abs(n1 - n2) * 2.4 + n1 * 0.45);
    float falloff = smoothstep(1.0, 0.62, r);
    alpha = clamp((falloff * (0.28 + cracks * 0.65) + rim * 0.85), 0.0, 1.0) * uOpacity;
    col = mix(uColorA * 1.15, uColorB * 1.9, clamp(cracks * 0.85 + rim * 0.6, 0.0, 1.0));
  }

  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
}
`;

// ============================================================================
// 4. RISING FLAME WALL / SKY BEAM CURTAIN SHADER
// ============================================================================
const BEAM_FRAG = /* glsl */ `
${GLSL_NOISE}
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColorA;
uniform vec3 uColorB;

void main() {
  float n = fbm(vec2(vUv.x * 6.0, vUv.y * 4.0 - uTime * 4.5));
  float edgeFade = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
  float topFade = 1.0 - smoothstep(0.35 + n * 0.45, 0.98, vUv.y);
  float baseHot = 1.0 - smoothstep(0.0, 0.45, vUv.y);
  float alpha = edgeFade * topFade * (0.45 + n * 0.75) * uOpacity;
  if (alpha < 0.02) discard;
  vec3 col = mix(uColorA * 1.35, uColorB * 2.0, clamp(baseHot * 0.75 + n * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
}
`;

export function createVolumetricOrbMesh(
  radius: number,
  coreHex: number,
  rimHex: number,
  pulse = 1.0
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const geo = new THREE.SphereGeometry(radius, 18, 14);
  const mat = new THREE.ShaderMaterial({
    vertexShader: ORB_VERT,
    fragmentShader: ORB_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: pulse },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, material: mat };
}

// ---------------------------------------------------------------------------
// 7. Volumetric Campfire & Brazier Flame Shader (Rising fbm tongues, no hard cones)
// ---------------------------------------------------------------------------
const VOLUMETRIC_FLAME_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float sway = sin(uTime * 5.2 + pos.y * 3.1) * 0.12 * uv.y * uv.y;
    pos.x += sway;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const VOLUMETRIC_FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  varying vec2 vUv;
  ${GLSL_NOISE}
  void main() {
    vec2 p = vUv;
    float xDist = abs(p.x - 0.5) * 2.0;
    float n1 = fbm(vec2(p.x * 3.8, p.y * 4.2 - uTime * 3.6));
    float n2 = fbm(vec2(p.x * 7.5 + 3.1, p.y * 6.5 - uTime * 5.4));
    float turb = (n1 * 0.65 + n2 * 0.35);

    // Tapered teardrop flame envelope that narrows smoothly toward the dancing tip
    float widthAtY = mix(0.95, 0.08, pow(p.y, 0.78));
    float warpedX = xDist + (turb - 0.5) * (0.45 + p.y * 0.55);
    float body = 1.0 - smoothstep(widthAtY * 0.35, widthAtY, warpedX);

    // Smooth vertical fade at base and flickering tongues at top
    float baseFade = smoothstep(0.0, 0.14, p.y);
    float topCutoff = 0.68 + turb * 0.36;
    float topFade = 1.0 - smoothstep(topCutoff - 0.25, topCutoff, p.y);
    float alpha = body * baseFade * topFade;

    if (alpha < 0.03) discard;

    float coreMask = smoothstep(0.45, 0.92, alpha * (1.0 - p.y * 0.62));
    vec3 col = mix(uPrimaryColor * 0.85, uPrimaryColor * 1.45, smoothstep(0.15, 0.6, alpha));
    col = mix(col, uCoreColor * 1.55, coreMask);
    gl_FragColor = vec4(col, alpha * 0.92);
  }
`;

/**
 * Builds a multi-plane star-crossed volumetric GLSL fire mesh for campfires and iron braziers.
 */
export function createVolumetricFlameMesh(
  width: number,
  height: number,
  primaryHex = 0xff5a18,
  coreHex = 0xfff0a8
): THREE.Group {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(width, height, 4, 8);
  geo.translate(0, height * 0.5, 0);

  const mat = new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_FLAME_VERT,
    fragmentShader: VOLUMETRIC_FLAME_FRAG,
    uniforms: {
      uTime: { value: Math.random() * 10 },
      uPrimaryColor: { value: new THREE.Color(primaryHex) },
      uCoreColor: { value: new THREE.Color(coreHex) },
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // 3 crossed vertical planes at 60-degree intervals so the fire reads volumetrically from every angle
  for (let i = 0; i < 3; i++) {
    const plane = new THREE.Mesh(geo, mat);
    plane.rotation.y = (i * Math.PI) / 3;
    group.add(plane);
  }

  group.userData.flameMaterial = mat;
  return group;
}

// ---------------------------------------------------------------------------
// 8. Magma-Veined Obsidian / Cursed Spire Shader (Spike Eruptions)
// ---------------------------------------------------------------------------
const SPIKE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SPIKE_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uVeinColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  ${GLSL_NOISE}
  void main() {
    float n = fbm(vec2(vUv.x * 7.5, vUv.y * 6.0));
    float crack = smoothstep(0.56, 0.72, n) * (1.0 - vUv.y * 0.45);
    float baseHeat = pow(max(0.0, 1.0 - vUv.y * 1.45), 2.0);
    float light = 0.45 + 0.55 * max(0.0, dot(vNormal, normalize(vec3(0.4, 0.8, 0.4))));
    vec3 rock = uBaseColor * light;
    vec3 col = mix(rock, uVeinColor * 1.65, clamp(crack + baseHeat * 0.85, 0.0, 1.0));
    gl_FragColor = vec4(col, uOpacity);
  }
`;

export class ArpgVfxManager {
  private scene: THREE.Scene;
  private timed: TimedVfxItem[] = [];
  public hazards: ActiveGroundHazard[] = [];
  private hazardSeq = 1;
  private elapsed = 0;

  // Atmospheric embers / snow / ash points
  private atmospherePoints: THREE.Points | null = null;
  private atmosphereVel: Float32Array = new Float32Array(0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public clearAll() {
    for (const item of this.timed) {
      this.scene.remove(item.mesh);
      item.disposeGeos?.forEach((g) => g.dispose());
      item.disposeMats?.forEach((m) => m.dispose());
    }
    this.timed = [];

    for (const h of this.hazards) {
      this.scene.remove(h.mesh);
      h.geometry.dispose();
      h.material.dispose();
    }
    this.hazards = [];
  }

  public buildAtmosphere(biome: 'monastery' | 'desert' | 'swamp' | 'hell' | 'dungeon') {
    if (this.atmospherePoints) {
      this.scene.remove(this.atmospherePoints);
      this.atmospherePoints.geometry.dispose();
      (this.atmospherePoints.material as THREE.Material).dispose();
      this.atmospherePoints = null;
    }

    const count = 180;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = 0.5 + Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 44;

      if (biome === 'hell') {
        velocities[i * 3] = (Math.random() - 0.5) * 0.9;
        velocities[i * 3 + 1] = 1.4 + Math.random() * 1.8; // Rising embers
        velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
      } else if (biome === 'desert') {
        velocities[i * 3] = 2.6 + Math.random() * 1.5; // Blowing sand motes
        velocities[i * 3 + 1] = -0.35;
        velocities[i * 3 + 2] = 0.7;
      } else if (biome === 'swamp') {
        velocities[i * 3] = (Math.random() - 0.5) * 0.6;
        velocities[i * 3 + 1] = 0.35 + Math.random() * 0.5; // Rising toxic spores
        velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      } else {
        velocities[i * 3] = (Math.random() - 0.5) * 0.7;
        velocities[i * 3 + 1] = -0.7 - Math.random() * 0.6; // Drifting ash
        velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.7;
      }
    }

    const colorMap = {
      monastery: 0xc2b8ab,
      desert: 0xe6be7a,
      swamp: 0x6ef291,
      hell: 0xff6b2b,
      dungeon: 0x99a6cc,
    };

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: colorMap[biome],
      size: biome === 'hell' ? 0.24 : 0.18,
      transparent: true,
      opacity: biome === 'hell' ? 0.78 : 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.atmosphereVel = velocities;
    this.atmospherePoints = new THREE.Points(geo, mat);
    this.atmospherePoints.frustumCulled = false;
    this.scene.add(this.atmospherePoints);
  }

  public update(dt: number, anchorX: number, anchorZ: number) {
    this.elapsed += dt;

    // Update atmospheric particles centered around player
    if (this.atmospherePoints) {
      this.atmospherePoints.position.set(anchorX, 0, anchorZ);
      const posAttr = this.atmospherePoints.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += this.atmosphereVel[i] * dt;
        arr[i + 1] += this.atmosphereVel[i + 1] * dt;
        arr[i + 2] += this.atmosphereVel[i + 2] * dt;

        if (arr[i] > 22) arr[i] = -22;
        if (arr[i] < -22) arr[i] = 22;
        if (arr[i + 2] > 22) arr[i + 2] = -22;
        if (arr[i + 2] < -22) arr[i + 2] = 22;
        if (arr[i + 1] > 15) arr[i + 1] = 0.4;
        if (arr[i + 1] < 0.2) arr[i + 1] = 14.5;
      }
      posAttr.needsUpdate = true;
    }

    // Update timed shader VFX
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const item = this.timed[i];
      item.age += dt;
      const t = Math.min(1, item.age / item.maxAge);
      item.update?.(t, dt);
      if (item.age >= item.maxAge) {
        this.scene.remove(item.mesh);
        item.disposeGeos?.forEach((g) => g.dispose());
        item.disposeMats?.forEach((m) => m.dispose());
        this.timed.splice(i, 1);
      }
    }

    // Update persistent ground hazards
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.remaining -= dt;
      h.material.uniforms.uTime.value = this.elapsed;
      const fade = Math.min(1, h.remaining / 0.85);
      h.material.uniforms.uOpacity.value = 0.85 * fade;
      if (h.remaining <= 0) {
        this.scene.remove(h.mesh);
        h.geometry.dispose();
        h.material.dispose();
        this.hazards.splice(i, 1);
      }
    }
  }

  /**
   * High-impact glowing GLSL crescent slash ribbon (Cleave, Whirlwind, Soul Reap, Execute, Melee).
   */
  public spawnSlashArc(params: {
    x: number;
    y?: number;
    z: number;
    yaw: number;
    radius: number;
    arcAngle?: number;
    colorHex: number;
    hotHex?: number;
    duration?: number;
    tiltX?: number;
    tiltZ?: number;
  }) {
    const arc = params.arcAngle ?? Math.PI * 1.05;
    const innerR = Math.max(0.45, params.radius * 0.42);
    const outerR = params.radius;
    const segments = 28;

    // Build custom ribbon BufferGeometry with clean UV.x (0..1 along arc) and UV.y (0..1 radial)
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const frac = i / segments;
      const a = -arc * 0.5 + frac * arc;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      // Taper tip width for razor-sharp crescent look
      const widthTaper = Math.sin(frac * Math.PI);
      const rIn = outerR - (outerR - innerR) * (0.28 + 0.72 * widthTaper);

      positions.push(sinA * rIn, 0, cosA * rIn);
      uvs.push(frac, 0);

      positions.push(sinA * outerR, 0.08 * widthTaper, cosA * outerR);
      uvs.push(frac, 1);

      if (i < segments) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mat = new THREE.ShaderMaterial({
      vertexShader: SLASH_VERT,
      fragmentShader: SLASH_FRAG,
      uniforms: {
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(params.colorHex) },
        uHotColor: { value: new THREE.Color(params.hotHex ?? 0xfff3cc) },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(params.x, params.y ?? 1.25, params.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = params.yaw;
    mesh.rotation.x = params.tiltX ?? 0;
    mesh.rotation.z = params.tiltZ ?? 0;
    this.scene.add(mesh);

    const maxAge = params.duration ?? 0.34;
    this.timed.push({
      mesh,
      age: 0,
      maxAge,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        mat.uniforms.uProgress.value = t;
        mesh.scale.setScalar(0.92 + t * 0.22);
      },
    });
  }

  /**
   * Expanding GLSL ground shockwave ring (Novas, Slam impacts, Smite, Warcry, Boss AoEs).
   */
  public spawnShockwave(params: {
    x: number;
    z: number;
    radius: number;
    colorA: number;
    colorB?: number;
    duration?: number;
  }) {
    const geo = new THREE.PlaneGeometry(params.radius * 2, params.radius * 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RUNE_VERT,
      fragmentShader: RUNE_FRAG,
      uniforms: {
        uTime: { value: this.elapsed },
        uOpacity: { value: 0.95 },
        uExpand: { value: 0.08 },
        uColorA: { value: new THREE.Color(params.colorA) },
        uColorB: { value: new THREE.Color(params.colorB ?? 0xffffff) },
        uMode: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(params.x, 0.09, params.z);
    this.scene.add(mesh);

    const maxAge = params.duration ?? 0.48;
    this.timed.push({
      mesh,
      age: 0,
      maxAge,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        mat.uniforms.uTime.value = this.elapsed;
        mat.uniforms.uExpand.value = 0.08 + t * 0.88;
        mat.uniforms.uOpacity.value = (1 - t) * 0.95;
      },
    });
  }

  /**
   * Rotating gothic ground rune seal (Meteor target, Curse, Aura, Teleport origin/arrival).
   */
  public spawnRuneSeal(params: {
    x: number;
    z: number;
    radius: number;
    colorA: number;
    colorB?: number;
    duration?: number;
  }) {
    const geo = new THREE.PlaneGeometry(params.radius * 2, params.radius * 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RUNE_VERT,
      fragmentShader: RUNE_FRAG,
      uniforms: {
        uTime: { value: this.elapsed },
        uOpacity: { value: 0.92 },
        uExpand: { value: 0.5 },
        uColorA: { value: new THREE.Color(params.colorA) },
        uColorB: { value: new THREE.Color(params.colorB ?? 0xfff0cc) },
        uMode: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(params.x, 0.08, params.z);
    this.scene.add(mesh);

    const maxAge = params.duration ?? 1.1;
    this.timed.push({
      mesh,
      age: 0,
      maxAge,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        mat.uniforms.uTime.value = this.elapsed;
        const env = t < 0.15 ? t / 0.15 : t > 0.72 ? (1 - t) / 0.28 : 1;
        mat.uniforms.uOpacity.value = 0.92 * env;
      },
    });
  }

  /**
   * Procedural jagged 3D lightning bolt between two 3D points (Chain Lightning, Sky Strikes, Ball Lightning).
   */
  public spawnLightningBolt(params: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    colorHex?: number;
    thickness?: number;
    jitter?: number;
    duration?: number;
  }) {
    const segments = 9;
    const pts: THREE.Vector3[] = [];
    const jitter = params.jitter ?? 0.65;

    for (let i = 0; i <= segments; i++) {
      const f = i / segments;
      const p = new THREE.Vector3().lerpVectors(params.from, params.to, f);
      if (i > 0 && i < segments) {
        const env = Math.sin(f * Math.PI);
        p.x += (Math.random() - 0.5) * jitter * env;
        p.y += (Math.random() - 0.5) * jitter * 0.6 * env;
        p.z += (Math.random() - 0.5) * jitter * env;
      }
      pts.push(p);
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const thick = params.thickness ?? 0.085;
    const coreGeo = new THREE.TubeGeometry(curve, 14, thick * 0.45, 5, false);
    const haloGeo = new THREE.TubeGeometry(curve, 14, thick * 1.45, 6, false);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: params.colorHex ?? 0x7c98ff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const group = new THREE.Group();
    group.add(new THREE.Mesh(coreGeo, coreMat));
    group.add(new THREE.Mesh(haloGeo, haloMat));
    this.scene.add(group);

    const maxAge = params.duration ?? 0.24;
    this.timed.push({
      mesh: group,
      age: 0,
      maxAge,
      disposeGeos: [coreGeo, haloGeo],
      disposeMats: [coreMat, haloMat],
      update: (t) => {
        const flicker = 0.72 + Math.sin(t * 48) * 0.28;
        coreMat.opacity = (1 - t) * flicker;
        haloMat.opacity = (1 - t) * 0.65 * flicker;
      },
    });
  }

  /**
   * Towering sky-splitting vertical beam + jagged central lightning (Heaven's Fist, Cataclysm Light, Meteor Drop).
   */
  public spawnSkyBeam(params: {
    x: number;
    z: number;
    radius: number;
    height?: number;
    colorA: number;
    colorB?: number;
    duration?: number;
  }) {
    const h = params.height ?? 16;
    const geo = new THREE.CylinderGeometry(params.radius * 0.55, params.radius * 0.95, h, 14, 1, true);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SLASH_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: {
        uTime: { value: this.elapsed },
        uOpacity: { value: 0.95 },
        uColorA: { value: new THREE.Color(params.colorA) },
        uColorB: { value: new THREE.Color(params.colorB ?? 0xffffff) },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(params.x, h * 0.5, params.z);
    this.scene.add(mesh);

    this.spawnLightningBolt({
      from: new THREE.Vector3(params.x, h, params.z),
      to: new THREE.Vector3(params.x, 0.2, params.z),
      colorHex: params.colorA,
      thickness: 0.16,
      jitter: 1.1,
      duration: params.duration ?? 0.45,
    });

    const maxAge = params.duration ?? 0.55;
    this.timed.push({
      mesh,
      age: 0,
      maxAge,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        mat.uniforms.uTime.value = this.elapsed;
        mat.uniforms.uOpacity.value = (1 - t) * 0.95;
        mesh.scale.set(1 + t * 0.35, 1, 1 + t * 0.35);
      },
    });
  }

  /**
   * Blazing Flame Wall curtain (Sorceress Flame Wall).
   */
  public spawnFlameWall(params: {
    x: number;
    z: number;
    yaw: number;
    width: number;
    height?: number;
    duration: number;
    colorA?: number;
    colorB?: number;
  }) {
    const h = params.height ?? 3.1;
    const geo = new THREE.PlaneGeometry(params.width, h, 8, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SLASH_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: {
        uTime: { value: this.elapsed },
        uOpacity: { value: 0.95 },
        uColorA: { value: new THREE.Color(params.colorA ?? 0xff4b14) },
        uColorB: { value: new THREE.Color(params.colorB ?? 0xffe478) },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const group = new THREE.Group();
    const p1 = new THREE.Mesh(geo, mat);
    p1.position.y = h * 0.5;
    const p2 = new THREE.Mesh(geo, mat);
    p2.position.set(0, h * 0.45, 0.35);
    p2.scale.set(0.95, 0.85, 1);
    group.add(p1, p2);
    group.position.set(params.x, 0.05, params.z);
    group.rotation.y = params.yaw;
    this.scene.add(group);

    this.timed.push({
      mesh: group,
      age: 0,
      maxAge: params.duration,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        mat.uniforms.uTime.value = this.elapsed;
        const fade = t < 0.1 ? t / 0.1 : t > 0.8 ? (1 - t) / 0.2 : 1;
        mat.uniforms.uOpacity.value = 0.95 * fade;
      },
    });
  }

  /**
   * Erupting 3D obsidian-magma / cursed bone spikes (Earthshatter, Bone Prison, Sunder Quake).
   */
  public spawnSpikeEruption(params: {
    points: { x: number; z: number; scale?: number }[];
    colorHex: number;
    emissiveHex: number;
    duration?: number;
  }) {
    const group = new THREE.Group();
    const geo = new THREE.ConeGeometry(0.42, 2.5, 5);
    const isBone = params.colorHex === 0xe3dac8;
    const mat = new THREE.ShaderMaterial({
      vertexShader: SPIKE_VERT,
      fragmentShader: SPIKE_FRAG,
      uniforms: {
        uBaseColor: { value: new THREE.Color(isBone ? 0x453e38 : 0x1d1615) },
        uVeinColor: { value: new THREE.Color(params.emissiveHex) },
        uOpacity: { value: 1.0 },
      },
      transparent: true,
    });

    for (const pt of params.points) {
      const m = new THREE.Mesh(geo, mat);
      const s = pt.scale ?? 1;
      m.scale.set(s * 0.9, s * (0.85 + Math.random() * 0.45), s * 0.9);
      m.position.set(pt.x, 0.85 * s, pt.z);
      m.rotation.set(
        (Math.random() - 0.5) * 0.35,
        Math.random() * Math.PI,
        (Math.random() - 0.5) * 0.35
      );
      group.add(m);
    }

    this.scene.add(group);
    const maxAge = params.duration ?? 1.25;
    this.timed.push({
      mesh: group,
      age: 0,
      maxAge,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        const rise = t < 0.14 ? t / 0.14 : 1;
        const sink = t > 0.72 ? (1 - t) / 0.28 : 1;
        group.scale.y = Math.max(0.05, rise * sink);
        mat.uniforms.uOpacity.value = sink;
      },
    });
  }

  /**
   * Persistent animated elemental ground hazard (burning magma pool, frost crack zone, poison blight, holy consecration, curse sigil).
   */
  public spawnGroundHazard(params: {
    kind: HazardKind;
    x: number;
    z: number;
    radius: number;
    duration: number;
    damagePerTick: number;
    healPerTick?: number;
    tickInterval?: number;
    fromEnemy?: boolean;
  }) {
    const palette: Record<HazardKind, { a: number; b: number; mode: number }> = {
      fire: { a: 0xb8290b, b: 0xffc145, mode: 2 },
      frost: { a: 0x1b6ca8, b: 0xa8f0ff, mode: 2 },
      poison: { a: 0x1a6e28, b: 0x7bff6b, mode: 2 },
      holy: { a: 0xd99b26, b: 0xfff6b8, mode: 1 },
      curse: { a: 0x5c1f99, b: 0xe38aff, mode: 1 },
    };
    const p = palette[params.kind];
    const geo = new THREE.PlaneGeometry(params.radius * 2, params.radius * 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RUNE_VERT,
      fragmentShader: RUNE_FRAG,
      uniforms: {
        uTime: { value: this.elapsed },
        uOpacity: { value: 0.85 },
        uExpand: { value: 0.6 },
        uColorA: { value: new THREE.Color(p.a) },
        uColorB: { value: new THREE.Color(p.b) },
        uMode: { value: p.mode },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(params.x, 0.06, params.z);
    this.scene.add(mesh);

    // Cap total simultaneous hazards to keep frame rate crisp
    if (this.hazards.length >= 10) {
      const oldest = this.hazards.shift()!;
      this.scene.remove(oldest.mesh);
      oldest.geometry.dispose();
      oldest.material.dispose();
    }

    this.hazards.push({
      id: this.hazardSeq++,
      kind: params.kind,
      x: params.x,
      z: params.z,
      radius: params.radius,
      remaining: params.duration,
      tickTimer: 0.15,
      tickInterval: params.tickInterval ?? 0.55,
      damagePerTick: params.damagePerTick,
      healPerTick: params.healPerTick ?? 0,
      fromEnemy: params.fromEnemy,
      mesh,
      material: mat,
      geometry: geo,
    });
  }

  /**
   * Crisp directional hit-impact flash & crossed blade sparks on damage connect.
   */
  public spawnHitImpact(x: number, y: number, z: number, colorHex: number, isCrit = false) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const flashGeo = new THREE.OctahedronGeometry(isCrit ? 0.55 : 0.34, 0);
    const flashMat = new THREE.MeshBasicMaterial({
      color: isCrit ? 0xfff4bd : colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flash = new THREE.Mesh(flashGeo, flashMat);
    group.add(flash);

    const streakGeo = new THREE.BoxGeometry(0.06, isCrit ? 1.55 : 0.95, 0.06);
    const streakMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const count = isCrit ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const s = new THREE.Mesh(streakGeo, streakMat);
      s.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      group.add(s);
    }

    this.scene.add(group);
    this.timed.push({
      mesh: group,
      age: 0,
      maxAge: isCrit ? 0.24 : 0.16,
      disposeGeos: [flashGeo, streakGeo],
      disposeMats: [flashMat, streakMat],
      update: (t) => {
        const sc = 0.65 + t * (isCrit ? 1.8 : 1.15);
        group.scale.setScalar(sc);
        flashMat.opacity = 1 - t;
        streakMat.opacity = 1 - t;
      },
    });
  }

  /**
   * Translucent spectral ghost silhouette left behind during PoE2 Dodge Roll / Charge / Blink.
   */
  public spawnAfterimage(x: number, z: number, yaw: number, colorHex: number) {
    const group = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.28, 0.42, 1.55, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const body = new THREE.Mesh(geo, mat);
    body.position.y = 0.85;
    group.add(body);
    group.position.set(x, 0, z);
    group.rotation.y = yaw;
    this.scene.add(group);

    this.timed.push({
      mesh: group,
      age: 0,
      maxAge: 0.34,
      disposeGeos: [geo],
      disposeMats: [mat],
      update: (t) => {
        mat.opacity = 0.48 * (1 - t);
        group.scale.set(1 + t * 0.2, 1 - t * 0.15, 1 + t * 0.2);
      },
    });
  }
}
