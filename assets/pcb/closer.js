// Closer look: the carrier board as live 3D. Loaded on demand from the Core stop (index.html).
// The board comes up out of the tour's photo (same screen rect, near the same camera), turns to a
// three-quarter view, and offers Lift, Signal and X-ray. Geometry: assets/pcb/pcb.glb, exported from
// aquaNET-look.blend (one node per liftable module, M_<id>, the rest in M_carrier).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const BASE = new URL(".", import.meta.url).href;
const EXP_BENCH = 1.05, EXP_PHOTO = 1.3;   // the tour's photo is brighter than the bench light
const V = "?v=2";
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
const HOLD_FRAME = new URLSearchParams(location.search).has("hold");   // ?hold: the 3D board stays on the tour frame, for comparing
const SLOW = Math.max(1, +new URLSearchParams(location.search).get("slow") || 1);   // ?slow=5 to watch the moves frame by frame

// ---------- content ----------
export const PARTS = [
  { id: "sim800l", group: "Radio", name: "SIM800L", role: "2G modem",
    what: "Will send the readings over the 2G mobile network.",
    specs: [["Bands", "850 / 900 / 1800 / 1900 MHz"], ["Supply", "3.4 – 4.4 V"], ["Peak", "≈ 2 A transmit bursts"]], link: "UART to the ESP32" },
  { id: "c1", group: "Radio", name: "1000 µF", role: "capacitor",
    what: "Stores charge beside the modem. The modem draws up to 2 A in short bursts, and this keeps the supply steady so it doesn't reset.",
    specs: [["Capacitance", "1000 µF"], ["Rating", "10 V · 105 °C"], ["Type", "Low-ESR electrolytic"]], link: "Across the modem's supply" },
  { id: "esp32", group: "Controller", name: "ESP32", role: "controller",
    what: "Will wake up, read the probes, pass the data to the modem, then sleep to save power.",
    specs: [["CPU", "Dual-core, up to 240 MHz"], ["Inputs", "12-bit ADC for the probes"], ["USB", "CP2102, for flashing"]], link: "Reads the probes, drives the modem" },
  { id: "tp4056", group: "Power", name: "TP4056", role: "charger",
    what: "Charges the 18650 cells from the panel. A DW01 and an 8205A guard them against over-charge, over-discharge and shorts.",
    specs: [["Charge", "Up to 1 A, CC / CV"], ["Full at", "4.2 V"], ["Protection", "DW01 + 8205A"]], link: "Panel in, cells out" },
  { id: "ina219", group: "Power", name: "INA219", role: "power monitor",
    what: "Measures how much power the solar panel produces.",
    specs: [["Shunt", "0.1 Ω (R100)"], ["Range", "±3.2 A, up to 26 V"], ["Bus", "I²C"]], link: "Between the panel and the charger" },
  { id: "mt3608", group: "Power", name: "MT3608", role: "5 V boost",
    what: "Steps the cells' 3.7 V up to a steady 5 V.",
    specs: [["Input", "2 – 24 V"], ["Output", "Set to 5 V with the trimmer"], ["Switching", "1.2 MHz"]], link: "Cells in, 5 V out" },
  { id: "ph", group: "Sensors", name: "pH", role: "SEN0169-V2",
    what: "An industrial pH probe. Its signal board turns the probe's tiny voltage into one the ESP32 can read.",
    specs: [["Range", "0 – 14 pH"], ["Accuracy", "±0.1 pH at 25 °C"], ["Output", "Analog"]], link: "J3 → ESP32" },
  { id: "do", group: "Sensors", name: "Dissolved O₂", role: "SEN0237-A",
    what: "A galvanic oxygen probe: tells you whether fish could breathe in this water.",
    specs: [["Range", "0 – 20 mg/L"], ["Response", "98 % within 90 s"], ["Output", "Analog"]], link: "J4 → ESP32" },
  { id: "ec", group: "Sensors", name: "Conductivity", role: "DFR0300",
    what: "Measures how well the water conducts electricity, a stand-in for how much is dissolved in it.",
    specs: [["Range", "0 – 20 mS/cm"], ["Accuracy", "±5 % F.S."], ["Probe", "K = 1"]], link: "J5 → ESP32" },
  { id: "turb", group: "Sensors", name: "Turbidity", role: "SEN0189",
    what: "Shines light through the water: the cloudier it is, the less gets across.",
    specs: [["Supply", "5 V"], ["Response", "< 500 ms"], ["Output", "Analog or digital"]], link: "J6 → ESP32" },
  { id: "ds18b20", group: "Sensors", name: "Temperature", role: "DS18B20",
    what: "A sealed digital thermometer on a screw-terminal adapter.",
    specs: [["Range", "−55 to +125 °C"], ["Accuracy", "±0.5 °C (−10 to +85 °C)"], ["Bus", "1-Wire"]], link: "J7 → ESP32" },
];
const byId = Object.fromEntries(PARTS.map((p) => [p.id, p]));
const LIFT = { sim800l: 0.024, esp32: 0.026, tp4056: 0.024, ina219: 0.024, mt3608: 0.024, c1: 0.02, ph: 0.018, do: 0.018, ec: 0.018, turb: 0.018, ds18b20: 0.018 };

