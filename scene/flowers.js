import * as THREE from "../vendor/three.module.min.js";
import { dress, instanced, shapeDepth } from "./nature.js";
import { seededRandom } from "./random.js";
import { SPECIES } from "./species.js";

const UP = new THREE.Vector3(0, 1, 0);
const radians = THREE.MathUtils.degToRad;

const STEM_CURVE = `
  uniform vec3 uFrom;
  uniform vec3 uBendA;
  uniform vec3 uBendB;
  uniform vec3 uTo;
  vec3 along(float t) {
    float s = 1.0 - t;
    return uFrom * s * s * s + uBendA * 3.0 * s * s * t + uBendB * 3.0 * s * t * t + uTo * t * t * t;
  }
`;

const PETAL_HEAD = `
  attribute vec4 iSpin;
  attribute vec4 iSize;
  attribute vec4 iBend;
  attribute vec4 iMore;
  uniform float uOpen;
  uniform float uScale;
  uniform vec3 uOutline;
  uniform float uNotch;
  varying vec4 vPetal;
  varying vec3 vAcross;

  float outline(float v) {
    float y = clamp(v, 0.0001, 1.0);
    return pow(y, uOutline.x) * pow(max(1.0 - pow(y, uOutline.z), 0.0), uOutline.y);
  }

  vec3 petal(float u, float v) {
    float o = clamp(uOpen * (1.12 - iSpin.y * 0.12), 0.0, 1.2);
    float pitch = mix(iBend.x, iBend.y, o);
    float curl = mix(iBend.z, iBend.w, o);
    float r = iSpin.z;
    float h = iSpin.w;
    float q = u * outline(v);
    float reach = iSize.x * (1.0 - uNotch * exp(-q * q * 14.0) * v * v * v);
    float angle = pitch;
    for (int i = 0; i < 6; i++) {
      float s = (float(i) + 0.5) / 6.0 * v;
      angle = pitch + curl * s + iMore.x * s * s * s;
      r += sin(angle) * reach * v / 6.0;
      h += cos(angle) * reach * v / 6.0;
    }
    angle = pitch + curl * v + iMore.x * v * v * v;
    float x = q * iSize.y;
    float wave = sin(q * 7.5 + iMore.z * 40.0 + v * 3.0) * v * v * (0.3 + abs(q));
    float lift = iSize.z * x * x / iSize.y + iSize.w * wave;
    r -= cos(angle) * lift;
    h += sin(angle) * lift;
    float turn = iSpin.x + iMore.y * x / max(r, 0.14);
    vec3 radial = vec3(cos(turn), 0.0, sin(turn));
    vec3 lateral = vec3(-sin(turn), 0.0, cos(turn));
    return (radial * r + vec3(0.0, h, 0.0) + lateral * x * (1.0 - iMore.y)) * uScale;
  }
`;

const PETAL_SHAPE = `
  {
    float u = position.x;
    float v = position.y;
    shapePosition = petal(u, v);
    float y = clamp(v, 0.03, 0.96);
    vec3 du = petal(u + 0.02, y) - petal(u - 0.02, y);
    vec3 dv = petal(u, y + 0.02) - petal(u, y - 0.02);
    shapeNormal = normalize(cross(du, dv));
    vAcross = normalize(normalMatrix * du);
    vPetal = vec4(u, v, iSpin.y, iMore.z);
  }
`;

const PETAL_FRAGMENT = `
  uniform vec3 uColors[3];
  uniform vec4 uBands;
  uniform vec2 uVein;
  uniform float uGlow;
  uniform float uSad;
  uniform vec3 uGlowColor;
  varying vec4 vPetal;
  varying vec3 vAcross;
`;

const PETAL_COLOR = `
  vec4 grain = texture2D(uNoise, vPetal.xy * vec2(0.16, 0.3) + vPetal.w * 7.0);
  float vein = 0.5 + 0.5 * sin(vPetal.x * uVein.y + (grain.a - 0.5) * 5.0);
  vec3 petalColor = mix(uColors[0], uColors[1], smoothstep(uBands.x, uBands.y, vPetal.y + (grain.a - 0.5) * 0.2));
  petalColor = mix(petalColor, uColors[2], smoothstep(uBands.z, uBands.w, vPetal.y + (grain.a - 0.5) * 0.4) * 0.8);
  petalColor *= 1.0 - uVein.x * vein * vein * vein * (1.25 - vPetal.y);
  petalColor *= 0.9 + 0.2 * grain.r + (vPetal.w - 0.5) * 0.14;
  petalColor *= mix(0.42, 1.0, smoothstep(0.0, 0.5 + vPetal.z * 0.2, vPetal.y));
  petalColor = mix(petalColor, vec3(dot(petalColor, vec3(0.3, 0.5, 0.2))) * vec3(0.85, 0.8, 0.75), uSad * 0.5);
  diffuseColor.rgb = petalColor;
`;

