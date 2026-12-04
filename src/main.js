import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DragControls } from 'three/examples/jsm/controls/DragControls.js';
import GUI from 'lil-gui';
import phongVert from './shaders/phong.vert.glsl?raw';
import phongFrag from './shaders/phong.frag.glsl?raw';

// Scene, camera, renderer
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111418);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(3, 2.5, 6);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);
controls.enableDamping = true;

// The point every directional light and spotlight aims at
const target = new THREE.Vector3(0, 1, 0);

// Convert '#rrggbb' to 0..1 numbers (no colour-space conversion, to match our shader)
function hexToVec3(hex, out) {
  const n = parseInt(hex.slice(1), 16);
  out.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  return out;
}

// The three lights
const lightDefs = [
  { name: 'Light 1: point', type: 0, pos: [3, 3, 0], colour: '#ffffff', intensity: 0.9,
    shape: new THREE.SphereGeometry(0.15, 16, 16) },
  { name: 'Light 2: directional (sun)', type: 1, pos: [-4, 5, -3], colour: '#6f8cff', intensity: 0.45,
    shape: new THREE.OctahedronGeometry(0.22) },
  { name: 'Light 3: spotlight', type: 2, pos: [-2.5, 4, 3], colour: '#ffb060', intensity: 1.0,
    shape: new THREE.BoxGeometry(0.28, 0.28, 0.28) },
];

// Draggable markers: each marker's position IS the light's position uniform
const markers = lightDefs.map((d) => {
  const m = new THREE.Mesh(d.shape, new THREE.MeshBasicMaterial({ color: d.colour }));
  m.position.set(...d.pos);
  scene.add(m);
  return m;
});

const lightParams = lightDefs.map((d) => ({ colour: d.colour, intensity: d.intensity }));

// Uniform arrays shared by every material (the sphere and the floor use the same objects)
const lightUniforms = {
  uLightType: { value: lightDefs.map((d) => d.type) },
  uLightPos: { value: markers.map((m) => m.position) },
  uLightDir: { value: lightDefs.map(() => new THREE.Vector3(0, -1, 0)) },
  uLightColor: { value: lightDefs.map((d) => hexToVec3(d.colour, new THREE.Vector3())) },
  uLightIntensity: { value: lightParams.map((p) => p.intensity) },
  uLightAtten: {
    value: [
      new THREE.Vector3(1, 0.09, 0.032),
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(1, 0.09, 0.032),
    ],
  },
  uSpot: { value: [new THREE.Vector2(1, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, 0)] },
};

// Spotlight cone: cut-off angle (outer) and soft edge (how far inside it the fade starts)
const spot = { outer: 25, soft: 10 };
function updateSpot() {
  const outer = THREE.MathUtils.degToRad(spot.outer);
  const inner = THREE.MathUtils.degToRad(Math.max(0, spot.outer - spot.soft));
  lightUniforms.uSpot.value[2].set(Math.cos(inner), Math.cos(outer));
}
updateSpot();

// Lighting model (0 = Phong, 1 = Blinn-Phong) and debug view, shared by every material
const modelUniform = { value: 0 };
const viewUniform = { value: 0 };

function makeMaterial(hex, ks, shininess, metal = 0) {
  return new THREE.ShaderMaterial({
    vertexShader: phongVert,
    fragmentShader: phongFrag,
    uniforms: {
      ...lightUniforms,
      uAmbientColor: { value: new THREE.Vector3(1, 1, 1) },
      uObjectColor: { value: hexToVec3(hex, new THREE.Vector3()) },
      uKa: { value: 0.15 },
      uKd: { value: 0.8 },
      uKs: { value: ks },
      uShininess: { value: shininess },
      uMetal: { value: metal },
      uModel: modelUniform,
      uView: viewUniform,
    },
  });
}

// Objects
const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), makeMaterial('#4488ff', 0.6, 40));
sphere.position.y = 1;
scene.add(sphere);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), makeMaterial('#999999', 0.1, 10));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// Lines from the directional light and the spotlight to the point they aim at
const aimLines = [1, 2].map((i) => {
  const geo = new THREE.BufferGeometry().setFromPoints([markers[i].position, target]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: lightDefs[i].colour }));
  line.frustumCulled = false;
  scene.add(line);
  return { line, i };
});