// Blender (x, y, z) in metres to the scene (glTF is y-up); the board's centre goes to the origin
const CENTRE = [0.092, 0.061, 0];
const B = (x, y, z) => new THREE.Vector3(x - CENTRE[0], z - CENTRE[2], -(y - CENTRE[1]));
// Signal: the order things happen in, as light arcs between parts (not literal traces).
const FLOWS = [
  { name: "Power", cap: "Solar panel → INA219 → TP4056 → 2 × 18650 → MT3608 → ESP32", color: 0xf2c46d, nodes: [{ label: "Solar panel", at: B(0.152, 0.112, 0.03) }, "ina219", "tp4056", { label: "2 × 18650", at: B(0.0435, 0.0765, 0.006) }, "mt3608", "esp32"] },
  { name: "Data", cap: "Five probes → ESP32 → SIM800L → 2G network", color: 0x8ee6c4, nodes: ["ph", "do", "ec", "turb", "ds18b20", "esp32", "sim800l", { label: "2G network", at: B(0.0088, 0.0935, 0.05) }], fan: 5 },
];

// ---------- state ----------
let THREEready = null, three = null;
const ui = {};
let open = false, mode = { lift: false, signal: false, xray: false }, selected = null, hovered = null;

function $(s, el = document) { return el.querySelector(s); }

// Load everything once; resolves to the scene bundle. Safe to call early (prefetch).
export function preload(onProgress) {
  if (!THREEready) THREEready = build(onProgress).catch((e) => { THREEready = null; throw e; });
  return THREEready;
}

async function build(onProgress) {
  const canvas = $("#clGl");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = EXP_BENCH;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 4);

  const draco = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
  const [gltf, hdr] = await Promise.all([
    new GLTFLoader().setDRACOLoader(draco).loadAsync(BASE + "pcb.glb" + V, (e) => e.total && onProgress?.(e.loaded / e.total)),
    new RGBELoader().loadAsync(BASE + "studio_512.hdr" + V),
  ]);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 1.2;
  // tilt the studio's softbox overhead so tops and metal catch it, like the reference photo
  scene.environmentRotation.set((40 * Math.PI) / 180, (40 * Math.PI) / 180, 0);
  hdr.dispose(); pm.dispose(); draco.dispose();

  // the key light gives the lifted modules their shadows on the carrier
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(-0.06, 0.32, 0.16);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.13, right: 0.13, top: 0.1, bottom: -0.1, near: 0.05, far: 0.6 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.0006; key.shadow.radius = 4;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(0.25, 0.2, -0.2); scene.add(fill);

  const root = new THREE.Group();
  root.position.set(-CENTRE[0], 0, CENTRE[1]);
  root.add(gltf.scene);
  scene.add(root);

  // one material set per module, so a module can glow or go glassy on its own
  const modules = {};
  gltf.scene.traverse((o) => {
    if (o.name.startsWith("M_")) modules[o.name.slice(2)] = { node: o, base: o.position.clone(), lift: spring(0), glow: spring(0), mats: [], h: 0, wave: null };
  });
  for (const [id, m] of Object.entries(modules)) {
    const cache = new Map();
    m.node.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = id !== "carrier"; o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const out = mats.map((mat) => {
        if (!cache.has(mat)) { const c = mat.clone(); c.userData.orig = { opacity: c.opacity, transparent: c.transparent, depthWrite: c.depthWrite, emissive: c.emissive.clone(), emissiveIntensity: c.emissiveIntensity }; cache.set(mat, c); }
        return cache.get(mat);
      });
      o.material = Array.isArray(o.material) ? out : out[0];
    });
    m.mats = [...cache.values()];
  }
  // bounds in scene space, at rest
  scene.updateMatrixWorld(true);
  for (const m of Object.values(modules)) {
    m.box = new THREE.Box3().setFromObject(m.node);
    m.centre = m.box.getCenter(new THREE.Vector3());
  }
  const carrierBox = new THREE.Box3().setFromObject(modules.carrier.node);
  const allBox = new THREE.Box3().setFromObject(root);

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: 0.12, maxDistance: 0.75, minPolarAngle: 0.12, maxPolarAngle: 2.0, rotateSpeed: 0.7, zoomSpeed: 0.8 });
  controls.enabled = false;
  controls.addEventListener("change", kick);
  controls.addEventListener("start", () => { camSprings = null; });

  three = { renderer, scene, camera, controls, modules, carrierBox, allBox, key, signal: null };
  // compile the shaders and allocate the shadow map now, while preloading: the first render otherwise
  // costs ~280 ms, and the tour shows the board right as the buoy lands
  poseCam(FRONT());
  await renderer.compileAsync(scene, camera).catch(() => {});
  // the X-ray's glassy variants too; each material keeps both programs, so the switch is instant
  xray(true);
  const glassy = renderer.compileAsync(scene, camera).catch(() => {});
  xray(false);
  await glassy;
  // at the tour stage's size, so showing it on the tour reallocates nothing
  const st = document.querySelector(".stage");
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(st?.clientWidth || innerWidth, st?.clientHeight || innerHeight, false);
  xray(true); renderer.render(scene, camera);   // a program's first draw costs ~200 ms: take it here, unseen
  xray(false); renderer.render(scene, camera);
  return three;
}

// ---------- tiny critically damped springs (Apple: damping 1, response in s) ----------
function spring(v, response = 0.45, zeta = 1) { return { v, x: v, vel: 0, response, zeta }; }
function stepSpring(s, dt) {
  const w = (2 * Math.PI) / s.response, k = w * w, c = 2 * s.zeta * w;
  for (let t = dt; t > 0; t -= 0.004) {
    const h = Math.min(0.004, t), a = -k * (s.x - s.v) - c * s.vel;
    s.vel += a * h; s.x += s.vel * h;
  }
  if (Math.abs(s.x - s.v) < 1e-5 && Math.abs(s.vel) < 1e-4) { s.x = s.v; s.vel = 0; return false; }
  return true;
}