const PETAL_NORMAL = `
  normal = normalize(normal + vAcross * cos(vPetal.x * uVein.y + (grain.a - 0.5) * 5.0) * 0.16 * (1.1 - vPetal.y));
`;

const PETAL_GLOW = `
  float heart = pow(clamp(1.0 - vPetal.y, 0.0, 1.0), 1.6);
  float fringe = pow(clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.0);
  totalEmissiveRadiance += uGlow * (petalColor * (0.34 + 0.35 * fringe) + mix(uGlowColor, vec3(1.0, 0.62, 0.2), 0.3) * heart * 0.45 + uGlowColor * 0.07);
  totalEmissiveRadiance += petalColor * fringe * 0.1;
`;

function petalGrid(columns, rows) {
  const positions = [];
  const index = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      positions.push((i / columns) * 2 - 1, 1 - (1 - j / rows) ** 1.7, 0);
    }
  }
  const across = columns + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * across + i;
      index.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(new Array(positions.length).fill(0), 3),
  );
  geometry.setIndex(index);
  return geometry;
}

function buildPetals(species, uniforms, random) {
  const data = {
    iSpin: [4, []],
    iSize: [4, []],
    iBend: [4, []],
    iMore: [4, []],
  };
  let count = 0;
  const rings = species.petals;
  rings.forEach((ring, r) => {
    for (let i = 0; i < ring.count; i++) {
      const vary = (amount) => 1 + (random() - 0.5) * amount;
      const lean = (random() - 0.5) * 9;
      const turn = radians(
        (ring.turn ?? r * 23) + (i / ring.count) * 360 + (random() - 0.5) * 7,
      );
      data.iSpin[1].push(
        turn,
        rings.length > 1 ? r / (rings.length - 1) : 0,
        ring.radius,
        ring.height + (i % 2) * 0.012,
      );
      data.iSize[1].push(
        ring.length * vary(0.12),
        ring.width * vary(0.12),
        ring.cup * vary(0.5),
        ring.ruffle * vary(0.8),
      );
      data.iBend[1].push(
        radians(ring.closed + lean),
        radians(ring.open + lean),
        radians(ring.curlClosed),
        radians(ring.curlOpen + lean),
      );
      data.iMore[1].push(radians(ring.roll), ring.wrap, random(), 0);
      count++;
    }
  });
  const parts = {
    key: "petal",
    uniforms,
    vertexHead: PETAL_HEAD,
    shape: PETAL_SHAPE,
    fragmentHead: PETAL_FRAGMENT,
    color: PETAL_COLOR,
    normal: PETAL_NORMAL,
    emissive: PETAL_GLOW,
    through: 1.05,
  };
  const mesh = new THREE.Mesh(
    instanced(petalGrid(...species.grid), data, count),
    dress(
      new THREE.MeshStandardMaterial({
        roughness: 0.62,
        side: THREE.DoubleSide,
      }),
      parts,
    ),
  );
  mesh.customDepthMaterial = shapeDepth(parts);
  return mesh;
}

const LEAF_HEAD = `
  ${STEM_CURVE}
  ${PETAL_HEAD}
`;

const LEAF_SHAPE = `
  ${PETAL_SHAPE}
  {
    vec3 root = along(iMore.w);
    vec2 wind = breeze(root + iSpin.x) * position.y * position.y * 0.09;
    shapePosition += root + vec3(wind.x, -abs(wind.x) * 0.3, wind.y);
  }
`;

const LEAF_COLOR = `
  vec4 grain = texture2D(uNoise, vPetal.xy * vec2(0.2, 0.4) + vPetal.w * 5.0);
  float side = abs(vPetal.x);
  float rib = 1.0 - smoothstep(0.02, 0.1, side);
  float ribs = pow(max(0.5 + 0.5 * sin((vPetal.y * 1.6 - side * 0.55) * 34.0), 0.0), 6.0) * (1.0 - rib);
  vec3 leafColor = mix(vec3(0.045, 0.17, 0.028), vec3(0.13, 0.34, 0.05), grain.a * 0.8 + vPetal.y * 0.25);
  leafColor = mix(leafColor, vec3(0.27, 0.46, 0.13), rib * 0.7 + ribs * 0.28);
  leafColor *= 0.82 + 0.3 * grain.r + (vPetal.w - 0.5) * 0.2;
  diffuseColor.rgb = leafColor;
`;

