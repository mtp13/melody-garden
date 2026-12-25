import * as THREE from "../vendor/three.module.min.js";
import { shared } from "./nature.js";
import { seededRandom } from "./random.js";

const CAPACITY = 700;
const POLLEN = 240;
const KIND = { glow: 0, star: 1, petal: 2 };

const quad = () => {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
      3,
    ),
  );
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
};

const BLEND = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
};

const SPRITE_VERTEX = `
  attribute vec3 iPosition;
  attribute vec4 iShape;
  attribute vec4 iColor;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vKind;
  void main() {
    vUv = uv;
    vColor = iColor;
    vKind = iShape.w;
    vec2 p = position.xy * iShape.xy;
    float c = cos(iShape.z);
    float s = sin(iShape.z);
    vec3 world = iPosition + vec3(p.x * c - p.y * s, p.x * s + p.y * c, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const SPRITE_FRAGMENT = `
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vKind;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float edge = 1.0 - smoothstep(0.7, 1.0, r);
    vec3 color = vec3(0.0);
    float cover = 0.0;
    if (vKind < 0.5) {
      color = vColor.rgb * exp(-r * r * 6.0) * edge * vColor.a;
    } else if (vKind < 1.5) {
      vec2 q = abs(p);
      float cross1 = exp(-q.x * 22.0) * exp(-q.y * 3.2) + exp(-q.y * 22.0) * exp(-q.x * 3.2);
      float core = exp(-r * r * 60.0) * 1.6;
      color = vColor.rgb * (cross1 + core + exp(-r * r * 9.0) * 0.16) * edge * vColor.a;
    } else {
      float w = 0.62 * sqrt(max(1.0 - p.y * p.y, 0.0)) * (0.75 + 0.25 * p.y);
      cover = (1.0 - smoothstep(w - 0.12, w, abs(p.x))) * vColor.a;
      color = vColor.rgb * (0.75 + 0.3 * p.y + 0.15 * p.x) * cover;
    }
    gl_FragColor = vec4(color, cover);
  }
`;

const POLLEN_VERTEX = `
  attribute vec4 iSeed;
  uniform float uTime;
  uniform float uWind;
  uniform float uGrowth;
  uniform float uSpread;
  uniform float uCameraZ;
  uniform float uTop;
  varying vec2 vUv;
  varying float vGlow;
  void main() {
    vUv = uv * 2.0 - 1.0;
    float time = uTime * uWind;
    float z = mix(-0.8, -10.0, iSeed.z);
    float reach = uSpread * (uCameraZ - z) * 1.1;
    float x = (fract(iSeed.x + time * (0.006 + iSeed.w * 0.008)) * 2.0 - 1.0) * reach;
    float y = fract(iSeed.y + time * 0.004 * (iSeed.w - 0.3)) * uTop * 1.1;
    x += sin(time * 0.6 + iSeed.w * 50.0) * 0.25;
    y += sin(time * 0.8 + iSeed.x * 50.0) * 0.18;
    float size = 0.05 + 0.05 * iSeed.w * iSeed.w;
    float shown = smoothstep(iSeed.w * 0.8 - 0.35, iSeed.w * 0.8 - 0.15, uGrowth);
    vGlow = (0.55 + 0.45 * sin(time * 1.7 + iSeed.y * 60.0)) * shown;
    vec4 view = viewMatrix * vec4(x, y, z, 1.0);
    view.xy += position.xy * size * 2.0;
    gl_Position = projectionMatrix * view;
  }
`;

const POLLEN_FRAGMENT = `
  varying vec2 vUv;
  varying float vGlow;
  void main() {
    float r = length(vUv);
    float edge = 1.0 - smoothstep(0.75, 1.0, r);
    gl_FragColor = vec4(vec3(1.7, 1.3, 0.55) * exp(-r * r * 7.0) * edge * vGlow, 0.0);
  }