// ---------- camera: a pose (target + orbit) and a screen map (where the image sits) ----------
const tmp = new THREE.Vector3();
function poseCam(p) {
  const { camera } = three;
  const el = p.el, az = p.az;
  if (p.fov && camera.fov !== p.fov) camera.fov = p.fov;
  camera.position.set(p.t.x + p.d * Math.cos(el) * Math.sin(az), p.t.y + p.d * Math.sin(el), p.t.z + p.d * Math.cos(el) * Math.cos(az));
  camera.lookAt(p.t);
  camera.updateMatrixWorld();
}
// project the 8 corners of a box with the camera as it is (no screen map): NDC rect
function ndcRect(box) {
  const { camera } = three;
  camera.updateProjectionMatrix();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < 8; i++) {
    tmp.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
    x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
  }
  return [x0, y0, x1, y1];
}
// a screen map that puts NDC rect r onto the pixel rect px (contain, centred)
function mapFor(r, px, W, H, mode = "contain") {
  const tx0 = (px[0] / W) * 2 - 1, tx1 = (px[2] / W) * 2 - 1, ty0 = 1 - (px[3] / H) * 2, ty1 = 1 - (px[1] / H) * 2;
  const sx = (tx1 - tx0) / (r[2] - r[0]), sy = (ty1 - ty0) / (r[3] - r[1]);
  const s = mode === "width" ? sx : Math.min(sx, sy);
  return { s, tx: (tx0 + tx1) / 2 - s * (r[0] + r[2]) / 2, ty: (ty0 + ty1) / 2 - s * (r[1] + r[3]) / 2 };
}
function applyMap(m) {
  const { camera } = three;
  camera.updateProjectionMatrix();
  const M = new THREE.Matrix4().set(m.s, 0, 0, m.tx, 0, m.s, 0, m.ty, 0, 0, 1, 0, 0, 0, 0, 1);
  camera.projectionMatrix.premultiply(M);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
const lerp = (a, b, t) => a + (b - a) * t;
const easeIO = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
const mixPose = (a, b, k) => ({ t: a.t.clone().lerp(b.t, k), az: lerp(a.az, b.az, k), el: lerp(a.el, b.el, k), d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), k)), fov: lerp(a.fov || 24, b.fov || 24, k) });
const mixMap = (a, b, k) => ({ s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), k)), tx: lerp(a.tx, b.tx, k), ty: lerp(a.ty, b.ty, k) });

const ORIGIN = () => new THREE.Vector3(0, 0.004, 0);
// the tour's photo is near-orthographic and seen from high up: a long lens, a steep angle
const FRONT = () => ({ t: ORIGIN(), az: 0, el: (47 * Math.PI) / 180, d: 1.0, fov: 12 });
const HERO = (portrait) => ({ t: ORIGIN(), az: (-24 * Math.PI) / 180, el: ((portrait ? 52 : 33) * Math.PI) / 180, d: portrait ? 0.46 : 0.4, fov: 24 });

let W = 0, H = 0, portrait = false, box = [0, 0, 0, 0], heroMap = null, fromRect = null;
function measure() {
  const dlg = ui.dlg;
  W = dlg.clientWidth; H = dlg.clientHeight;
  portrait = W < H || W <= 720;
  const b = ui.stage.getBoundingClientRect();
  box = [b.left, b.top, b.right, b.bottom];
  dlg.style.setProperty("--sx0", `${b.left}px`); dlg.style.setProperty("--sy0", `${b.top}px`); dlg.style.setProperty("--sy1", `${b.bottom}px`);
  const { renderer, camera } = three;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, portrait ? 1.75 : 2));
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  // the hero framing: the whole board, with room for lifted parts, fits the stage box
  poseCam(HERO(portrait));
  const pad = portrait ? 0.04 : 0.07;
  const bw = box[2] - box[0], bh = box[3] - box[1];
  heroMap = mapFor(ndcRect(three.allBox), [box[0] + bw * pad, box[1] + bh * (pad + 0.06), box[2] - bw * pad, box[3] - bh * pad], W, H);
}

