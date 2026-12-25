import * as THREE from "../vendor/three.module.min.js";

export const SUN = new THREE.Vector3(-0.56, 0.72, 0.4).normalize();

export const shared = {
  uNoise: { value: null },
  uTime: { value: 0 },
  uWind: { value: 1 },
  uSpread: { value: 1 },
  uCameraZ: { value: 14 },
  uGrowth: { value: 0 },
};

const VERTEX_HEAD = `
  uniform float uTime;
  uniform float uWind;
  uniform float uSpread;
  uniform float uCameraZ;
  uniform float uGrowth;
  varying vec3 vWorld;

  vec2 breeze(vec3 p) {
    float gust = 0.6 + 0.4 * sin(p.x * 0.22 - uTime * 0.8 + p.z * 0.1);
    float x = sin(p.x * 0.55 + p.z * 0.35 - uTime * 1.5) * 0.6
      + sin(p.x * 1.7 - p.z * 0.9 - uTime * 2.7) * 0.25 + 0.35;
    float z = sin(p.z * 0.8 + p.x * 0.3 - uTime * 1.1) * 0.4;
    return vec2(x, z) * gust * uWind;
  }
`;

const FRAGMENT_HEAD = `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uWind;
  varying vec3 vWorld;

  float dapple(vec3 p) {
    vec2 q = p.xz - vec2(${(SUN.x / SUN.y).toFixed(4)}, ${(SUN.z / SUN.y).toFixed(4)}) * p.y;
    vec2 sway = vec2(sin(uTime * 0.5), cos(uTime * 0.37)) * 0.006 * uWind;
    float leaves = texture2D(uNoise, q * 0.041 + sway).a * 0.65
      + texture2D(uNoise, q * 0.115 - sway * 1.7).a * 0.35;
    return smoothstep(0.4, 0.56, leaves);
  }
`;

const LIGHT = `
  float dappled = dapple(vWorld);
  reflectedLight.directDiffuse *= mix(0.42, 1.12, dappled);
  reflectedLight.directSpecular *= mix(0.15, 1.0, dappled);
  vec3 sunDirection = normalize((viewMatrix * vec4(${SUN.toArray()
    .map((v) => v.toFixed(4))
    .join(", ")}, 0.0)).xyz);
  float through = max(dot(-normal, sunDirection), 0.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * through * THROUGH * mix(0.35, 1.0, dappled);
`;

export function dress(material, parts) {
  const uniforms = { ...shared, ...parts.uniforms };
  const through = (parts.through ?? 0).toFixed(3);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\n${VERTEX_HEAD}\n${parts.vertexHead ?? ""}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        parts.shape
          ? `vec3 shapePosition; vec3 shapeNormal;\n${parts.shape}\nvec3 objectNormal = shapeNormal;`
          : "#include <beginnormal_vertex>",
      )
      .replace(
        "#include <begin_vertex>",
        `${parts.shape ? "vec3 transformed = shapePosition;" : "#include <begin_vertex>"}
        #ifdef USE_INSTANCING
          vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${FRAGMENT_HEAD}\n${parts.fragmentHead ?? ""}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>\n${parts.color ?? ""}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>\n${parts.normal ?? ""}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${parts.emissive ?? ""}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>\n${LIGHT.replace("THROUGH", through)}`,
      );
  };
  material.customProgramCacheKey = () => parts.key;
  return material;
}

export function shapeDepth(parts) {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, parts.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\n${VERTEX_HEAD}\n${parts.vertexHead}`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 shapePosition; vec3 shapeNormal;\n${parts.shape}\nvec3 transformed = shapePosition;`,
      );
  };
  material.customProgramCacheKey = () => `${parts.key}-depth`;
  return material;
}

export function instanced(source, attributes, count) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = source.index;
  for (const [name, attribute] of Object.entries(source.attributes)) {
    geometry.setAttribute(name, attribute);
  }
  for (const [name, [size, data]] of Object.entries(attributes)) {
    geometry.setAttribute(
      name,
      new THREE.InstancedBufferAttribute(new Float32Array(data), size),
    );
  }
  geometry.instanceCount = count;
  return geometry;
}