`;

const range = (low, high) => low + Math.random() * (high - low);

export function createSparkles(scene) {
  const random = seededRandom(9);
  const pollenGeometry = quad();
  pollenGeometry.setAttribute(
    "iSeed",
    new THREE.InstancedBufferAttribute(
      new Float32Array(Array.from({ length: POLLEN * 4 }, random)),
      4,
    ),
  );
  pollenGeometry.instanceCount = POLLEN;
  const top = { value: 8 };
  const pollen = new THREE.Mesh(
    pollenGeometry,
    new THREE.ShaderMaterial({
      vertexShader: POLLEN_VERTEX,
      fragmentShader: POLLEN_FRAGMENT,
      uniforms: { ...shared, uTop: top },
      ...BLEND,
    }),
  );
  pollen.frustumCulled = false;
  pollen.renderOrder = 8;

  const geometry = quad();
  const attribute = (name, size) => {
    const buffer = new THREE.InstancedBufferAttribute(
      new Float32Array(CAPACITY * size),
      size,
    );
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const iPosition = attribute("iPosition", 3);
  const iShape = attribute("iShape", 4);
  const iColor = attribute("iColor", 4);
  const sprites = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: SPRITE_VERTEX,
      fragmentShader: SPRITE_FRAGMENT,
      ...BLEND,
    }),
  );
  sprites.frustumCulled = false;
  sprites.renderOrder = 10;
  scene.add(pollen, sprites);

  let particles = [];

  function emit(options) {
    if (particles.length >= CAPACITY) return;
    particles.push({
      kind: KIND.glow,
      vx: 0,
      vy: 0,
      vz: 0,
      drag: 0,
      lift: 0,
      age: 0,
      life: 1,
      size: 0.1,
      grow: 0,
      angle: 0,
      turn: 0,
      flutter: 0,
      color: [1, 1, 1],
      alpha: 1,
      seed: Math.random() * 10,
      ...options,
    });
  }

  return {
    burst(center, scale, color, reduced) {
      const count = reduced ? 10 : 34;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + range(-0.2, 0.2);
        const v = range(0.8, 3.6) * scale;
        const gold = Math.random();
        const tint = color.map(
          (c, k) => (c * (1 - gold) + [1, 0.8, 0.38][k] * gold) * 3.4 + 0.25,
        );
        emit({
          kind: i % 3 === 0 ? KIND.glow : KIND.star,
          x: center.x + Math.cos(a) * 0.5 * scale,
          y: center.y + Math.sin(a) * 0.5 * scale,
          z: center.z + 0.6 * scale,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v + 0.5,
          vz: range(0, 0.8),
          drag: 2.1,
          lift: 0.55,
          life: range(0.6, 1.5),
          size: (i % 3 === 0 ? range(0.08, 0.16) : range(0.2, 0.46)) * scale,
          angle: range(-0.3, 0.3),
          color: tint,
        });
      }
    },
    shimmer(center, scale, color) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * scale;
      emit({
        kind: KIND.star,
        x: center.x + Math.cos(a) * r,
        y: center.y + Math.sin(a) * r,
        z: center.z + 0.7 * scale,
        vx: Math.cos(a) * 0.25,
        vy: range(0.5, 1.3),
        lift: 0.4,
        drag: 0.8,
        life: range(0.5, 1.1),
        size: range(0.12, 0.28) * scale,
        color: color.map((c) => c * 1.6 + 1),
      });
    },
    shower(halfWidth, ceiling, count) {
      const tints = [
        [1, 0.62, 0.78],
        [1, 0.86, 0.92],
        [1, 0.75, 0.5],
      ];
      for (let i = 0; i < count; i++) {
        emit({
          kind: KIND.petal,
          x: range(-1, 1) * halfWidth,
          y: ceiling + range(0, 5),
          z: range(-2.5, 3),
          vx: range(0.1, 0.6),
          vy: range(-1.9, -1.1),
          life: range(5, 8),
          size: range(0.14, 0.26),
          angle: range(0, 6),
          turn: range(-2, 2),
          flutter: range(0.5, 1),
          color: tints[i % 3],
        });
      }
    },
    update(time, dt, ceiling) {
      top.value = ceiling;
      const next = [];
      let count = 0;
      for (const p of particles) {
        p.age += dt / p.life;
        if (p.age >= 1) continue;
        next.push(p);
        const slow = Math.exp(-p.drag * dt);
        p.vx *= slow;
        p.vy = p.vy * slow + p.lift * dt;
        p.vz *= slow;
        const swing = p.flutter * Math.sin(time * 2.4 + p.seed);
        p.x += (p.vx + swing) * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.angle += p.turn * dt;
        const size = p.size + p.grow * (1 - (1 - p.age) ** 2);
        const tumble = p.flutter
          ? 0.3 + 0.7 * Math.abs(Math.sin(time * 2.1 + p.seed))
          : 1;
        const twinkle =
          p.kind === KIND.star
            ? 0.55 + 0.45 * Math.sin(time * 14 + p.seed * 9)
            : 1;
        const fade =
          p.kind === KIND.petal
            ? Math.min(1, (1 - p.age) * 6)
            : (1 - p.age) ** 1.3;
        iPosition.setXYZ(count, p.x, p.y, p.z);
        iShape.setXYZW(count, size * tumble, size, p.angle, p.kind);
        iColor.setXYZW(count, ...p.color, p.alpha * fade * twinkle);
        count++;
      }
      particles = next;
      geometry.instanceCount = count;
      sprites.visible = count > 0;
      for (const buffer of [iPosition, iShape, iColor]) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, count * buffer.itemSize);
        buffer.needsUpdate = true;
      }
    },
  };
}