// ---------- the render loop: runs only while something moves ----------
let raf = 0, last = 0, flight = null, camSprings = null, signalT = 0;
function kick() { if (!raf && open && three) { last = performance.now(); raf = requestAnimationFrame(frame); } }
function frame(now) {
  raf = -1;   // a frame is running: kick() (e.g. from the controls' change event) must not queue a second loop
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let busy = false;
  const { controls, modules, renderer, scene, camera } = three;

  if (flight) {
    const k = Math.min(1, (now - flight.t0) / flight.dur), e = flight.ease ? flight.ease(k) : k;
    poseCam(mixPose(flight.from, flight.to, e));
    if (flight.exp) renderer.toneMappingExposure = lerp(flight.exp[0], flight.exp[1], e);
    applyMap(mixMap(flight.mapFrom, flight.mapTo, e));
    flight.onFrame?.(k);
    if (k >= 1) { const f = flight; flight = null; f.done?.(); }
    busy = true;
  } else if (camSprings) {
    let moving = false;
    for (const s of Object.values(camSprings)) moving = stepSpring(s, dt) || moving;
    const p = { t: new THREE.Vector3(camSprings.tx.x, camSprings.ty.x, camSprings.tz.x), az: camSprings.az.x, el: camSprings.el.x, d: camSprings.d.x };
    controls.target.copy(p.t);
    poseCam(p);
    applyMap(heroMap);
    if (!moving) { camSprings = null; controls.update(); }
    busy = true;
  } else if (controls.enabled) {
    if (controls.update()) busy = true;
    applyMap(heroMap);
  }

  for (const [id, m] of Object.entries(modules)) {
    if (id === "carrier") continue;
    let roll = 0, pitch = 0;
    if (m.wave) {
      const w = m.wave, u = Math.min(1, Math.max(0, (now - w.at) / w.dur));
      const c = waveCurve(u, w.up), d = waveSlope(u, w.up);
      m.h = w.from + (w.to - w.from) * c;
      // lean into the direction the swell travels while it lifts, level out as it settles
      const amt = Math.abs(w.to - w.from) / 0.024;
      roll = -0.11 * d * amt * Math.sign(w.to - w.from || 1); pitch = -0.05 * d * amt * Math.sign(w.to - w.from || 1);
      if (u >= 1) m.wave = null; else busy = true;
    }
    const a = stepSpring(m.lift, dt), g = stepSpring(m.glow, dt);
    if (a || g) busy = true;
    m.node.position.y = m.base.y + m.h + m.lift.x;
    m.node.rotation.z = roll; m.node.rotation.x = pitch;
    if (g || m.glowSet !== m.glow.x) {
      m.glowSet = m.glow.x;
      const col = m.glowColor || ACCENT;
      for (const mat of m.mats) { mat.emissive.copy(mat.userData.orig.emissive).lerp(col, 0.32 * Math.min(1, m.glow.x)); }
    }
  }
  if (mode.signal && three.signal) { busy = stepSignal(now) || busy; }

  renderer.render(scene, camera);
  placeTags();
  raf = busy ? requestAnimationFrame(frame) : 0;
}
const ACCENT = new THREE.Color(0x8ee6c4);
// u: 0..1 through one part's ride on the wave
const smoother = (u) => u * u * u * (u * (u * 6 - 15) + 10);
function waveCurve(u, up) { return up ? smoother(u) + 0.16 * Math.sin(Math.PI * u) ** 2 * u : smoother(u); }
function waveSlope(u, up) { const e = 0.002, a = Math.max(0, u - e), b = Math.min(1, u + e); return (waveCurve(b, up) - waveCurve(a, up)) / (b - a); }
const offset = (m) => m.h + m.lift.x;   // how far a module sits above its rest place right now

// ---------- open / close ----------
let opening = null, returnFocus = null;
// ---------- on the tour frame ----------
let framed = null, framedKey = "";
function renderOnFrame() {
  const { renderer, camera, scene } = three;
  const host = renderer.domElement.parentNode;
  W = host.clientWidth; H = host.clientHeight;
  // resize only on a change: setSize reallocates the drawing buffer, and this runs on every tour camera frame
  const pr = Math.min(devicePixelRatio || 1, 2), c = renderer.domElement;
  if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
  if (c.width !== Math.floor(W * pr) || c.height !== Math.floor(H * pr)) renderer.setSize(W, H, false);
  camera.aspect = W / H;
  poseCam(FRONT());
  applyMap(mapFor(ndcRect(three.carrierBox), framed, W, H, "width"));
  renderer.toneMappingExposure = EXP_PHOTO;
  renderer.render(scene, camera);
}
export async function showOnFrame(rect, host, instant) {
  await preload();
  setupUI();
  if (open || opening) return;
  const c = three.renderer.domElement;
  framed = rect; framedKey = rect.join();
  if (c.parentNode !== host) { c.classList.add("instant"); c.classList.remove("on"); host.prepend(c); }
  c.tabIndex = -1;
  renderOnFrame();
  requestAnimationFrame(() => { c.classList.toggle("instant", !!instant); c.classList.add("on"); requestAnimationFrame(() => c.classList.remove("instant")); });
}
// the tour camera moved: follow it (skipped when the board's rect hasn't changed)
export function placeOnFrame(rect) {
  if (!three || !framed || open || opening) return;
  const key = rect.join();
  if (key === framedKey) return;
  framed = rect; framedKey = key;
  renderOnFrame();
}
export function hideFromFrame() {
  framed = null; framedKey = "";
  if (three && !open) three.renderer.domElement.classList.remove("on");
}

