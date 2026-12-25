import * as THREE from "../vendor/three.module.min.js";
import { dress, instanced } from "./nature.js";
import { seededRandom } from "./random.js";

const LEAVES = 330;
const BLOSSOMS = 60;

function leafGeometry() {
  const positions = [];
  const index = [];
  const rows = 10;
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const w = v ** 0.6 * (1 - v) ** 0.85 * 0.58;
    for (const side of [-1, 0, 1]) {
      positions.push(side * w, v, Math.abs(side) * w * 0.45 - v * v * 0.22);
    }
    if (j < rows) {
      const a = j * 3;
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      index.push(a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function blossomGeometry() {
  const positions = [];
  const index = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const start = positions.length / 3;
    const at = (r, spread, lift) =>
      positions.push(Math.cos(a + spread) * r, Math.sin(a + spread) * r, lift);
    at(0.04, 0, 0);
    at(0.52, -0.5, 0.2);
    at(0.6, 0, 0.08);
    at(0.52, 0.5, 0.2);
    at(0.84, -0.44, 0.32);
    at(0.9, 0, 0.2);
    at(0.84, 0.44, 0.32);
    at(1.02, -0.2, 0.34);
    at(1.02, 0.2, 0.34);
    for (const [p, q, r] of [
      [0, 1, 2],
      [0, 2, 3],
      [1, 4, 2],
      [4, 5, 2],
      [5, 6, 2],
      [6, 3, 2],
      [4, 7, 5],
      [7, 8, 5],
      [8, 6, 5],
    ]) {
      index.push(start + p, start + r, start + q);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const SWAY = `
  attribute vec4 iPlace;
  attribute vec4 iTurn;
  attribute vec4 iLook;
  varying vec3 vLeaf;
  vec3 rotate(vec4 q, vec3 v) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }
`;

const swayShape = (size) => `
  {
    float flutter = sin(uTime * 2.3 + iLook.x * 40.0) * 0.12 * uWind;
    vec3 local = position * ${size};
    local.z += position.y * flutter * iPlace.w;
    vec3 world = iPlace.xyz + rotate(iTurn, local);
    world.x += sin(uTime * 0.8 + iPlace.x * 1.5) * 0.03 * uWind;
    world.y += sin(uTime * 1.1 + iPlace.x * 2.0) * 0.025 * uWind;
    shapePosition = world;
    shapeNormal = rotate(iTurn, normal);
    vLeaf = vec3(position.x, position.y, iLook.x);
  }
`;

function branchPaths(random) {
  const main = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.6, 0.5, 0),
    new THREE.Vector3(0.6, 0.12, 0.1),
    new THREE.Vector3(1.7, -0.06, 0),
    new THREE.Vector3(2.9, -0.36, 0.15),
  ]);
  const paths = [{ curve: main, thick: 0.085 }];
  for (let i = 0; i < 9; i++) {
    const t = 0.12 + (i / 9) * 0.86;
    const from = main.getPoint(t);
    const reach = 0.7 + random() * 0.6;
    const down = i % 3 === 2 ? 0.35 : -0.55 - random() * 0.5;
    paths.push({
      curve: new THREE.CatmullRomCurve3([
        from,
        from
          .clone()
          .add(new THREE.Vector3(reach * 0.4, down * 0.3, random() * 0.3)),
        from
          .clone()
          .add(new THREE.Vector3(reach * 0.75, down, random() * 0.6 - 0.2)),
      ]),
      thick: 0.03,
    });
  }
  return paths;
}

function createBranch(seed) {
  const random = seededRandom(seed);
  const group = new THREE.Group();
  const paths = branchPaths(random);
  const bark = dress(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
    key: "bark",
    color: `
      vec4 rough = texture2D(uNoise, vWorld.xy * vec2(0.4, 1.3));
      diffuseColor.rgb = mix(vec3(0.05, 0.03, 0.018), vec3(0.24, 0.16, 0.095), rough.r);
    `,
  });
  for (const { curve, thick } of paths) {
    const tube = new THREE.TubeGeometry(curve, 24, thick, 8);
    const p = tube.getAttribute("position");
    const point = new THREE.Vector3();
    const middle = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 9) / 24;
      curve.getPointAt(t, middle);
      point.fromBufferAttribute(p, i).sub(middle);
      point.multiplyScalar(1 - t * 0.75).add(middle);
      p.setXYZ(i, point.x, point.y, point.z);
    }
    group.add(new THREE.Mesh(tube, bark));
  }

  const spot = () => {
    const pick = random();
    const path = pick < 0.2 ? paths[0] : paths[1 + Math.floor(random() * 9)];
    const t = path === paths[0] ? random() : 0.15 + random() * 0.85;
    return path.curve.getPoint(t);
  };
  const euler = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const scatter = (count, lay) => {
    const place = [];
    const turn = [];
    const look = [];
    for (let i = 0; i < count; i++) {
      const at = spot();
      const { size, angles, look: extra } = lay();
      quaternion.setFromEuler(euler.set(...angles));
      place.push(at.x, at.y, at.z + (random() - 0.5) * 0.16, size);
      turn.push(...quaternion.toArray());
      look.push(random(), ...extra);
    }
    return { iPlace: [4, place], iTurn: [4, turn], iLook: [4, look] };
  };

  const leaves = new THREE.Mesh(
    instanced(
      leafGeometry(),
      scatter(LEAVES, () => ({
        size: 0.2 + random() * 0.2,
        angles: [
          (random() - 0.5) * 1.5,
          (random() - 0.5) * 1.6,
          Math.PI + (random() - 0.5) * 2.7,
        ],
        look: [0, 0, 0],
      })),
      LEAVES,
    ),
    dress(
      new THREE.MeshStandardMaterial({
        roughness: 0.45,
        side: THREE.DoubleSide,
      }),
      {
        key: "tree-leaf",
        vertexHead: SWAY,
        shape: swayShape("iPlace.w"),
        fragmentHead: "varying vec3 vLeaf;",
        color: `
          float rib = 1.0 - smoothstep(0.0, 0.035, abs(vLeaf.x));
          float ribs = pow(max(0.5 + 0.5 * sin((vLeaf.y - abs(vLeaf.x) * 1.1) * 48.0), 0.0), 5.0);
          diffuseColor.rgb = mix(vec3(0.07, 0.24, 0.025), vec3(0.32, 0.52, 0.07), vLeaf.z);
          diffuseColor.rgb *= 1.0 - ribs * 0.2 + rib * 0.5;
        `,
        emissive:
          "totalEmissiveRadiance += diffuseColor.rgb * vec3(0.95, 1.0, 0.5) * (0.2 + 0.75 * vLeaf.z * vLeaf.z);",
        through: 1.2,
      },
    ),
  );
  const blossoms = new THREE.Mesh(
    instanced(
      blossomGeometry(),
      scatter(BLOSSOMS, () => ({
        size: 0.14 + random() * 0.07,
        angles: [
          (random() - 0.4) * 1.1,
          (random() - 0.5) * 1.2,
          random() * 6.28,
        ],
        look: [0.08 + random() * 0.8, 0, 0],
      })),
      BLOSSOMS,
    ),
    dress(
      new THREE.MeshStandardMaterial({
        roughness: 0.6,
        side: THREE.DoubleSide,
      }),
      {
        key: "blossom",
        vertexHead: SWAY,
        shape: swayShape(
          "iPlace.w * smoothstep(iLook.y, iLook.y + 0.1, uGrowth)",
        ),
        fragmentHead: "varying vec3 vLeaf;",
        color: `
          float r = length(vLeaf.xy);
          diffuseColor.rgb = mix(vec3(0.75, 0.05, 0.22), vec3(0.98, 0.5, 0.68), smoothstep(0.05, 0.55, r));
        `,
        emissive: "totalEmissiveRadiance += diffuseColor.rgb * 0.12;",
        through: 0.9,
      },
    ),
  );
  group.add(leaves, blossoms);
  group.traverse((child) => {
    child.frustumCulled = false;
  });
  return group;
}

export function createTrees(scene) {
  const left = createBranch(3);
  const right = createBranch(8);
  scene.add(left, right);
  return {
    place(halfWidth, top, z, size) {
      left.position.set(-halfWidth, top, z);
      left.scale.setScalar(size);
      right.position.set(halfWidth, top, z);
      right.scale.set(-size * 0.92, size * 0.92, size * 0.92);
    },
  };
}
