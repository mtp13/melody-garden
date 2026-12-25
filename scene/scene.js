import * as THREE from "../vendor/three.module.min.js";
import { HAZE, createBackdrop } from "./backdrop.js";
import { createButterflies } from "./butterflies.js";
import { createFlowers } from "./flowers.js";
import { createMeadow } from "./meadow.js";
import { SUN, shared } from "./nature.js";
import { createNoise } from "./passes.js";
import { createPost } from "./post.js";
import { createSparkles } from "./sparkles.js";
import { createTrees } from "./trees.js";

const FIELD_OF_VIEW = 30;
const TANGENT = Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
const HEAD_SHARE = 0.46;
const FULL_BLOOM_ROUND = 12;
const MIN_QUALITY = 0.5;
const { clamp, damp } = THREE.MathUtils;

function bakeEnvironment(renderer, scene) {
  const studio = new THREE.Scene();
  const add = (geometry, color, place) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(...color),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...place);
    studio.add(mesh);
  };
  add(new THREE.SphereGeometry(50, 32, 16), [0.62, 0.82, 1.05], [0, 0, 0]);
  add(
    new THREE.SphereGeometry(48, 32, 12, 0, Math.PI * 2, Math.PI * 0.53, 2),
    [0.2, 0.32, 0.09],
    [0, 0, 0],
  );
  add(new THREE.SphereGeometry(7, 24, 16), [11, 9, 6.4], [-24, 30, 16]);
  add(new THREE.SphereGeometry(13, 24, 16), [1.5, 1.35, 1.1], [26, 10, 26]);
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(studio, 0.03).texture;
  generator.dispose();
  for (const { geometry, material } of studio.children) {
    geometry.dispose();
    material.dispose();
  }
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  if (
    !renderer.extensions.has("EXT_color_buffer_float") &&
    !renderer.extensions.has("EXT_color_buffer_half_float")
  ) {
    throw new Error("This device cannot draw to half-float textures.");
  }
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 20, 60);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 200);
  const noise = createNoise();
  shared.uNoise.value = noise.texture;
  const post = createPost(noise);

  let cssWidth = 1;
  let cssHeight = 1;
  let dpr = 1;
  let quality = 1;
  let time = 0;
  let growth = 0;
  let round = 0;
  let calm = 0;
  let fresh = true;
  const lens = { distance: 14, height: 3, horizon: 0.4 };
  const slots = [];
  const speed = {
    skip: 3,
    frames: [],
    total: 0,
    before: 0,
    quality: 1,
    settled: false,
  };

  noise.bake(renderer);
  bakeEnvironment(renderer, scene);
  scene.environmentIntensity = 0.62;

  const sun = new THREE.DirectionalLight(0xffedcf, 4.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 2.5;
  const fill = new THREE.DirectionalLight(0xffb9d2, 0.75);
  fill.position.set(0.7, 0.25, 0.65);
  const song = new THREE.PointLight(0xffffff, 0, 9, 1.5);
  scene.add(sun, sun.target, fill, song);

  const backdrop = createBackdrop(scene);
  createMeadow(scene);
  const trees = createTrees(scene);
  const flowers = createFlowers(scene);
  const butterflies = createButterflies(scene);
  const sparkles = createSparkles(scene);

  function applySize() {
    renderer.setPixelRatio(dpr * quality);
    renderer.setSize(cssWidth, cssHeight, false);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.resize(size.x, size.y, quality < 0.7 ? 0 : 4);
  }

  function setQuality(value) {
    quality = value;
    speed.skip = 3;
    speed.frames = [];
    speed.total = 0;
    applySize();
  }

  function watchSpeed(frameSeconds) {
    if (speed.settled) return;
    if (speed.skip > 0) {
      speed.skip -= 1;
      return;
    }
    speed.frames.push(frameSeconds);
    speed.total += Math.min(0.25, frameSeconds);
    if (speed.total < 1) return;
    speed.frames.sort((a, b) => a - b);
    const typical = speed.frames[speed.frames.length >> 1];
    speed.frames = [];
    speed.total = 0;
    if (speed.before && typical > speed.before * 0.92) {
      speed.settled = true;
      setQuality(speed.quality);
      return;
    }
    speed.before = 0;
    if (typical > 0.021 && quality > MIN_QUALITY) {
      speed.before = typical;
      speed.quality = quality;
      const step = clamp(Math.sqrt(0.016 / typical), 0.5, 0.85);
      setQuality(Math.max(MIN_QUALITY, quality * step));
    }
  }

  function frameGarden(rects, dt, snap) {
    const size = rects[0].width;
    const lowest = Math.max(...rects.map((r) => r.top + r.height / 2));
    const highest = Math.min(...rects.map((r) => r.top + r.height / 2));
    const perUnit = size * HEAD_SHARE;
    const distance = cssHeight / (2 * TANGENT * perUnit);
    const ground = clamp(
      lowest + size * 1.35,
      cssHeight * 0.8,
      cssHeight * 0.95,
    );
    const horizon = clamp(
      (highest + lowest) / 2 - size * 0.12,
      cssHeight * 0.3,
      cssHeight * 0.47,
    );
    const goal = {
      distance,
      height: (Math.max(ground, lowest + size * 0.7) - horizon) / perUnit,
      horizon: horizon / cssHeight,
    };
    for (const key of Object.keys(goal)) {
      lens[key] = snap ? goal[key] : damp(lens[key], goal[key], 5, dt);
    }

    rects.forEach((rect, i) => {
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const slot = (slots[i] ??= { x, y, size, z: 0, lean: 0 });
      const below = rects.find(
        (other) =>
          other.top > rect.top + size * 0.5 &&
          Math.abs(other.left - rect.left) < size * 0.45,
      );
      const inward = x < cssWidth / 2 ? 1 : -1;
      const goals = {
        x,
        y,
        size,
        z: -clamp((lowest - y) / size, 0, 3) * 1.25,
        lean: below ? inward * 0.62 : inward * 0.12,
      };
      for (const key of Object.keys(goals)) {
        slot[key] = snap ? goals[key] : damp(slot[key], goals[key], 6, dt);
      }
    });
  }

  function aim(drift) {
    const perUnit = cssHeight / (2 * TANGENT * lens.distance);
    camera.position.set(drift, lens.height, lens.distance);
    camera.setViewOffset(
      cssWidth,
      cssHeight,
      -drift * perUnit,
      cssHeight * (0.5 - lens.horizon),
      cssWidth,
      cssHeight,
    );
    return perUnit;
  }

  function targetFor(slot, drift, perUnit) {
    const scale = cssHeight / (2 * TANGENT * (lens.distance - slot.z));
    const x = (slot.x - cssWidth / 2 - drift * perUnit) / scale + drift;
    return {
      x,
      y: lens.height + (lens.horizon * cssHeight - slot.y) / scale,
      z: slot.z,
      scale: (slot.size * HEAD_SHARE) / scale,
      baseX: x + (slot.lean * slot.size) / scale,
      yaw: clamp((-x / lens.distance) * 1.1, -0.35, 0.35),
    };
  }

  function bake() {
    noise.bake(renderer);
    bakeEnvironment(renderer, scene);
    backdrop.bake(renderer, cssWidth / cssHeight);
  }
  canvas.addEventListener("webglcontextrestored", bake);

  return {
    resize(width, height, pixelRatio) {
      cssWidth = width;
      cssHeight = height;
      dpr = pixelRatio;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      applySize();
      backdrop.bake(renderer, camera.aspect);
      fresh = true;
    },
    setRound(value) {
      round = value;
    },
    sing(i, reduced) {
      const flower = flowers[i];
      sparkles.burst(flower.center, 1, flower.color, reduced);
    },
    celebrate(reduced) {
      sparkles.shower(
        TANGENT * camera.aspect * lens.distance,
        lens.height + lens.horizon * 2 * TANGENT * lens.distance,
        reduced ? 14 : 90,
      );
    },
    render(view, frameSeconds, dt, reduced) {
      watchSpeed(frameSeconds);
      time += dt;
      const goal = clamp(round / FULL_BLOOM_ROUND, 0, 1) ** 0.8;
      growth = reduced ? goal : damp(growth, goal, 1.1, dt);
      calm = damp(calm, view.listening ? 1 : 0, 3, dt);
      frameGarden(
        view.flowers.map((f) => f.rect),
        dt,
        fresh || reduced,
      );
      fresh = false;

      const drift = reduced ? 0 : Math.sin(time * 0.17) * 0.3;
      const perUnit = aim(drift);
      const halfWidth = cssWidth / 2 / perUnit;
      const top = lens.height + (lens.horizon * cssHeight) / perUnit;

      shared.uTime.value = reduced ? 0 : time;
      shared.uWind.value = reduced ? 0 : 1;
      shared.uSpread.value = TANGENT * camera.aspect * 1.12;
      shared.uCameraZ.value = lens.distance;
      shared.uGrowth.value = growth;
      scene.fog.near = lens.distance + 6;
      scene.fog.far = lens.distance + 52;

      const reach = Math.max(halfWidth, top * 0.6) + 2;
      sun.target.position.set(0, top * 0.42, -1);
      sun.position.copy(sun.target.position).addScaledVector(SUN, 30);
      Object.assign(sun.shadow.camera, {
        left: -reach,
        right: reach,
        top: top * 0.75,
        bottom: -top * 0.75,
        near: 4,
        far: 60,
      });
      sun.shadow.camera.updateProjectionMatrix();

      let singer = null;
      flowers.forEach((flower, i) => {
        const slot = slots[i];
        const target = slot && targetFor(slot, drift, perUnit);
        flower.update(target, view.flowers[i], time, dt, reduced);
        if (flower.glow > (singer?.glow ?? 0.01)) singer = flower;
        if (
          view.flowers[i]?.lit &&
          !reduced &&
          Math.random() < 1 - Math.exp(-dt * 26)
        ) {
          sparkles.shimmer(flower.center, 1, flower.color);
        }
      });
      song.intensity = singer ? singer.glow * 5 : 0;
      if (singer) {
        song.color.setRGB(...singer.color);
        song.position.copy(singer.center);
        song.position.y -= 0.4;
        song.position.z -= 1.2;
      }

      const treeZ = 1.2;
      const treeUnit = cssHeight / (2 * TANGENT * (lens.distance - treeZ));
      trees.place(
        cssWidth / 2 / treeUnit,
        lens.height + (lens.horizon * cssHeight) / treeUnit,
        treeZ,
        clamp(
          (cssWidth * 0.3) / 3 / treeUnit,
          (cssHeight * 0.095) / treeUnit,
          1.5,
        ),
      );
      butterflies.update(
        2 + Math.floor(growth * 12),
        halfWidth,
        top,
        time,
        dt,
        reduced,
      );
      sparkles.update(time, dt, top);
      backdrop.update(
        lens.horizon,
        drift * 0.012,
        clamp((growth - 0.62) / 0.3, 0, 1),
      );

      renderer.setRenderTarget(post.target);
      renderer.clear();
      renderer.render(scene, camera);
      post.render(renderer, time, {
        sway: reduced ? 0 : 1,
        exposure: 0.98 - calm * 0.3,
        rays: 0.17 + growth * 0.12,
      });
    },
  };
}