export async function openCloser({ rect, trigger } = {}) {
  if (open || opening) return;
  setupUI();
  returnFocus = trigger || document.activeElement;
  fromRect = rect;
  if (!three) {
    ui.dlg.showModal();
    open = true;
    document.documentElement.classList.add("closer-open");
    focusFirst();
    await loadBoard();
    if (!open || !three) return;
    fromRect = rect = null;   // already on the bench: no flight up from the tour
  }
  ui.status.textContent = ""; ui.retry.hidden = true;
  ui.dlg.classList.remove("no-gl", "loading");
  const c = three.renderer.domElement, carried = c.parentNode !== ui.dlg && c.classList.contains("on");
  c.tabIndex = 0;
  if (c.parentNode !== ui.dlg) {
    c.classList.add("instant"); c.classList.remove("on");
    ui.dlg.querySelector(".cl-bg").after(c);
    if (carried) ui.dlg.classList.add("live");
    requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove("instant")));
  }
  if (!open) ui.dlg.showModal();
  open = true;
  document.documentElement.classList.add("closer-open");
  measure();
  const { controls } = three;
  controls.enabled = false;
  const hero = HERO(portrait);
  if (reduce.matches || !rect) {
    poseCam(hero); applyMap(heroMap); controls.target.copy(hero.t);
    ui.dlg.classList.add("in", "ready", "live", "settled");
    controls.enabled = true; kick(); focusFirst(); return;
  }
  // start where the tour's photo is: front view, the carrier on the photo's rect
  const front = FRONT();
  poseCam(front);
  const startMap = mapFor(ndcRect(three.carrierBox), rect, W, H, "width");
  applyMap(startMap);
  three.renderer.toneMappingExposure = EXP_PHOTO;
  three.renderer.render(three.scene, three.camera);
  // 1. the live board crossfades over the photo where it stands (with a little blur to bridge the two)
  requestAnimationFrame(() => ui.dlg.classList.add("live"));
  if (HOLD_FRAME) { ui.dlg.classList.add("hold"); kick(); return; }
  // 2. the rest of the tour dissolves into the bench backdrop; 3. then the board rises and turns
  setTimeout(() => open && ui.dlg.classList.add("in"), (carried ? 60 : 260) * SLOW);
  flight = {
    t0: performance.now() + (carried ? 160 : 420) * SLOW, dur: 1300 * SLOW, ease: easeIO, from: front, to: hero, mapFrom: startMap, mapTo: heroMap, exp: [EXP_PHOTO, EXP_BENCH],
    onFrame: (k) => { if (k > 0.35 && !ui.dlg.classList.contains("ready")) ui.dlg.classList.add("ready"); },
    done: () => { controls.target.copy(hero.t); controls.enabled = true; ui.dlg.classList.add("settled"); },
  };
  kick();
  focusFirst();
}
// the dialog without a live board: the still, the parts list and how the load is going
async function loadBoard() {
  ui.dlg.classList.add("no-gl", "loading", "in", "ready");
  ui.retry.hidden = true;
  ui.status.textContent = "Loading the 3D board…";
  const progress = (k) => { if (!three) ui.status.textContent = `Loading the 3D board… ${Math.round(k * 100)}%`; };
  try { await preload(progress); }
  catch (e) {
    console.error(e);
    ui.dlg.classList.remove("loading");
    ui.status.textContent = "The 3D board didn't load. The parts list still works.";
    ui.retry.hidden = false;
  }
}
async function retry() {
  await loadBoard();
  if (!open || !three) return;
  ui.dlg.close(); open = false;
  openCloser({ trigger: returnFocus });
}
function focusFirst() { setTimeout(() => ui.parts.querySelector("button")?.focus({ preventScroll: true }), reduce.matches ? 0 : 420); }

export function closeCloser() {
  if (!open || ui.dlg.classList.contains("closing")) return;
  ui.dlg.classList.remove("settled");
  const done = () => {
    ui.dlg.classList.remove("in", "ready", "live", "closing", "settled", "no-gl", "loading");
    ui.dlg.close();
    open = false;
    document.documentElement.classList.remove("closer-open");
    setMode("lift", false, true); setMode("signal", false, true); setMode("xray", false, true);
    select(null, true);
    returnFocus?.focus?.({ preventScroll: true });
    if (framed && three) { const c = three.renderer.domElement; c.classList.add("instant", "on"); c.tabIndex = -1; ui.dlg.closest(".closer") && document.querySelector(".stage")?.append(c); renderOnFrame(); requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove("instant"))); }
    else if (three) three.renderer.toneMappingExposure = EXP_BENCH;
  };
  if (!three || reduce.matches || !fromRect || ui.dlg.classList.contains("no-gl")) { ui.dlg.classList.add("closing"); ui.dlg.classList.remove("ready", "in"); setTimeout(done, reduce.matches ? 200 : 260); return; }
  const { controls, camera } = three;
  controls.enabled = false; camSprings = null;
  for (const m of Object.values(three.modules)) { if (m.h) m.wave = { at: performance.now(), dur: 520 * SLOW, from: m.h, to: 0, up: false }; m.lift.v = 0; m.glow.v = 0; }
  // from wherever the visitor left it, back to the photo's spot
  const off = camera.position.clone().sub(controls.target);
  const sph = new THREE.Spherical().setFromVector3(off);
  const now = { t: controls.target.clone(), az: sph.theta, el: Math.PI / 2 - sph.phi, d: sph.radius, fov: camera.fov };
  const front = FRONT();
  poseCam(front);
  const endMap = mapFor(ndcRect(three.carrierBox), fromRect, W, H, "width");
  // unwrap the azimuth so it takes the short way round
  while (now.az - front.az > Math.PI) now.az -= 2 * Math.PI;
  while (now.az - front.az < -Math.PI) now.az += 2 * Math.PI;
  ui.dlg.classList.add("closing"); ui.dlg.classList.remove("ready");
  flight = {
    t0: performance.now(), dur: 1050 * SLOW, ease: easeIO, from: now, to: front, mapFrom: heroMap, mapTo: endMap, exp: [three.renderer.toneMappingExposure, EXP_PHOTO],
    // the backdrop clears as the board lands, then the live board crossfades back into the photo
    onFrame: (k) => { if (k > 0.7) ui.dlg.classList.remove("in"); },
    // back on the photo: stay live on the frame, or crossfade into the photo if the tour moved on
    done: () => { if (framed) { done(); return; } ui.dlg.classList.remove("live"); setTimeout(done, 400 * SLOW); },
  };
  kick();
}