// Drag the markers with the mouse (orbiting is paused while dragging)
const drag = new DragControls(markers, camera, renderer.domElement);
drag.addEventListener('dragstart', () => { controls.enabled = false; });
drag.addEventListener('dragend', () => { controls.enabled = true; });

// Material presets: colour, ka, kd, ks, shininess, metal tint
const presets = {
  Plastic: { colour: '#4488ff', ka: 0.15, kd: 0.80, ks: 0.60, n: 40, metal: 0 },
  Metal:   { colour: '#d9b04a', ka: 0.10, kd: 0.30, ks: 0.90, n: 90, metal: 1 },
  Rubber:  { colour: '#2b2b30', ka: 0.15, kd: 0.80, ks: 0.05, n: 5,  metal: 0 },
  Wood:    { colour: '#8c5a2e', ka: 0.15, kd: 0.75, ks: 0.15, n: 15, metal: 0 },
};

// Debug views
const views = {
  'Final (all terms)': 0,
  'Ambient only': 1,
  'Diffuse only': 2,
  'Specular only': 3,
  'Normals': 4,
};

// Control panel
const params = {
  model: 'Phong',
  view: 'Final (all terms)',
  orbit: false,
  preset: 'Plastic',
  colour: '#4488ff',
};
const gui = new GUI({ title: 'Lighting controls' });

gui
  .add(params, 'model', ['Phong', 'Blinn-Phong'])
  .name('lighting model')
  .onChange((v) => { modelUniform.value = v === 'Phong' ? 0 : 1; });

gui
  .add(params, 'view', Object.keys(views))
  .name('debug view')
  .onChange((v) => { viewUniform.value = views[v]; });

gui.add(params, 'orbit').name('orbit light 1');

const sphereUniforms = sphere.material.uniforms;