function buildLeaves(species, uniforms, random) {
  const { count, length, width, low } = species.leaves;
  const data = {
    iSpin: [4, []],
    iSize: [4, []],
    iBend: [4, []],
    iMore: [4, []],
  };
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? Math.PI : 0;
    const size = (1 - (i / count) * 0.45) * (0.85 + random() * 0.3);
    const toward = 0.55 + random() * 0.55;
    data.iSpin[1].push(side ? Math.PI - toward : toward, 0, 0.03, 0);
    data.iSize[1].push(length * size, width * size, 0.4, 0.035);
    const pitch = low ? 12 + random() * 12 : 46 + random() * 18;
    const curl = low ? 36 + random() * 25 : 62 + random() * 30;
    data.iBend[1].push(
      radians(pitch),
      radians(pitch),
      radians(curl),
      radians(curl),
    );
    data.iMore[1].push(
      0,
      0,
      random(),
      low ? 0.02 + i * 0.03 : 0.12 + (i / count) * 0.62,
    );
  }
  const parts = {
    key: "leaf",
    uniforms: {
      ...uniforms,
      uOutline: { value: new THREE.Vector3(...species.leaves.shape) },
      uNotch: { value: 0 },
      uOpen: { value: 1 },
    },
    vertexHead: LEAF_HEAD,
    shape: LEAF_SHAPE,
    fragmentHead: PETAL_FRAGMENT,
    color: LEAF_COLOR,
    normal:
      "normal = normalize(normal + vAcross * sign(vPetal.x) * 0.18 * smoothstep(0.0, 0.1, side));",
    through: 0.9,
  };
  const mesh = new THREE.Mesh(
    instanced(petalGrid(8, 12), data, count),
    dress(
      new THREE.MeshStandardMaterial({
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
      parts,
    ),
  );
  mesh.customDepthMaterial = shapeDepth(parts);
  return mesh;
}

function buildStem(uniforms) {
  const parts = {
    key: "stem",
    uniforms,
    vertexHead: `${STEM_CURVE}\nuniform float uScale;\nvarying float vStem;`,
    shape: `
      {
        float t = position.y + 0.5;
        vec3 ahead = normalize(along(min(t + 0.01, 1.0)) - along(min(t, 0.99)));
        vec3 side = normalize(cross(ahead, vec3(0.0, 0.0, 1.0)));
        vec3 front = cross(side, ahead);
        vec3 out3 = side * position.x + front * position.z;
        float thick = mix(0.075, 0.05, t) + 0.05 * smoothstep(0.93, 1.0, t);
        shapePosition = along(t) + out3 * thick * uScale;
        shapeNormal = normalize(out3);
        vStem = t;
      }
    `,
    fragmentHead: "varying float vStem;",
    color: `
      vec4 grain = texture2D(uNoise, vec2(vStem * 0.7, vWorld.x * 0.8));
      diffuseColor.rgb = mix(vec3(0.06, 0.2, 0.03), vec3(0.17, 0.36, 0.08), vStem * 0.6 + grain.r * 0.6 - 0.05);
      diffuseColor.rgb *= 0.8 + 0.4 * texture2D(uNoise, vec2(vWorld.x * 2.3, vStem * 0.2)).r;
    `,
    through: 0.25,
  };
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 1, 10, 28, true),
    dress(new THREE.MeshStandardMaterial({ roughness: 0.55 }), parts),
  );
  mesh.customDepthMaterial = shapeDepth(parts);
  return mesh;
}