// ---------- selection ----------
function select(id, silent) {
  if (selected === id && !silent) id = null;
  const prev = selected;
  selected = id;
  if (three) {
    for (const [mid, m] of Object.entries(three.modules)) {
      if (mid === "carrier") continue;
      m.lift.v = mid === id && !mode.lift ? 0.008 : 0;
      if (!mode.signal) { m.glowColor = ACCENT; m.glow.v = mid === id ? 0.6 : 0; }
    }
  }
  ui.parts.querySelectorAll("button[data-id]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.id === id)));
  if (id) showDetail(id); else hideDetail(prev);
  if (three && !silent) {
    if (id) flyTo(three.modules[id]);
    else flyHome();
  }
  kick();
}
function startSprings() {
  const { camera, controls } = three;
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const mk = (v, r = 0.6) => spring(v, r);
  camSprings = { tx: mk(controls.target.x), ty: mk(controls.target.y), tz: mk(controls.target.z), az: mk(sph.theta), el: mk(Math.PI / 2 - sph.phi), d: mk(sph.radius) };
  return camSprings;
}
function flyTo(m) {
  if (reduce.matches) { jumpTo(m); return; }
  const s = startSprings();
  const c = m.centre;
  s.tx.v = c.x; s.ty.v = c.y + (mode.lift ? LIFT[m.node.name.slice(2)] : 0.004); s.tz.v = c.z;
  s.el.v = Math.min(Math.max(s.el.x, 0.5), 0.95);
  const size = m.box.getSize(tmp).length();
  s.d.v = Math.max(0.16, size * (portrait ? 5 : 6) * heroMap.s);
  kick();
}
function jumpTo(m) {
  const { controls } = three;
  controls.target.copy(m.centre);
  const sph = new THREE.Spherical().setFromVector3(three.camera.position.clone().sub(controls.target));
  sph.radius = Math.max(0.16, m.box.getSize(tmp).length() * (portrait ? 5 : 6) * heroMap.s);
  three.camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
  kick();
}
function flyHome() {
  const h = HERO(portrait);
  if (reduce.matches) { three.controls.target.copy(h.t); poseCam(h); kick(); return; }
  const s = startSprings();
  s.tx.v = h.t.x; s.ty.v = h.t.y; s.tz.v = h.t.z; s.d.v = h.d; s.el.v = h.el;
  // keep the visitor's side of the board, just square up a little
  s.az.v = Math.abs(s.az.x) > 1.2 ? s.az.x : h.az;
  kick();
}

// ---------- modes ----------
function setMode(name, on, silent) {
  mode[name] = on;
  ui.bar.querySelector(`[data-mode="${name}"]`)?.setAttribute("aria-pressed", String(on));
  if (!three) return;
  if (name === "lift") {
    // one swell crossing the board from the front-left corner: each part's turn comes from where it sits,
    // it rides up over a small crest and leans with the slope; going down, the same wave glides it home
    const ids = Object.keys(LIFT), pos = (m) => m.centre.x - 0.35 * m.centre.z;
    const ps = ids.map((id) => pos(three.modules[id])), p0 = Math.min(...ps), p1 = Math.max(...ps);
    const t = performance.now();
    for (const id of ids) {
      const m = three.modules[id], to = on ? LIFT[id] : 0;
      m.lift.v = !on && id === selected ? 0.008 : 0;
      if (reduce.matches || silent) { m.wave = null; m.h = to; continue; }
      const k = (pos(m) - p0) / (p1 - p0);
      m.wave = { at: t + k * (on ? 700 : 560) * SLOW, dur: (on ? 1000 : 760) * SLOW, from: m.h, to, up: on };
    }
  }
  if (name === "xray") { xray(on); ui.dlg.classList.toggle("xray", on); }
  if (name === "signal") { if (on) startSignal(); else stopSignal(); }
  kick();
}

// castShadow stays on: switching it changes the light setup and recompiles every material (1.4 s freeze)
function xray(on) {
  for (const [id, m] of Object.entries(three.modules)) {
    for (const mat of m.mats) {
      const o = mat.userData.orig, n = mat.name || "";
      const copper = /copper/i.test(n), shell = /soldermask|daughterboard|SIM800L red|epoxy|polymer|Signal blue|PTFE|ceramic|sleeve|Sticker/i.test(n);
      if (on && shell) { mat.transparent = true; mat.opacity = /soldermask|epoxy|daughterboard|SIM800L red/i.test(n) ? 0.16 : 0.32; mat.depthWrite = false; }
      else { mat.transparent = o.transparent; mat.opacity = o.opacity; mat.depthWrite = o.depthWrite; }
      if (copper) { mat.emissive.set(on ? 0xd98b4a : o.emissive); mat.emissiveIntensity = on ? 1.8 : o.emissiveIntensity; }
      mat.needsUpdate = true;
    }
  }
  three.key.shadow.intensity = on ? 0 : 1;
}

// signal: arcs that draw themselves hop by hop, the part at each end lights up
function nodePos(n) {
  if (typeof n !== "string") return n.at.clone();
  const m = three.modules[n];
  return new THREE.Vector3(m.centre.x, m.box.max.y + 0.002, m.centre.z).add(new THREE.Vector3(0, (m.wave ? m.wave.to : m.h) + m.lift.v, 0));
}
function startSignal() {
  stopSignal(true);
  const group = new THREE.Group();
  const hops = [];
  for (const f of FLOWS) {
    const col = new THREE.Color(f.color);
    const pts = f.nodes;
    const fan = f.fan || 0;   // the first `fan` nodes all feed the next one (the five probes into the ESP32)
    const pairs = fan ? [...pts.slice(0, fan).map((n) => [n, pts[fan]]), ...pts.slice(fan).map((n, i, a) => i < a.length - 1 && [n, a[i + 1]]).filter(Boolean)]
      : pts.slice(0, -1).map((n, i) => [n, pts[i + 1]]);
    pairs.forEach(([a, b], i) => {
      const pa = nodePos(a), pb = nodePos(b);
      const mid = pa.clone().lerp(pb, 0.5); mid.y += 0.012 + pa.distanceTo(pb) * 0.35;
      const curve = new THREE.QuadraticBezierCurve3(pa, mid, pb);
      const geo = new THREE.TubeGeometry(curve, 48, 0.0007, 8, false);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: col }, uHead: { value: -1 }, uAll: { value: reduce.matches ? 1 : 0 } },
        vertexShader: "varying float vU; void main(){ vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
        fragmentShader: "uniform vec3 uColor; uniform float uHead; uniform float uAll; varying float vU;" +
          "void main(){ float drawn = step(vU, uHead) + uAll; float glow = smoothstep(uHead-0.35, uHead, vU) * step(vU, uHead);" +
          "float a = clamp(drawn,0.,1.) * (0.45 + 0.55*glow); gl_FragColor = vec4(uColor * (1.0 + 1.5*glow), a); }",
      });
      const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 5;
      group.add(mesh);
      hops.push({ flow: f, mat, a, b, fanIn: fan && i < fan });
    });
  }
  three.scene.add(group);
  three.signal = { group, hops, t0: performance.now() };
  ui.dlg.classList.add("signal");
  if (reduce.matches) { for (const h of hops) h.mat.uniforms.uHead.value = 1; ui.caption.textContent = FLOWS.map(capOf).join("  ·  "); }
}
const capOf = (f) => `${f.name}: ${f.cap}`;
function stopSignal(keep) {
  if (three.signal) { three.scene.remove(three.signal.group); three.signal.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); three.signal = null; }
  for (const [id, m] of Object.entries(three.modules)) if (id !== "carrier") { m.glowColor = ACCENT; m.glow.v = id === selected ? 0.5 : 0; }
  ui.caption.textContent = "";
  if (!keep) ui.dlg.classList.remove("signal");
  sigLabels.forEach((l) => l.remove()); sigLabels = [];
}
// timeline: each flow plays hop by hop (600 ms a hop, fan-in hops together), holds, then the next
const HOP = 600, HOLD = 1400;
let sigLabels = [];
function stepSignal(now) {
  const S = three.signal;
  if (reduce.matches) return false;
  // build the schedule once
  if (!S.plan) {
    let t = 0; S.plan = [];
    for (const f of FLOWS) {
      const hops = S.hops.filter((h) => h.flow === f);
      const start = t;
      let k = 0;
      for (const h of hops) { h.start = h.fanIn ? t : t + k * HOP; if (!h.fanIn) k++; }
      const fanLen = hops.some((h) => h.fanIn) ? 1 : 0;
      const len = (k + fanLen) * HOP;
      hops.filter((h) => !h.fanIn).forEach((h) => (h.start += fanLen * HOP));
      S.plan.push({ f, start, end: start + len + HOLD, hops });
      t += len + HOLD;
    }
    S.cycle = t;
  }
  const t = (now - S.t0) % S.cycle;
  for (const p of S.plan) {
    const on = t >= p.start && t < p.end;
    for (const h of p.hops) h.mat.uniforms.uHead.value = on ? Math.min(1.35, (t - h.start) / HOP) : -1;
    if (on && S.cur !== p) {
      S.cur = p; ui.caption.textContent = capOf(p.f);
      sigLabels.forEach((l) => l.remove());
      sigLabels = p.f.nodes.filter((n) => typeof n !== "string").map((n) => { const el = document.createElement("span"); el.className = "tag n cl-sig"; el.textContent = n.label; el._at = n.at; ui.tags.append(el); return el; });
    }
  }
  // the part at the end of each drawn hop lights up in the flow's colour
  const lit = {};
  for (const h of S.hops) {
    const v = h.mat.uniforms.uHead.value;
    if (v >= 0) { if (typeof h.a === "string") lit[h.a] = h.flow.color; }
    if (v >= 1 && typeof h.b === "string") lit[h.b] = h.flow.color;
  }
  for (const [id, m] of Object.entries(three.modules)) {
    if (id === "carrier") continue;
    if (lit[id]) { m.glowColor = new THREE.Color(lit[id]); m.glow.v = 0.55; } else m.glow.v = id === selected ? 0.5 : 0;
  }
  return true;
}

