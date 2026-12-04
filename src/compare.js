import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import GUI from 'lil-gui';
import phongVert from './shaders/phong.vert.glsl?raw';
import phongFrag from './shaders/phong.frag.glsl?raw';

// Convert '#rrggbb' to 0..1 numbers (no colour-space conversion, to match our shader)
function hexToVec3(hex, out) {
  const n = parseInt(hex.slice(1), 16);
  out.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  return out;
}

// One canvas, two viewports: left = our shader, right = PBR
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / 2 / window.innerHeight, 0.1, 100);
camera.position.set(3, 2.5, 6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);
controls.enableDamping = true;

const sceneL = new THREE.Scene();
const sceneR = new THREE.Scene();
sceneL.background = new THREE.Color(0x111418);
sceneR.background = new THREE.Color(0x111418);

// The point every directional light and spotlight aims at
const target = new THREE.Vector3(0, 1, 0);

// The same three lights as the main page
const lightDefs = [
  { type: 0, pos: [3, 3, 0], colour: '#ffffff', intensity: 0.9 },
  { type: 1, pos: [-4, 5, -3], colour: '#6f8cff', intensity: 0.45 },
  { type: 2, pos: [-2.5, 4, 3], colour: '#ffb060', intensity: 1.0 },
];
const basePos = lightDefs.map((d) => new THREE.Vector3(...d.pos));
const lightPos = basePos.map((p) => p.clone());
const lightState = lightDefs.map((d) => ({ intensity: d.intensity }));

// Uniforms for OUR shader
const U = {
  uLightType: { value: lightDefs.map((d) => d.type) },
  uLightPos: { value: lightPos },
  uLightDir: { value: lightDefs.map(() => new THREE.Vector3(0, -1, 0)) },
  uLightColor: { value: lightDefs.map((d) => hexToVec3(d.colour, new THREE.Vector3())) },
  uLightIntensity: { value: lightDefs.map((d) => d.intensity) },
  uLightAtten: {
    value: [
      new THREE.Vector3(1, 0.09, 0.032),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(1, 0.09, 0.032),
    ],
  },
  uSpot: { value: [new THREE.Vector2(1, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, 0)] },
};
const modelUniform = { value: 0 };

function makeOurMaterial(hex, ks, shininess, metal = 0) {
  return new THREE.ShaderMaterial({
    vertexShader: phongVert,
    fragmentShader: phongFrag,
    uniforms: {
      ...U,
      uAmbientColor: { value: new THREE.Vector3(1, 1, 1) },
      uObjectColor: { value: hexToVec3(hex, new THREE.Vector3()) },
      uKa: { value: 0.15 },
      uKd: { value: 0.8 },
      uKs: { value: ks },
      uShininess: { value: shininess },
      uMetal: { value: metal },
      uModel: modelUniform,
      uView: { value: 0 },
    },
  });
}

// PBR materials
const pbrSphereMat = new THREE.MeshStandardMaterial({ color: '#4488ff', roughness: 0.35, metalness: 0 });
const pbrFloorMat = new THREE.MeshStandardMaterial({ color: '#999999', roughness: 0.85, metalness: 0 });

// Objects: left scene uses our shader, right scene uses PBR
const sphereL = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), makeOurMaterial('#4488ff', 0.6, 40));
const sphereR = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), pbrSphereMat);
const floorL = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), makeOurMaterial('#999999', 0.1, 10));
const floorR = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), pbrFloorMat);
[sphereL, sphereR].forEach((s) => { s.position.y = 1; });
[floorL, floorR].forEach((f) => { f.rotation.x = -Math.PI / 2; });
sceneL.add(sphereL, floorL);
sceneR.add(sphereR, floorR);

// Light markers in both scenes
function shapeFor(type) {
  if (type === 0) return new THREE.SphereGeometry(0.15, 16, 16);
  if (type === 1) return new THREE.OctahedronGeometry(0.22);
  return new THREE.BoxGeometry(0.28, 0.28, 0.28);
}
const markersL = lightDefs.map((d) => {
  const m = new THREE.Mesh(shapeFor(d.type), new THREE.MeshBasicMaterial({ color: d.colour }));
  sceneL.add(m);
  return m;
});
const markersR = lightDefs.map((d) => {
  const m = new THREE.Mesh(shapeFor(d.type), new THREE.MeshBasicMaterial({ color: d.colour }));
  sceneR.add(m);
  return m;
});

// PBR lights: the same three light types
const pbrLights = [
  new THREE.PointLight(0xffffff, 1, 0, 2),
  new THREE.DirectionalLight(0xffffff, 1),
  new THREE.SpotLight(0xffffff, 1, 0, 0.44, 0.4, 2),
];
pbrLights.forEach((l, i) => {
  l.color.set(lightDefs[i].colour);
  sceneR.add(l);
});
[pbrLights[1], pbrLights[2]].forEach((l) => {
  l.target.position.copy(target);
  sceneR.add(l.target);
});

// Calibration so both sides start roughly equally bright (PBR lights use physical units)
const PBR_BASE = [26, Math.PI, 26];

// Spotlight cone: cut-off angle (outer) and soft edge, applied to BOTH sides
const spot = { outer: 25, soft: 10 };
function updateSpot() {
  const outer = THREE.MathUtils.degToRad(spot.outer);
  const inner = THREE.MathUtils.degToRad(Math.max(0, spot.outer - spot.soft));
  U.uSpot.value[2].set(Math.cos(inner), Math.cos(outer));
  pbrLights[2].angle = outer;
  pbrLights[2].penumbra = Math.min(1, spot.soft / spot.outer);
}
updateSpot();