function scatter(mesh, count, place) {
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    place(i, position, direction, scale, color);
    quaternion.setFromUnitVectors(UP, direction.normalize());
    mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
    mesh.setColorAt(i, color);
  }
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function buildDisc({ count, radius, dome, size, tall, colors }, random) {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 7, 6),
    dress(new THREE.MeshStandardMaterial({ roughness: 0.75 }), { key: "disc" }),
    count,
  );
  const [center, middle, edge] = colors.map((c) => new THREE.Color(c));
  scatter(mesh, count, (i, position, direction, scale, color) => {
    const t = Math.sqrt((i + 0.5) / count);
    const a = i * GOLDEN;
    const r = t * radius;
    const bulge = dome * (1 - t ** 2.4) - dome * 0.55 * Math.exp(-t * t * 14);
    position.set(Math.cos(a) * r, bulge + 0.03, Math.sin(a) * r);
    direction.set(Math.cos(a) * t * 0.8, 1, Math.sin(a) * t * 0.8);
    const s = size * (0.75 + t * 0.5) * (0.85 + random() * 0.3);
    scale.set(s, s * tall, s);
    if (t < 0.5) color.lerpColors(center, middle, t * 2);
    else color.lerpColors(middle, edge, (t - 0.5) * 2);
    color.multiplyScalar(0.75 + random() * 0.5);
  });
  return mesh;
}

function buildStamens(options, random) {
  const { count, length, spread, radius, height, colors, thick = 1 } = options;
  const profile = [
    [0.012, 0],
    [0.009, 0.45],
    [0.009, 0.84],
    [0.034, 0.87],
    [0.044, 0.93],
    [0.03, 0.99],
    [0, 1],
  ].map(([x, y]) => new THREE.Vector2(x * thick, y));
  const geometry = new THREE.LatheGeometry(profile, 7);
  const [filament, anther] = colors.map((c) => new THREE.Color(c));
  const tint = [];
  const y = geometry.getAttribute("position");
  for (let i = 0; i < y.count; i++) {
    tint.push(...(y.getY(i) > 0.85 ? anther : filament).toArray());
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  const mesh = new THREE.InstancedMesh(
    geometry,
    dress(
      new THREE.MeshStandardMaterial({ roughness: 0.6, vertexColors: true }),
      { key: "stamen" },
    ),
    count,
  );
  scatter(mesh, count, (i, position, direction, scale, color) => {
    const t = Math.sqrt((i + 0.6) / count);
    const a = i * GOLDEN;
    const tilt = radians(spread) * t * (0.8 + random() * 0.4);
    position.set(Math.cos(a) * radius * t, height, Math.sin(a) * radius * t);
    direction.set(
      Math.cos(a) * Math.sin(tilt),
      Math.cos(tilt),
      Math.sin(a) * Math.sin(tilt),
    );
    scale.set(0.42, length * (0.8 + random() * 0.35), 0.42);
    color.setScalar(0.85 + random() * 0.3);
  });
  return mesh;
}

const HALO_FRAGMENT = `
  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uPower;
  uniform float uTime;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.y, p.x + 0.00001);
    float edge = 1.0 - smoothstep(0.55, 1.0, r);
    float beams = 0.62 + 0.38 * sin(a * 9.0 + uTime * 0.7) * sin(a * 5.0 - uTime * 0.45);
    float soft = exp(-r * r * 4.2);
    vec3 color = uColor * soft * 2.2 + mix(uColor, vec3(1.0, 0.8, 0.4), 0.45) * beams * exp(-r * 2.4) * 1.7;
    gl_FragColor = vec4(color * edge * uPower, 0.0);
  }
`;

function buildHalo(color) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: HALO_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(...color) },
        uPower: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

