import * as THREE from "../vendor/three.module.min.js";
import { dress } from "./nature.js";
import { seededRandom } from "./random.js";

const COUNT = 14;
const CELL = 256;
const KINDS = [
  { inner: "#ffb52e", outer: "#e8590c", edge: "#1c0f08", dots: "#fff6e0" },
  { inner: "#7fe3ff", outer: "#1c6fe8", edge: "#07133a", dots: "#d9f3ff" },
  { inner: "#fffbe0", outer: "#ffe04a", edge: "#8a6410", dots: "#fff" },
  { inner: "#ffd3ee", outer: "#e356b4", edge: "#3d0f3a", dots: "#fff0fa" },
];

function wingPath(context, part) {
  context.beginPath();
  if (part === "fore") {
    context.moveTo(8, 122);
    context.bezierCurveTo(40, 70, 130, 4, 226, 12);
    context.bezierCurveTo(262, 20, 232, 84, 206, 122);
    context.bezierCurveTo(180, 152, 70, 150, 8, 130);
  } else {
    context.moveTo(8, 126);
    context.bezierCurveTo(80, 128, 172, 128, 186, 162);
    context.bezierCurveTo(196, 206, 138, 250, 98, 244);
    context.bezierCurveTo(50, 236, 20, 176, 8, 134);
  }
  context.closePath();
}

function wingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = CELL * KINDS.length;
  canvas.height = CELL;
  const context = canvas.getContext("2d");
  KINDS.forEach((kind, k) => {
    for (const part of ["hind", "fore"]) {
      context.save();
      context.translate(k * CELL, 0);
      wingPath(context, part);
      context.clip();
      const fill = context.createRadialGradient(10, 128, 10, 10, 128, 230);
      fill.addColorStop(0, kind.edge);
      fill.addColorStop(0.12, kind.outer);
      fill.addColorStop(0.45, kind.inner);
      fill.addColorStop(1, kind.outer);
      context.fillStyle = fill;
      context.fillRect(0, 0, CELL, CELL);
      context.strokeStyle = kind.edge;
      context.lineWidth = 3;
      const [low, high] = part === "fore" ? [-1.0, 0.12] : [0.1, 1.45];
      for (let i = 0; i <= 6; i++) {
        const a = low + ((high - low) * i) / 6;
        context.beginPath();
        context.moveTo(8, 128);
        context.quadraticCurveTo(
          8 + Math.cos(a) * 120,
          128 + Math.sin(a) * 120 - 8,
          8 + Math.cos(a) * 270,
          128 + Math.sin(a) * 270,
        );
        context.stroke();
      }
      wingPath(context, part);
      context.lineWidth = 34;
      context.stroke();
      context.fillStyle = kind.dots;
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const x = part === "fore" ? 232 - t * 32 : 184 - t * t * 90;
        const y = part === "fore" ? 24 + t * 92 : 158 + t * 78;
        context.beginPath();
        context.arc(x - 5, y, 3.6, 0, 7);
        context.fill();
      }
      context.restore();
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function butterflyGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const flap = [];
  const index = [];
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      positions.push(side * (x + 0.02), 0, 0.5 - y);
      normals.push(0, 1, 0);
      uvs.push(x, y);
      flap.push(side);
    }
    if (side > 0)
      index.push(start, start + 1, start + 2, start, start + 2, start + 3);
    else index.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }
  const body = new THREE.CapsuleGeometry(0.045, 0.52, 4, 8);
  body.rotateX(Math.PI / 2);
  const offset = positions.length / 3;
  positions.push(...body.getAttribute("position").array);
  normals.push(...body.getAttribute("normal").array);
  for (let i = 0; i < body.getAttribute("position").count; i++) {
    uvs.push(-1, -1);
    flap.push(0);
  }
  index.push(...Array.from(body.index.array, (i) => i + offset));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("wing", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("side", new THREE.Float32BufferAttribute(flap, 1));
  geometry.setIndex(index);
  return geometry;
}