function applyPreset(name) {
  const p = presets[name];
  params.colour = p.colour;
  hexToVec3(p.colour, sphereUniforms.uObjectColor.value);
  sphereUniforms.uKa.value = p.ka;
  sphereUniforms.uKd.value = p.kd;
  sphereUniforms.uKs.value = p.ks;
  sphereUniforms.uShininess.value = p.n;
  sphereUniforms.uMetal.value = p.metal;
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

const matFolder = gui.addFolder('Sphere material');
matFolder.add(params, 'preset', Object.keys(presets)).name('preset').onChange(applyPreset);
matFolder.addColor(params, 'colour').name('colour').onChange((v) => {
  hexToVec3(v, sphereUniforms.uObjectColor.value);
});
matFolder.add(sphereUniforms.uKa, 'value', 0, 1, 0.01).name('ka (ambient)');
matFolder.add(sphereUniforms.uKd, 'value', 0, 1, 0.01).name('kd (diffuse)');
matFolder.add(sphereUniforms.uKs, 'value', 0, 1, 0.01).name('ks (specular)');
matFolder.add(sphereUniforms.uShininess, 'value', 1, 300, 1).name('shininess n');
matFolder.add(sphereUniforms.uMetal, 'value', 0, 1, 0.01).name('metal tint');

lightDefs.forEach((d, i) => {
  const f = gui.addFolder(d.name);
  f.add(lightParams[i], 'intensity', 0, 2, 0.01).onChange((v) => {
    lightUniforms.uLightIntensity.value[i] = v;
  });
  f.addColor(lightParams[i], 'colour').onChange((v) => {
    hexToVec3(v, lightUniforms.uLightColor.value[i]);
    markers[i].material.color.set(v);
  });
  if (d.type !== 1) {
    f.add(lightUniforms.uLightAtten.value[i], 'y', 0, 0.5, 0.001).name('attenuation (linear)');
    f.add(lightUniforms.uLightAtten.value[i], 'z', 0, 0.2, 0.0005).name('attenuation (quadratic)');
  }
  if (d.type === 2) {
    f.add(spot, 'outer', 2, 60, 1).name('cone angle (cut-off)').onChange(updateSpot);
    f.add(spot, 'soft', 0.5, 30, 0.5).name('soft edge').onChange(updateSpot);
  }
});

applyPreset('Plastic');

// ---------------------------------------------------------------------------
// EXPLAIN PANEL: click a point and see every number behind its colour.
// The maths below is the same as phong.frag.glsl, written in JavaScript.
// ---------------------------------------------------------------------------
const panel = document.createElement('div');
panel.id = 'explain';
document.body.appendChild(panel);

const hint = document.createElement('div');
hint.id = 'hint';
hint.textContent = 'Click the sphere or the floor to explain that pixel. Drag to orbit. Drag the light markers to move them.';
document.body.appendChild(hint);

const pin = document.createElement('div');
pin.id = 'pin';
document.body.appendChild(pin);

let selected = null; // { object, name, point, normal }

// Same as GLSL smoothstep(e0, e1, x)
function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Smooth normal at the clicked point: the shader interpolates the three vertex normals
// of the triangle, so we do exactly the same with barycentric weights.
function surfaceNormal(hit) {
  const geo = hit.object.geometry;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const { a, b, c } = hit.face;
  const pA = new THREE.Vector3().fromBufferAttribute(pos, a);
  const pB = new THREE.Vector3().fromBufferAttribute(pos, b);
  const pC = new THREE.Vector3().fromBufferAttribute(pos, c);
  const nA = new THREE.Vector3().fromBufferAttribute(nor, a);
  const nB = new THREE.Vector3().fromBufferAttribute(nor, b);
  const nC = new THREE.Vector3().fromBufferAttribute(nor, c);
  const local = hit.object.worldToLocal(hit.point.clone());
  const n = new THREE.Vector3();
  THREE.Triangle.getInterpolation(local, pA, pB, pC, nA, nB, nC, n);
  return n.transformDirection(hit.object.matrixWorld); // to world space and normalised
}

// The Phong / Blinn-Phong calculation for one surface point, term by term
function computeLighting(s) {
  const u = s.object.material.uniforms;
  const model = modelUniform.value;
  const N = s.normal;
  const P = s.point;
  const V = camera.position.clone().sub(P).normalize();
  const objCol = u.uObjectColor.value;
  const specTint = new THREE.Vector3(1, 1, 1).lerp(objCol, u.uMetal.value);

  // Ambient:  ka * Ia * colour
  const ambient = u.uAmbientColor.value.clone().multiply(objCol).multiplyScalar(u.uKa.value);
  const diffuse = new THREE.Vector3();
  const specular = new THREE.Vector3();
  const lights = [];

  for (let i = 0; i < lightDefs.length; i++) {
    const type = lightDefs[i].type;
    const intensity = lightUniforms.uLightIntensity.value[i];
    const info = { name: lightDefs[i].name, type, off: intensity <= 0 };
    if (info.off) { lights.push(info); continue; }

    let L;
    let atten = 1;
    info.distAtten = null;
    info.spotFactor = null;

    if (type !== 1) {
      // Point light or spotlight
      const toLight = markers[i].position.clone().sub(P);
      const d = toLight.length();
      L = toLight.divideScalar(d);
      const a = lightUniforms.uLightAtten.value[i];
      info.distAtten = 1 / (a.x + a.y * d + a.z * d * d);
      info.dist = d;
      atten = info.distAtten;
      if (type === 2) {
        const dir = lightUniforms.uLightDir.value[i].clone().normalize();
        const cosAngle = L.clone().negate().dot(dir);
        const sp = lightUniforms.uSpot.value[i];
        info.spotFactor = smoothstep(sp.y, sp.x, cosAngle);
        atten *= info.spotFactor;
      }
    } else {
      // Directional light
      L = lightUniforms.uLightDir.value[i].clone().negate().normalize();
    }

    const radiance = lightUniforms.uLightColor.value[i].clone().multiplyScalar(intensity * atten);
    const nDotL = Math.max(0, N.dot(L));
    const diff = radiance.clone().multiply(objCol).multiplyScalar(u.uKd.value * nDotL);

    let spec = 0;
    let dotTerm = 0;
    let R = null;
    let H = null;
    if (model === 0) {
      R = N.clone().multiplyScalar(2 * N.dot(L)).sub(L);
      dotTerm = Math.max(0, R.dot(V));
    } else {
      H = L.clone().add(V).normalize();
      dotTerm = Math.max(0, N.dot(H));
    }
    if (nDotL > 0) spec = Math.pow(dotTerm, u.uShininess.value);
    const specCol = radiance.clone().multiply(specTint).multiplyScalar(u.uKs.value * spec);

    Object.assign(info, { L, R, H, nDotL, atten, dotTerm, spec, diff, specCol });
    diffuse.add(diff);
    specular.add(specCol);
    lights.push(info);
  }

  const total = ambient.clone().add(diffuse).add(specular);
  return { V, ambient, diffuse, specular, total, lights };
}

// Read the pixel the GPU really drew at this surface point (only possible if it is visible)
const visRay = new THREE.Raycaster();
function readShaderPixel(point) {
  const ndc = point.clone().project(camera);
  if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || ndc.z > 1) return null;

  const dir = point.clone().sub(camera.position);
  const dist = dir.length();
  visRay.set(camera.position, dir.normalize());
  const first = visRay.intersectObjects([sphere, floor, ...markers], false)[0];
  if (!first || first.distance < dist - 0.02) return null; // something is in front of the point

  const gl = renderer.getContext();
  const x = Math.floor((ndc.x * 0.5 + 0.5) * gl.drawingBufferWidth);
  const y = Math.floor((ndc.y * 0.5 + 0.5) * gl.drawingBufferHeight);
  const px = new Uint8Array(4);
  gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

// Formatting helpers
const f3 = (x) => x.toFixed(3);
const fv = (v) => `(${f3(v.x)}, ${f3(v.y)}, ${f3(v.z)})`;
const to255 = (v) => [v.x, v.y, v.z].map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255));
const swatch = (v) => {
  const [r, g, b] = to255(v);
  return `<span class="sw" style="background:rgb(${r},${g},${b})"></span>`;
};
const typeName = ['point light', 'directional light', 'spotlight'];