// ---------- labels (HTML, so they stay sharp and readable) ----------
function placeTags() {
  const { camera, modules } = three;
  const put = (el, v) => {
    tmp.copy(v).project(camera);
    el.style.transform = `translate(${((tmp.x + 1) / 2) * W}px, ${((1 - tmp.y) / 2) * H}px)`;
  };
  const showId = hovered && hovered !== selected ? hovered : null;
  ui.hoverTag.hidden = !showId;
  if (showId) {
    const m = modules[showId];
    ui.hoverTag.textContent = byId[showId].name;
    put(ui.hoverTag, new THREE.Vector3(m.centre.x, m.box.max.y + offset(m) + 0.004, m.centre.z));
  }
  for (const el of sigLabels) put(el, el._at);
}

// ---------- picking: module bounding boxes (cheap, and the modules are boxy) ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(ev) {
  const r = ui.canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, three.camera);
  let best = null, bd = Infinity;
  for (const [id, m] of Object.entries(three.modules)) {
    if (id === "carrier") continue;
    const b = m.box.clone(), o = offset(m); b.min.y += o; b.max.y += o;
    const hit = ray.ray.intersectBox(b, tmp);
    if (hit) { const d = hit.distanceTo(ray.ray.origin); if (d < bd) { bd = d; best = id; } }
  }
  return best;
}

export const partAt = (x, y) => (three && byId[pick({ clientX: x, clientY: y })]?.name) || null;   // for the edit button