function createFlower(species, index) {
  const random = seededRandom(index * 97 + 11);
  const uniforms = {
    uOpen: { value: 0.5 },
    uScale: { value: 1 },
    uGlow: { value: 0 },
    uSad: { value: 0 },
    uGlowColor: { value: new THREE.Color(...species.glow) },
    uColors: { value: species.colors.map((c) => new THREE.Color(c)) },
    uBands: { value: new THREE.Vector4(...species.bands) },
    uVein: { value: new THREE.Vector2(species.vein, species.veins) },
    uOutline: { value: new THREE.Vector3(...species.outline) },
    uNotch: { value: species.notch },
    uFrom: { value: new THREE.Vector3() },
    uBendA: { value: new THREE.Vector3() },
    uBendB: { value: new THREE.Vector3() },
    uTo: { value: new THREE.Vector3() },
  };
  const group = new THREE.Group();
  const head = new THREE.Group();
  const petals = buildPetals(species, uniforms, random);
  const heart = new THREE.Group();
  if (species.disc) heart.add(buildDisc(species.disc, random));
  if (species.stamens) heart.add(buildStamens(species.stamens, random));
  head.add(petals, heart);
  const leaves = buildLeaves(species, { ...uniforms }, random);
  const stem = buildStem(uniforms);
  const halo = buildHalo(species.glow);
  group.add(halo, head, leaves, stem);
  group.traverse((child) => {
    if (!child.isMesh || child === halo) return;
    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = false;
  });
  halo.frustumCulled = false;
  halo.renderOrder = 2;

  const spring = { open: 0.4, speed: 0 };
  const axis = new THREE.Vector3();
  const center = new THREE.Vector3();
  let sprout = 0;
  let glow = 0;
  let sad = 0;
  let droop = 0;

  return {
    group,
    center,
    color: species.glow,
    get glow() {
      return glow;
    },
    update(target, state, time, dt, reduced) {
      const goal = state ? 1 : 0;
      sprout = reduced
        ? goal
        : THREE.MathUtils.damp(sprout, goal, goal ? 3.4 : 7, dt);
      group.visible = sprout > 0.02;
      if (!group.visible || !target) return;

      const lit = Boolean(state?.lit);
      const wrong = Boolean(state?.wrong);
      const breath = reduced ? 0 : Math.sin(time * 0.9 + index * 1.7) * 0.035;
      const rest = wrong ? 0.05 : 0.27 + breath;
      const openTo = lit ? 1.02 : rest;
      const stiffness = lit ? 520 : 150;
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      for (let i = 0; i < steps; i++) {
        const h = dt / steps;
        const damping = reduced || !lit ? 2 : 1.15;
        spring.speed +=
          ((openTo - spring.open) * stiffness -
            spring.speed * Math.sqrt(stiffness) * damping) *
          h;
        spring.open += spring.speed * h;
      }
      glow = THREE.MathUtils.damp(glow, lit ? 1 : 0, lit ? 38 : 15, dt);
      sad = THREE.MathUtils.damp(sad, wrong ? 1 : 0, 8, dt);
      droop = THREE.MathUtils.damp(droop, wrong ? 1 : 0, 10, dt);

      const grown = sprout * sprout * (3 - 2 * sprout);
      const excite = THREE.MathUtils.clamp(spring.open - 0.27, -0.2, 0.85);
      const scale =
        target.scale * species.size * grown * (0.96 + excite * 0.13);
      const sway = reduced ? 0 : 1;
      const wave =
        (Math.sin(time * 1.25 + target.x * 0.5) * 0.6 +
          Math.sin(time * 2.1 + index * 2) * 0.4) *
        sway;
      const shake = reduced || !wrong ? 0 : Math.sin(time * 34) * 0.16 * droop;

      center.set(
        target.x + wave * 0.028 * target.scale + shake * 0.5,
        THREE.MathUtils.lerp(0.1, target.y - droop * 0.12, grown),
        target.z,
      );
      const face = radians(species.face + glow * 6 + droop * 18);
      const yaw = target.yaw + wave * 0.07 + shake;
      axis.set(
        Math.sin(face) * Math.sin(yaw) + wave * 0.03,
        Math.cos(face),
        Math.sin(face) * Math.cos(yaw),
      );
      axis.normalize();
      head.position.copy(center).addScaledVector(axis, -species.lift * scale);
      head.quaternion.setFromUnitVectors(UP, axis);
      heart.scale.setScalar(scale);
      uniforms.uScale.value = scale;
      uniforms.uOpen.value = spring.open;
      uniforms.uGlow.value = glow;
      uniforms.uSad.value = sad;
      for (const child of heart.children) {
        child.material.emissive.setRGB(1, 0.62, 0.2);
        child.material.emissiveIntensity = glow * 0.1;
      }

      const height = head.position.y;
      uniforms.uFrom.value.set(target.baseX, -0.1, target.z - 0.1);
      uniforms.uBendA.value.set(
        target.baseX + wave * 0.02,
        height * 0.45,
        target.z - 0.25,
      );
      uniforms.uBendB.value
        .copy(head.position)
        .addScaledVector(axis, -height * 0.16)
        .add(new THREE.Vector3(0, -height * 0.2, 0));
      uniforms.uTo.value.copy(head.position);

      halo.position.copy(center);
      halo.position.z -= 0.75 * target.scale;
      halo.scale.setScalar(target.scale * (2.1 + excite * 0.6));
      halo.material.uniforms.uPower.value = glow * (reduced ? 0.6 : 1);
      halo.material.uniforms.uTime.value = reduced ? 0 : time;
      halo.visible = glow > 0.01;
    },
  };
}

export function createFlowers(scene) {
  return SPECIES.map((species, i) => {
    const flower = createFlower(species, i);
    scene.add(flower.group);
    return flower;
  });
}