function updateExplain() {
  if (!selected) return;
  const s = selected;
  const u = s.object.material.uniforms;
  const model = modelUniform.value;
  const r = computeLighting(s);

  let h = `<div class="ex-head"><b>Explain panel</b><span id="ex-close" title="Close">✕</span></div>`;
  h += `<div><b>${s.name}</b>, point P = ${fv(s.point)}</div>`;
  h += `<div>N (normal)  = ${fv(s.normal)}</div>`;
  h += `<div>V (to camera) = ${fv(r.V)}</div>`;
  h += `<div class="ex-dim">${model === 0 ? 'Phong' : 'Blinn-Phong'} | ka ${f3(u.uKa.value)}, kd ${f3(u.uKd.value)}, ks ${f3(u.uKs.value)}, n ${u.uShininess.value}</div>`;

  h += `<div class="ex-sec">Ambient = ka · Ia · colour</div>`;
  h += `<div>${fv(r.ambient)} ${swatch(r.ambient)}</div>`;

  r.lights.forEach((l) => {
    h += `<div class="ex-sec">${l.name}</div>`;
    if (l.off) { h += `<div class="ex-dim">switched off (intensity 0)</div>`; return; }
    h += `<div>L (to light) = ${fv(l.L)}</div>`;
    h += model === 0
      ? `<div>R = 2(N·L)N − L = ${fv(l.R)}</div>`
      : `<div>H = (L+V)/|L+V| = ${fv(l.H)}</div>`;
    h += `<div>N·L = ${f3(l.nDotL)}</div>`;
    if (l.type === 1) {
      h += `<div class="ex-dim">directional: no distance, no attenuation</div>`;
    } else {
      h += `<div>distance = ${f3(l.dist)}, attenuation 1/(c+l·d+q·d²) = ${f3(l.distAtten)}</div>`;
      if (l.type === 2) h += `<div>spotlight cone factor = ${f3(l.spotFactor)}</div>`;
    }
    h += `<div>diffuse = kd·Il·(N·L)·colour = ${fv(l.diff)} ${swatch(l.diff)}</div>`;
    h += `<div>${model === 0 ? 'R·V' : 'N·H'} = ${f3(l.dotTerm)}, ^n = ${l.spec.toFixed(4)}</div>`;
    h += `<div>specular = ks·Il·(${model === 0 ? 'R·V' : 'N·H'})^n = ${fv(l.specCol)} ${swatch(l.specCol)}</div>`;
  });

  h += `<div class="ex-sec">Total</div>`;
  h += `<div>Σ diffuse  = ${fv(r.diffuse)}</div>`;
  h += `<div>Σ specular = ${fv(r.specular)}</div>`;
  h += `<div>ambient + diffuse + specular = ${fv(r.total)}</div>`;
  const js = to255(r.total);
  h += `<div>final (clamped to 0..1) = rgb(${js.join(', ')}) ${swatch(r.total)}</div>`;

  h += `<div class="ex-sec">Check against the GPU</div>`;
  if (viewUniform.value !== 0) {
    h += `<div class="ex-dim">Set the debug view to "Final (all terms)" to compare.</div>`;
  } else {
    const px = readShaderPixel(s.point);
    if (!px) {
      h += `<div class="ex-dim">This point is off-screen or hidden. Orbit so you can see it.</div>`;
    } else {
      const diff = Math.max(Math.abs(px[0] - js[0]), Math.abs(px[1] - js[1]), Math.abs(px[2] - js[2]));
      h += `<div>shader pixel = rgb(${px[0]}, ${px[1]}, ${px[2]})</div>`;
      h += `<div>JS result   = rgb(${js.join(', ')})</div>`;
      h += diff <= 6
        ? `<div class="ex-ok">max difference ${diff}/255: match ✓</div>`
        : `<div class="ex-bad">max difference ${diff}/255: check this one</div>`;
      h += `<div class="ex-dim">Tiny differences are normal: the GPU samples the pixel centre.</div>`;
    }
  }

  panel.innerHTML = h;
}