// ---------- UI wiring ----------
function setupUI() {
  if (ui.dlg) return;
  ui.dlg = $("#closer"); ui.canvas = $("#clGl"); ui.stage = $("#clStage"); ui.parts = $("#clParts"); ui.detail = $("#clDetail");
  ui.bar = $("#clBar"); ui.caption = $("#clCaption"); ui.tags = $("#clTags"); ui.status = $("#clStatus"); ui.retry = $("#clRetry"); ui.side = $(".cl-side");
  if (!finePointer.matches) $(".cl-hint").textContent = "Drag to turn · tap a part";
  ui.hoverTag = Object.assign(document.createElement("span"), { className: "tag n cl-hover", hidden: true });
  ui.tags.append(ui.hoverTag);

  // the parts list, grouped
  const groups = [...new Set(PARTS.map((p) => p.group))];
  ui.parts.innerHTML = groups.map((g) => `<p class="cl-g">${g}</p><ul>${PARTS.filter((p) => p.group === g)
    .map((p) => `<li><button type="button" data-id="${p.id}" aria-current="false"><b>${p.name}</b><span>${p.role}</span></button></li>`).join("")}</ul>`).join("");
  ui.parts.addEventListener("click", (ev) => { const b = ev.target.closest("button[data-id]"); if (b) select(b.dataset.id); });
  ui.parts.addEventListener("keydown", (ev) => {
    const list = [...ui.parts.querySelectorAll("button[data-id]")], i = list.indexOf(document.activeElement);
    if (i < 0 || !["ArrowDown", "ArrowUp"].includes(ev.key)) return;
    ev.preventDefault(); list[(i + (ev.key === "ArrowDown" ? 1 : -1) + list.length) % list.length].focus();
  });
  ui.parts.addEventListener("pointerover", (ev) => { const b = ev.target.closest("button[data-id]"); setHover(b ? b.dataset.id : null); });
  ui.parts.addEventListener("pointerleave", () => setHover(null));

  ui.detail.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.act === "back") { const id = selected; select(null); ui.parts.querySelector(`[data-id="${id}"]`)?.focus(); }
    if (b.dataset.act === "prev" || b.dataset.act === "next") {
      const i = PARTS.findIndex((p) => p.id === selected), n = PARTS[(i + (b.dataset.act === "next" ? 1 : -1) + PARTS.length) % PARTS.length];
      select(n.id); ui.detail.querySelector(`[data-act="${b.dataset.act}"]`)?.focus();
    }
  });
  ui.bar.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b || !three) return;
    if (b.dataset.mode) setMode(b.dataset.mode, b.getAttribute("aria-pressed") !== "true");
    if (b.dataset.act === "reset") { select(null, true); flyHome(); }
  });
  $("#clClose").addEventListener("click", closeCloser);
  ui.retry.addEventListener("click", retry);
  ui.dlg.addEventListener("cancel", (ev) => { ev.preventDefault(); if (selected) { const id = selected; select(null); ui.parts.querySelector(`[data-id="${id}"]`)?.focus(); } else closeCloser(); });

  // canvas: hover, click to pick (not after a drag), keys turn the board
  let down = null;
  ui.canvas.addEventListener("pointerdown", (ev) => { down = [ev.clientX, ev.clientY]; camSprings = null; if (three) three.controls.enabled = !flight; });
  ui.canvas.addEventListener("pointermove", (ev) => { if (!three || flight || ev.buttons) return; if (finePointer.matches) setHover(pick(ev)); });
  ui.canvas.addEventListener("pointerleave", () => setHover(null));
  ui.canvas.addEventListener("pointerup", (ev) => {
    if (!three || !down || flight) return;
    const moved = Math.hypot(ev.clientX - down[0], ev.clientY - down[1]); down = null;
    if (moved < 6) { const id = pick(ev); if (id) select(id); else if (selected) select(null); }
  });
  ui.canvas.addEventListener("keydown", (ev) => {
    if (!three || flight) return;
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
    if (!k) return;
    ev.preventDefault();
    const s = startSprings();
    s.az.v = s.az.x + k[0] * 0.26; s.el.v = Math.min(1.45, Math.max(0.12, s.el.x + k[1] * 0.17));
    kick();
  });
  window.addEventListener("resize", () => { if (open && three && !ui.dlg.classList.contains("no-gl")) { measure(); kick(); } });
  ui.canvas.addEventListener("wheel", (ev) => ev.stopPropagation(), { passive: true });
}
function setHover(id) {
  if (hovered === id) return;
  hovered = id;
  ui.canvas.style.cursor = id ? "pointer" : "";
  if (three) for (const [mid, m] of Object.entries(three.modules)) {
    if (mid === "carrier" || mode.signal) continue;
    m.glow.v = mid === selected ? 0.5 : mid === id ? 0.22 : 0;
  }
  kick();
}

let listTop = 0;
function showDetail(id) {
  const p = byId[id], i = PARTS.indexOf(p);
  ui.detail.innerHTML = `
    <button type="button" class="cl-back" data-act="back"><i class="ph ph-arrow-left" aria-hidden="true"></i>All parts</button>
    <h3 class="cl-name">${p.name} <em>${p.role}</em></h3>
    <p class="cl-what">${p.what}</p>
    <dl class="cl-specs">${p.specs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <p class="cl-link"><span>Connects</span>${p.link}</p>
    <div class="cl-step"><button type="button" data-act="prev" aria-label="Previous part"><i class="ph ph-caret-left" aria-hidden="true"></i></button><button type="button" data-act="next" aria-label="Next part"><i class="ph ph-caret-right" aria-hidden="true"></i></button></div>`;
  if (!ui.dlg.classList.contains("has-detail")) listTop = ui.side.scrollTop;
  ui.dlg.classList.add("has-detail");
  ui.detail.hidden = false;
  ui.detail.classList.remove("swap"); void ui.detail.offsetWidth; ui.detail.classList.add("swap");
  ui.side.scrollTop = 0;
}
function hideDetail() {
  ui.dlg?.classList.remove("has-detail");
  if (ui.detail && !ui.detail.hidden) { ui.detail.hidden = true; ui.side.scrollTop = listTop; }
}

