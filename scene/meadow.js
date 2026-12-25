import * as THREE from "../vendor/three.module.min.js";
import { dress, instanced } from "./nature.js";
import { seededRandom } from "./random.js";

const BLADES = 12000;
const BLOOMS = 620;
const NEAR = 7;
const FAR = 52;
const REFERENCE = 15;

const SPREAD = `
  float spreadX(float across, float z) {
    return across * uSpread * max(uCameraZ - z, 1.0);
  }
`;

const depthFor = (random) =>
  REFERENCE - 1 / THREE.MathUtils.lerp(1 / NEAR, 1 / FAR, random());

function createGround(scene) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 110, 1, 1),
    dress(new THREE.MeshLambertMaterial({ transparent: true }), {
      key: "ground",
      color: `
        vec4 broad = texture2D(uNoise, vWorld.xz * 0.02);
        vec4 fine = texture2D(uNoise, vWorld.xz * 0.21);
        vec3 grass = mix(vec3(0.035, 0.1, 0.014), vec3(0.12, 0.26, 0.035), broad.a * 0.7 + fine.r * 0.4);
        diffuseColor.rgb = mix(grass, vec3(0.2, 0.36, 0.06), smoothstep(8.0, 34.0, vViewPosition.z));
        diffuseColor.a = 1.0 - smoothstep(38.0, 58.0, vViewPosition.z);
      `,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -38;
  ground.receiveShadow = true;
  ground.renderOrder = -5;
  scene.add(ground);
}

function createGrass(scene, random) {
  const rows = 4;
  const positions = [];
  const index = [];
  for (let j = 0; j < rows; j++) {
    const v = j / rows;
    positions.push(-1, v, 0, 1, v, 0);
    const a = j * 2;
    if (j < rows - 1) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    else index.push(a, a + 1, a + 2);
  }
  positions.push(0, 1, 0);
  const blade = new THREE.BufferGeometry();
  blade.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  blade.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(new Array(positions.length).fill(0), 3),
  );
  blade.setIndex(index);

  const place = [];
  const look = [];
  const nearestFirst = Array.from({ length: BLADES }, () =>
    depthFor(random),
  ).sort((a, b) => b - a);
  for (const z of nearestFirst) {
    const tall = random() > 0.9 ? 1.45 : 1;
    place.push(
      random() * 2 - 1,
      z,
      (0.55 + random() * 0.75) * tall * (z > 1 ? 0.8 : 1),
      random(),
    );
    look.push(
      random() * Math.PI,
      0.15 + random() * 0.65,
      random(),
      0.026 + random() * 0.028,
    );
  }
  const grass = new THREE.Mesh(
    instanced(blade, { iPlace: [4, place], iLook: [4, look] }, BLADES),
    dress(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
      key: "grass",
      vertexHead: `
        attribute vec4 iPlace;
        attribute vec4 iLook;
        varying vec3 vBlade;
        ${SPREAD}
      `,
      shape: `
        {
          float v = position.y;
          float x = spreadX(iPlace.x, iPlace.y);
          float away = uCameraZ - iPlace.y;
          float patches = 0.72 + 0.42 * sin(x * 0.7 + 1.3) * sin(iPlace.y * 0.9 + x * 0.2);
          float tall = iPlace.z * patches * (0.92 + uGrowth * 0.16);
          float wide = iLook.w * max(1.0, away / 13.0) * pow(max(1.0 - v, 0.0), 0.7);
          vec2 facing = vec2(cos(iLook.x), sin(iLook.x));
          vec2 lean = vec2(-facing.y, facing.x) * iLook.y;
          vec2 wind = breeze(vec3(x, 0.0, iPlace.y)) * 0.34;
          vec2 bend = (lean + wind) * v * v * tall;
          shapePosition = vec3(
            x + facing.x * wide * position.x + bend.x,
            tall * v - dot(bend, bend) * 0.35 - 0.03,
            iPlace.y + facing.y * wide * position.x + bend.y
          );
          vec3 face = vec3(-facing.y, 0.35, facing.x);
          face *= face.z < 0.0 ? -1.0 : 1.0;
          shapeNormal = normalize(face * 0.55 + vec3(0.0, 0.8, 0.0) + vec3(facing.x, 0.0, facing.y) * position.x * 0.4);
          vBlade = vec3(v, iLook.z, away);
        }
      `,
      fragmentHead: "varying vec3 vBlade;",
      color: `
        vec4 patchy = texture2D(uNoise, vWorld.xz * 0.028);
        vec3 root = vec3(0.016, 0.06, 0.008);
        vec3 tip = mix(vec3(0.1, 0.27, 0.035), vec3(0.34, 0.46, 0.1), clamp(patchy.a * 1.2 - 0.25 + (vBlade.y - 0.5) * 0.7, 0.0, 1.0));
        float rise = mix(smoothstep(0.0, 0.85, vBlade.x), 0.8, smoothstep(12.0, 34.0, vBlade.z));
        diffuseColor.rgb = mix(root, tip, rise);
      `,
      normal: "normal *= faceDirection;",
      through: 0.55,
    }),
  );
  grass.frustumCulled = false;
  grass.receiveShadow = true;
  scene.add(grass);
}

const BLOOM_COLORS = [
  ["#fffdf4", "#ffc21f"],
  ["#fffdf4", "#ffc21f"],
  ["#ffe14d", "#e08a00"],
  ["#ff9ccb", "#ffd23f"],
  ["#c9a4ff", "#ffe07a"],
  ["#ff7a59", "#4a1c10"],
  ["#8fc4ff", "#fff1a8"],
];

