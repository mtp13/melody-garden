import * as THREE from "../vendor/three.module.min.js";
import { FULLSCREEN_VERTEX, createPass, fullscreenTriangle } from "./passes.js";
import { seededRandom } from "./random.js";

export const HAZE = new THREE.Color(0.36, 0.5, 0.17);
const HALF_HEIGHT = 0.75;

const SKY = `
  varying vec2 vUv;
  uniform float uAspect;
  void main() {
    vec2 p = vec2((vUv.x - 0.5) * uAspect, (vUv.y - 0.5) * ${(HALF_HEIGHT * 2).toFixed(2)});
    float up = clamp(p.y / 0.7, 0.0, 1.0);
    vec3 color = mix(vec3(0.68, 0.82, 0.88), vec3(0.07, 0.31, 0.85), pow(up, 0.65));
    vec2 sun = p - vec2(-0.5 * uAspect * 0.62, 0.42);
    float d = length(sun);
    color += vec3(1.3, 1.0, 0.5) * exp(-d * d * 30.0) + vec3(0.4, 0.27, 0.08) * exp(-d * 5.0);
    if (p.y < 0.0) color = mix(vec3(${HAZE.toArray().join(", ")}), vec3(0.2, 0.34, 0.08), clamp(-p.y * 2.5, 0.0, 1.0));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const VIEW = `
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uLevel;
  uniform float uShift;
  uniform float uRainbow;
  uniform float uAspect;
  void main() {
    vec2 uv = vec2(0.5 + (vUv.x - 0.5) * 0.96 + uShift, 0.5 + (vUv.y - uLevel) / ${(HALF_HEIGHT * 2).toFixed(2)});
    vec3 color = texture2D(uMap, uv).rgb;
    vec2 p = vec2((vUv.x - 0.5) * uAspect - 0.12 * uAspect, vUv.y - uLevel + 0.12);
    float r = length(p / vec2(max(uAspect, 0.9) * 0.6, 0.52));
    float band = (r - 0.86) / 0.13;
    vec3 hue = clamp(abs(fract(vec3(0.0, 0.667, 0.333) + (1.0 - clamp(band, 0.0, 1.0)) * 0.76) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    float bow = smoothstep(0.0, 0.25, band) * (1.0 - smoothstep(0.75, 1.0, band)) * smoothstep(0.02, 0.3, p.y);
    float open = smoothstep(0.75, 1.02, color.b / max(color.g, 0.01));
    color *= mix(vec3(1.0), hue * 1.05 + 0.5, bow * uRainbow * open * 0.62);
    gl_FragColor = vec4(color, 1.0);
  }
`;

function discs(aspect) {
  const random = seededRandom(23);
  const place = [];
  const color = [];
  const add = (x, y, r, tint, alpha, glow = 0) => {
    place.push(x / (aspect / 2), y / HALF_HEIGHT, r, glow);
    color.push(...tint, alpha);
  };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const half = aspect / 2;
  const wide = Math.min(1.5, aspect / 1.4);
  const hills = (x) =>
    0.1 + 0.035 * Math.sin(x * 5 + 1) + 0.02 * Math.sin(x * 13);
  for (let i = 0; i < 520; i++) {
    const x = (random() * 2 - 1) * half * 1.05;
    const y = random() * hills(x);
    add(
      x,
      y,
      0.025 + random() * 0.03,
      mix([0.2, 0.36, 0.24], [0.4, 0.52, 0.26], random()),
      0.85,
    );
  }
  const crown = (x) => {
    const edge = Math.abs(x) / half;
    return (
      0.09 +
      0.44 * Math.min(1, 0.35 + aspect * 0.5) * edge ** 2.1 +
      0.055 * Math.sin(x * 7 + 2) +
      0.03 * Math.sin(x * 17)
    );
  };
  for (let i = 0; i < 2200; i++) {
    let x = 0;
    do x = (random() * 2 - 1) * half * 1.08;
    while (random() > crown(x) / 0.5);
    const top = crown(x);
    const y = top * random() ** 0.75;
    const lit = random() ** 2 * (0.35 + 0.65 * (y / Math.max(top, 0.05)));
    add(
      x,
      y,
      0.018 + random() * 0.04,
      mix([0.025, 0.1, 0.03], [0.3, 0.46, 0.07], lit),
      0.8,
    );
  }
  for (let i = 0; i < 75 * wide; i++) {
    const x = (random() * 2 - 1) * half;
    const y = crown(x) * (0.25 + random() * 0.8);
    add(
      x,
      y,
      0.01 + random() ** 2 * 0.032,
      mix([0.62, 0.85, 0.2], [1.25, 1.0, 0.34], random()),
      0.06 + random() * 0.17,
      1,
    );
  }
  for (let i = 0; i < 1300; i++) {
    const t = random();
    const y = 0.015 - t * 0.5;
    add(
      (random() * 2 - 1) * half * 1.05,
      y,
      0.012 + t * 0.07,
      mix([0.14, 0.27, 0.04], [0.42, 0.56, 0.14], random() ** 1.3),
      0.6,
    );
  }
  const petals = [
    [1.1, 0.45, 0.7],
    [1.2, 1, 0.3],
    [0.62, 0.5, 1.1],
    [1.25, 1.2, 1.1],
    [1.2, 0.42, 0.25],
  ];
  for (let i = 0; i < 260 * wide; i++) {
    const t = random() ** 1.4;
    const tint = petals[Math.floor(random() * petals.length)];
    add(
      (random() * 2 - 1) * half,
      -0.012 - t * 0.2,
      0.004 + t * 0.022 + random() * 0.004,
      tint,
      0.7,
      0.4,
    );
  }
  return { place, color, count: place.length / 4 };
}

function createDiscs(aspect) {
  const { place, color, count } = discs(aspect);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute(
    "iPlace",
    new THREE.InstancedBufferAttribute(new Float32Array(place), 4),
  );
  geometry.setAttribute(
    "iColor",
    new THREE.InstancedBufferAttribute(new Float32Array(color), 4),
  );
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    uniforms: { uAspect: { value: aspect } },
    vertexShader: `
      attribute vec4 iPlace;
      attribute vec4 iColor;
      uniform float uAspect;
      varying vec2 vDisc;
      varying vec4 vColor;
      varying float vRim;
      void main() {
        vDisc = position.xy;
        vColor = iColor;
        vRim = iPlace.w;
        vec2 size = vec2(iPlace.z / (uAspect * 0.5), iPlace.z / ${HALF_HEIGHT.toFixed(2)});
        gl_Position = vec4(iPlace.xy + position.xy * size, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vDisc;
      varying vec4 vColor;
      varying float vRim;
      void main() {
        float r = length(vDisc);
        float soft = 1.0 - smoothstep(mix(0.45, 0.78, vRim), 1.0, r);
        float cover = soft * vColor.a;
        gl_FragColor = vec4(vColor.rgb * (1.0 + vRim * 0.35 * smoothstep(0.5, 0.9, r)) * cover, cover);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createBackdrop(scene) {
  const target = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const sky = createPass(SKY, { uAspect: { value: 1 } });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    uMap: { value: target.texture },
    uLevel: { value: 0.6 },
    uShift: { value: 0 },
    uRainbow: { value: 0 },
    uAspect: { value: 1 },
  };
  const view = new THREE.Mesh(
    fullscreenTriangle(),
    new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: VIEW,
      uniforms,
      depthTest: false,
      depthWrite: false,
    }),
  );
  view.frustumCulled = false;
  view.renderOrder = -10;
  scene.add(view);

  return {
    bake(renderer, aspect) {
      uniforms.uAspect.value = aspect;
      sky.uniforms.uAspect.value = aspect;
      const height = 900;
      target.setSize(Math.round(Math.min(2048, height * aspect)), height);
      sky.render(renderer, target);
      const mesh = createDiscs(aspect);
      renderer.render(mesh, camera);
      renderer.setRenderTarget(null);
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    update(horizon, shift, rainbow) {
      uniforms.uLevel.value = 1 - horizon;
      uniforms.uShift.value = shift;
      uniforms.uRainbow.value = rainbow;
    },
  };
}