// Click (not drag) on the canvas selects a point
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downX = 0;
let downY = 0;

renderer.domElement.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return; // it was a drag

  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects([...markers, sphere, floor], false)[0];
  if (!hit || markers.includes(hit.object)) return;

  selected = {
    object: hit.object,
    name: hit.object === sphere ? 'Sphere' : 'Floor',
    point: hit.point.clone(),
    normal: surfaceNormal(hit),
  };
  panel.style.display = 'block';
  updateExplain();
});

panel.addEventListener('click', (e) => {
  if (e.target.id === 'ex-close') {
    selected = null;
    panel.style.display = 'none';
    pin.style.display = 'none';
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Render loop
let lastExplain = 0;

function animate() {
  requestAnimationFrame(animate);

  if (params.orbit) {
    const t = (performance.now() / 1000) * 0.6;
    markers[0].position.set(Math.cos(t) * 3, 3, Math.sin(t) * 3);
  }

  // Keep the markers above the floor
  markers.forEach((m) => { m.position.y = Math.max(0.3, m.position.y); });

  // Directional light and spotlight always aim at the target point
  for (const { line, i } of aimLines) {
    lightUniforms.uLightDir.value[i].copy(target).sub(markers[i].position).normalize();
    const p = line.geometry.attributes.position;
    p.setXYZ(0, markers[i].position.x, markers[i].position.y, markers[i].position.z);
    p.setXYZ(1, target.x, target.y, target.z);
    p.needsUpdate = true;
  }

  controls.update();
  renderer.render(scene, camera);

  // Keep the explain panel live (moving lights or the camera changes the numbers).
  // This runs right after the render so the GPU pixel we read is the current one.
  if (selected) {
    const ndc = selected.point.clone().project(camera);
    const onScreen = Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && ndc.z < 1;
    pin.style.display = onScreen ? 'block' : 'none';
    pin.style.left = `${(ndc.x * 0.5 + 0.5) * window.innerWidth}px`;
    pin.style.top = `${(-ndc.y * 0.5 + 0.5) * window.innerHeight}px`;

    const now = performance.now();
    if (now - lastExplain > 120) {
      lastExplain = now;
      updateExplain();
    }
  }
}
animate();