function bloomGeometry() {
  const positions = [];
  const normals = [];
  const part = [];
  const push = (points, normal, kind) => {
    for (const [x, y, z, v] of points) {
      positions.push(x, y, z);
      normals.push(...normal);
      part.push(kind, v);
    }
  };
  const petals = 13;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    const at = (r, spread, y, v) => [
      Math.cos(a + spread) * r,
      y,
      Math.sin(a + spread) * r,
      v,
    ];
    const inner = at(0.12, 0, 0, 0);
    const lift = (i % 2) * 0.09;
    const left = at(0.72, -0.21, 0.05 + lift, 0.75);
    const right = at(0.72, 0.21, 0.05 + lift, 0.75);
    const tipLeft = at(0.94, -0.13, 0.03 + lift, 0.95);
    const tipRight = at(0.94, 0.13, 0.03 + lift, 0.95);
    const tip = at(1.02, 0, lift, 1);
    const normal = [Math.cos(a) * -0.25, 0.95, Math.sin(a) * -0.25];
    push([inner, right, left], normal, 1);
    push([left, right, tipLeft], normal, 1);
    push([right, tipRight, tipLeft], normal, 1);
    push([tipLeft, tipRight, tip], normal, 1);
  }
  const sides = 8;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const b = ((i + 1) / sides) * Math.PI * 2;
    const rim = (t) => [Math.cos(t) * 0.27, 0.1, Math.sin(t) * 0.27, 0];
    push([[0, 0.24, 0, 1], rim(b), rim(a)], [0, 1, 0], 2);
  }
  for (const [ax, az] of [
    [1, 0],
    [0, 1],
  ]) {
    const w = 0.02;
    const points = [
      [-ax * w, 0, -az * w, 0],
      [ax * w, 0, az * w, 0],
      [ax * w, 1, az * w, 1],
      [-ax * w, 1, -az * w, 1],
    ];
    const normal = [az, 0.3, ax];
    push([points[0], points[1], points[2]], normal, 0);
    push([points[0], points[2], points[3]], normal, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("part", new THREE.Float32BufferAttribute(part, 2));
  return geometry;
}

function createBlooms(scene, random) {
  const place = [];
  const look = [];
  const petal = [];
  const center = [];
  const color = new THREE.Color();
  for (let i = 0; i < BLOOMS; i++) {
    const front = i % 12 === 0;
    const z = front
      ? 0.8 + random() * 2.6
      : Math.max(-24, depthFor(random) - 9.2) + random();
    const family = Math.floor(
      (Math.sin(z * 0.6) * 0.5 + 0.5 + random() * 0.7) * 4.1,
    );
    const colors = BLOOM_COLORS[family % BLOOM_COLORS.length];
    const start = i < BLOOMS * 0.1 ? -1 : random() ** 0.8 * 0.92;
    place.push(
      random() * 2 - 1,
      z,
      front ? 0.5 + random() * 0.3 : 0.7 + random() * 0.75,
      start,
    );
    look.push(
      random() * 6.28,
      0.12 + random() * 0.09,
      0.35 + random() * 0.95,
      random(),
    );
    petal.push(...color.set(colors[0]).toArray());
    center.push(...color.set(colors[1]).toArray());
  }
  const blooms = new THREE.Mesh(
    instanced(
      bloomGeometry(),
      {
        iPlace: [4, place],
        iLook: [4, look],
        iPetal: [3, petal],
        iCenter: [3, center],
      },
      BLOOMS,
    ),
    dress(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
      key: "bloom",
      vertexHead: `
        attribute vec2 part;
        attribute vec4 iPlace;
        attribute vec4 iLook;
        attribute vec3 iPetal;
        attribute vec3 iCenter;
        varying vec3 vBloom;
        ${SPREAD}
      `,
      shape: `
        {
          float grown = smoothstep(iPlace.w, iPlace.w + 0.09, uGrowth);
          float x = spreadX(iPlace.x, iPlace.y);
          float tall = iPlace.z * grown;
          vec2 wind = breeze(vec3(x, 0.0, iPlace.y)) * 0.2 * tall;
          vec3 top = vec3(x + wind.x, tall, iPlace.y + wind.y);
          if (part.x < 0.5) {
            float v = position.y;
            shapePosition = vec3(x, 0.0, iPlace.y) + vec3(wind.x * v * v, tall * v, wind.y * v * v)
              + vec3(position.x, 0.0, position.z) * max(1.0, (uCameraZ - iPlace.y) / 16.0);
            shapeNormal = normal;
            vBloom = mix(vec3(0.03, 0.1, 0.015), vec3(0.14, 0.3, 0.06), v);
          } else {
            float size = iLook.y * grown * max(1.0, (uCameraZ - iPlace.y) / 26.0);
            float c = cos(iLook.x);
            float s = sin(iLook.x);
            vec3 p = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c) * size;
            vec3 n = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
            float tc = cos(iLook.z);
            float ts = sin(iLook.z);
            shapePosition = top + vec3(p.x, p.y * tc - p.z * ts, p.y * ts + p.z * tc);
            shapeNormal = normalize(vec3(n.x, n.y * tc - n.z * ts, n.y * ts + n.z * tc));
            vBloom = part.x < 1.5 ? iPetal * mix(0.42, 1.0, part.y) * (0.82 + 0.3 * fract(iLook.w * 7.0)) : iCenter * mix(0.6, 1.1, part.y);
          }
        }
      `,
      fragmentHead: "varying vec3 vBloom;",
      color: "diffuseColor.rgb = vBloom * 0.74;",
      through: 0.8,
    }),
  );
  blooms.frustumCulled = false;
  blooms.receiveShadow = true;
  scene.add(blooms);
}

export function createMeadow(scene) {
  const random = seededRandom(41);
  createGround(scene);
  createGrass(scene, random);
  createBlooms(scene, random);
}