export function createButterflies(scene) {
  const random = seededRandom(77);
  const geometry = butterflyGeometry();
  const flap = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1);
  flap.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("iFlap", flap);
  geometry.setAttribute(
    "iKind",
    new THREE.InstancedBufferAttribute(
      new Float32Array(Array.from({ length: COUNT }, (_, i) => i % 4)),
      1,
    ),
  );
  const mesh = new THREE.InstancedMesh(
    geometry,
    dress(
      new THREE.MeshStandardMaterial({
        roughness: 0.55,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
      }),
      {
        key: "butterfly",
        uniforms: { uWings: { value: wingTexture() } },
        vertexHead: `
          attribute vec2 wing;
          attribute float side;
          attribute float iFlap;
          attribute float iKind;
          varying vec3 vWing;
        `,
        shape: `
          {
            float c = cos(iFlap);
            float s = sin(iFlap);
            float out1 = abs(position.x);
            shapePosition = side == 0.0 ? position : vec3(side * out1 * c, out1 * s, position.z);
            shapeNormal = side == 0.0 ? normal : vec3(-side * s, c, 0.0);
            vWing = vec3((iKind + clamp(wing.x, 0.004, 0.996)) / ${KINDS.length.toFixed(1)}, wing.y, side);
          }
        `,
        fragmentHead: "uniform sampler2D uWings;\nvarying vec3 vWing;",
        color: `
          vec4 wingColor = texture2D(uWings, vWing.xy);
          if (abs(vWing.z) > 0.5) {
            float cover = (wingColor.a - 0.5) / max(fwidth(wingColor.a), 0.001) + 0.5;
            if (cover < 0.3) discard;
            diffuseColor.a = min(cover, 1.0);
            diffuseColor.rgb = wingColor.rgb / max(wingColor.a, 0.01);
          } else {
            diffuseColor.rgb = vec3(0.03, 0.02, 0.015);
          }
        `,
        emissive:
          "if (abs(vWing.z) > 0.5) totalEmissiveRadiance += diffuseColor.rgb * 0.28;",
        through: 1.1,
      },
    ),
    COUNT,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);

  const flyers = Array.from({ length: COUNT }, (_, i) => ({
    phase: random() * 100,
    pace: 0.75 + random() * 0.5,
    x: ((i * 0.618) % 1) * 2 - 1,
    y: 0.25 + random() * 0.5,
    z: -2 - random() * 3,
    size: 0.3 + random() * 0.12,
    beat: random() * 6,
    here: 0,
    from: i % 2 ? 1 : -1,
  }));
  const position = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();

  function path(f, time, halfWidth, top, out) {
    const t = time * 0.19 * f.pace + f.phase;
    const arrive = (1 - f.here) * f.from * halfWidth * 1.6;
    out.set(
      (f.x * 0.55 + Math.sin(t * 1.3) * 0.3 + Math.sin(t * 2.9 + 1) * 0.12) *
        halfWidth +
        arrive,
      1 +
        (top - 1) *
          (f.y + Math.sin(t * 1.9 + 2) * 0.17 + Math.sin(t * 5.1) * 0.035),
      f.z + Math.sin(t * 1.1 + 4) * 0.7,
    );
  }

  return {
    update(count, halfWidth, top, time, dt, reduced) {
      flyers.forEach((f, i) => {
        const goal = i < count ? 1 : 0;
        f.here = reduced ? goal : THREE.MathUtils.damp(f.here, goal, 0.9, dt);
        const now = reduced ? 0 : time;
        path(f, now, halfWidth, top, position);
        path(f, now + 0.35, halfWidth, top, ahead);
        ahead.sub(position);
        const heading = Math.atan2(ahead.x, ahead.z);
        const glide = Math.sin(now * 0.7 + f.phase) > 0.55 ? 0.25 : 1;
        f.beat += dt * 15 * f.pace * glide;
        const wings = reduced ? 0.55 : 0.35 + Math.sin(f.beat) * 0.85;
        flap.setX(i, wings);
        position.y += reduced ? 0 : Math.sin(f.beat - 1) * -0.05 * glide;
        quaternion.setFromEuler(euler.set(-0.85, heading * 0.55, 0, "YXZ"));
        const size = f.size * Math.min(1, f.here * 3);
        mesh.setMatrixAt(
          i,
          matrix.compose(position, quaternion, scale.setScalar(size)),
        );
      });
      flap.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