// Environment light for the PBR side (off by default)
const pmrem = new THREE.PMREMGenerator(renderer);
const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// Presets: our numbers and the closest PBR roughness / metalness
const presets = {
  Plastic: { colour: '#4488ff', ka: 0.15, kd: 0.80, ks: 0.60, n: 40, metal: 0, rough: 0.35, metalness: 0 },
  Metal:   { colour: '#d9b04a', ka: 0.10, kd: 0.30, ks: 0.90, n: 90, metal: 1, rough: 0.30, metalness: 1 },
  Rubber:  { colour: '#2b2b30', ka: 0.15, kd: 0.80, ks: 0.05, n: 5,  metal: 0, rough: 0.90, metalness: 0 },
  Wood:    { colour: '#8c5a2e', ka: 0.15, kd: 0.75, ks: 0.15, n: 15, metal: 0, rough: 0.70, metalness: 0 },
};

// Control panel
const params = {
  model: 'Phong',
  preset: 'Plastic',
  colour: '#4488ff',
  orbit: false,
  env: false,
  pbrBrightness: 1,
};
const gui = new GUI({ title: 'Comparison controls' });
const ourU = sphereL.material.uniforms;

function applyPreset(name) {
  const p = presets[name];
  params.colour = p.colour;
  hexToVec3(p.colour, ourU.uObjectColor.value);
  ourU.uKa.value = p.ka;
  ourU.uKd.value = p.kd;
  ourU.uKs.value = p.ks;
  ourU.uShininess.value = p.n;
  ourU.uMetal.value = p.metal;
  pbrSphereMat.color.set(p.colour);
  pbrSphereMat.roughness = p.rough;
  pbrSphereMat.metalness = p.metalness;
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

gui.add(params, 'preset', Object.keys(presets)).name('material preset').onChange(applyPreset);
gui.addColor(params, 'colour').name('colour (both sides)').onChange((v) => {
  hexToVec3(v, ourU.uObjectColor.value);
  pbrSphereMat.color.set(v);
});
gui.add(params, 'orbit').name('orbit the lights');
gui.add(params, 'env').name('environment light (PBR)').onChange((v) => {
  sceneR.environment = v ? envTexture : null;
});
gui.add(params, 'pbrBrightness', 0.2, 3, 0.01).name('PBR light brightness');

const ours = gui.addFolder('Our Phong material');
ours.add(params, 'model', ['Phong', 'Blinn-Phong']).name('lighting model').onChange((v) => {
  modelUniform.value = v === 'Phong' ? 0 : 1;
});
ours.add(ourU.uKa, 'value', 0, 1, 0.01).name('ka (ambient)');
ours.add(ourU.uKd, 'value', 0, 1, 0.01).name('kd (diffuse)');
ours.add(ourU.uKs, 'value', 0, 1, 0.01).name('ks (specular)');
ours.add(ourU.uShininess, 'value', 1, 300, 1).name('shininess n');
ours.add(ourU.uMetal, 'value', 0, 1, 0.01).name('metal tint');

const pbr = gui.addFolder('PBR material');
pbr.add(pbrSphereMat, 'roughness', 0, 1, 0.01);
pbr.add(pbrSphereMat, 'metalness', 0, 1, 0.01);

const lightsFolder = gui.addFolder('Lights (both sides)');
['point light', 'directional light', 'spotlight'].forEach((name, i) => {
  lightsFolder.add(lightState[i], 'intensity', 0, 2, 0.01).name(`${name} intensity`).onChange((v) => {
    U.uLightIntensity.value[i] = v;
  });
});
lightsFolder.add(spot, 'outer', 2, 60, 1).name('spot cone angle').onChange(updateSpot);
lightsFolder.add(spot, 'soft', 0.5, 30, 0.5).name('spot soft edge').onChange(updateSpot);

applyPreset('Plastic');

// Explanation panel open / close
const info = document.getElementById('cmp-info');
const infoTitle = info.querySelector('.cmp-title');
infoTitle.addEventListener('click', () => {
  info.classList.toggle('open');
  infoTitle.textContent = info.classList.contains('open')
    ? '▼ What is different, and why (click to close)'
    : '▲ What is different, and why (click to open)';
});

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / 2 / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// Render loop
const clock = new THREE.Clock();
let angle = 0;

function animate() {
  requestAnimationFrame(animate);

  const dt = clock.getDelta();
  if (params.orbit) angle += dt * 0.5;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let i = 0; i < lightPos.length; i++) {
    lightPos[i].set(basePos[i].x * c + basePos[i].z * s, basePos[i].y, -basePos[i].x * s + basePos[i].z * c);
    markersL[i].position.copy(lightPos[i]);
    markersR[i].position.copy(lightPos[i]);
    pbrLights[i].position.copy(lightPos[i]);
    pbrLights[i].intensity = lightState[i].intensity * PBR_BASE[i] * params.pbrBrightness;
  }
  // Directional light and spotlight aim at the target point
  for (const i of [1, 2]) {
    U.uLightDir.value[i].copy(target).sub(lightPos[i]).normalize();
  }

  controls.update();

  const w = window.innerWidth;
  const h = window.innerHeight;
  const half = Math.floor(w / 2);

  renderer.setViewport(0, 0, half, h);
  renderer.setScissor(0, 0, half, h);
  renderer.render(sceneL, camera);

  renderer.setViewport(half, 0, w - half, h);
  renderer.setScissor(half, 0, w - half, h);
  renderer.render(sceneR, camera);
}
animate();