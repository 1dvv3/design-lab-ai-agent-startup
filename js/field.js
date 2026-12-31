/* Settle — particle field engine.
 *
 * One THREE.Points, one custom ShaderMaterial, stateless vertex-shader
 * motion: every state is a pure function of per-particle rail parameters
 * (band, position along band, scatter, seed), so the same stars morph
 * between galaxy / gathering / holding / settled / scattered / counting /
 * bounded / join and are never recreated. The CPU only updates uniforms.
 *
 * Three.js delivery: pinned CDN build, dynamically imported after first
 * paint. Chosen over vendoring (~660 KB minified in-repo) because the
 * poster-first design makes CDN failure a non-event — the poster and the
 * full DOM page remain, and window.SettleField degrades to a no-op.
 * Contract: ~/workspace/design-lab/v4-plans/ai-field-contract.md
 */
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const STATES = ['galaxy', 'gathering', 'holding', 'settled', 'scattered', 'counting', 'bounded', 'join'];
/* Demo alias: 'asking' = gathering + holding overlay (clarifying question:
   plan formed, one accent held apart, field stills). Body mirrors 'asking'. */
const ALIASES = { asking: 'gathering' };
const STATE_ID = Object.fromEntries(STATES.map((s, i) => [s, i]));

/* Per-state uniform presets, lerped on the CPU during a morph.
   tilt: disc inclination (galaxy is the elliptical poster disc)
   flow: inward streaming amount   twinkle / pointer: amplitudes
   alpha/size: global multipliers  centerY: composition offset (world) */
const PRESETS = {
  galaxy:    { tilt: 1.06, flow: 1.0,  twinkle: 1.0,  pointer: 1.0,  alpha: 1.0,  size: 1.0,  centerY: 0.28 },
  gathering: { tilt: 0.38, flow: 0.55, twinkle: 0.7,  pointer: 0.9,  alpha: 0.95, size: 0.95, centerY: 0.10 },
  holding:   { tilt: 0.16, flow: 0.0,  twinkle: 0.10, pointer: 0.25, alpha: 0.92, size: 0.95, centerY: 0.05 },
  settled:   { tilt: 0.06, flow: 0.0,  twinkle: 0.35, pointer: 0.5,  alpha: 1.25, size: 0.95, centerY: 0.22 },
  scattered: { tilt: 0.0,  flow: 0.25, twinkle: 0.8,  pointer: 0.9,  alpha: 0.72, size: 0.9,  centerY: 0.0 },
  counting:  { tilt: 0.0,  flow: 0.0,  twinkle: 0.25, pointer: 0.55, alpha: 1.0,  size: 0.95, centerY: 0.0 },
  bounded:   { tilt: 0.12, flow: 0.3,  twinkle: 0.6,  pointer: 0.7,  alpha: 0.92, size: 0.95, centerY: 0.0 },
  join:      { tilt: 1.00, flow: 0.8,  twinkle: 0.9,  pointer: 1.0,  alpha: 0.97, size: 1.0,  centerY: 0.32 },
};

const params = new URLSearchParams(location.search);
const STILL = params.get('still') === '1';
const SEED = Number(params.get('seed')) || 20261231;

/* ------------------------------------------------------------------ API stub
   Defined synchronously so page/demo code can call it before Three.js
   arrives; calls queue and apply on ready. Always safe. */
const queue = [];
let impl = null;
let currentState = 'galaxy';
let holdingWanted = false;
let resolveReady;
const readyPromise = new Promise((r) => { resolveReady = r; });

function validState(name) {
  if (STATES.includes(name) || ALIASES[name]) return true;
  console.warn('[SettleField] unknown state:', name);
  return false;
}
window.SettleField = {
  setState(name, opts = {}) {
    if (!validState(name)) return;
    currentState = name;
    document.body.dataset.fieldState = name;
    if (impl) impl.setState(name, opts); else queue.push(['setState', name, opts]);
  },
  burst(opts = {}) {
    if (impl) impl.burst(opts); else queue.push(['burst', opts]);
  },
  setHolding(on) {
    holdingWanted = !!on;
    if (impl) impl.setHolding(!!on); else queue.push(['setHolding', !!on]);
  },
  getState() { return currentState; },
  ready: readyPromise,
  debug() { return impl ? impl.debug() : { live: false, state: currentState }; },
};

/* Scroll-driven states without page JS: [data-field-enter="gathering"] */
function watchEnterSections() {
  const els = document.querySelectorAll('[data-field-enter]');
  if (!els.length || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) window.SettleField.setState(e.target.dataset.fieldEnter);
    }
  }, { rootMargin: '-45% 0px -45% 0px' });
  els.forEach((el) => io.observe(el));
}

/* ------------------------------------------------------------------ DOM */
function ensureDom() {
  let canvas = document.getElementById('field');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'field';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
  }
  let poster = document.querySelector('.field-poster, #field-poster');
  if (!poster) {
    poster = document.createElement('img');
    poster.className = 'field-poster';
    poster.alt = '';
    poster.setAttribute('aria-hidden', 'true');
    poster.src = new URL('../assets/field-poster.webp', import.meta.url).href;
    canvas.before(poster);
  }
  /* Safety-net positioning if layout CSS hasn't landed; layout CSS wins
     by specificity/order when present. */
  if (!document.getElementById('field-engine-css')) {
    const st = document.createElement('style');
    st.id = 'field-engine-css';
    st.textContent =
      '#field,.field-poster{position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}' +
      '.field-poster{object-fit:cover}#field{opacity:0;transition:opacity .7s ease}' +
      'body.field-is-live #field{opacity:1}';
    document.head.appendChild(st);
  }
  return { canvas, poster };
}

function initialState() {
  const fromUrl = params.get('stage') || params.get('state');
  if (fromUrl && STATES.includes(fromUrl)) return fromUrl;
  const fromBody = document.body.dataset.fieldState;
  if (fromBody && STATES.includes(fromBody)) return fromBody;
  return 'galaxy';
}

/* ------------------------------------------------------------------ tiers */
function pickTier() {
  const q = params.get('quality');
  if (q === 'desktop') return { name: 'desktop', count: 40000, dprCap: 1.75 };
  if (q === 'phone') return { name: 'phone', count: 16000, dprCap: 1.5 };
  if (q === 'low') return { name: 'low', count: 9000, dprCap: 1.0 };
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(innerWidth, innerHeight) < 760 || (coarse && innerWidth < 1024);
  const weak = navigator.connection?.saveData ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 2);
  if (weak) return { name: 'low', count: 9000, dprCap: 1.0 };
  if (small) return { name: 'phone', count: 16000, dprCap: 1.5 };
  return { name: 'desktop', count: 40000, dprCap: 1.75 };
}

/* Seeded PRNG — identical field every load (deterministic screenshots). */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rng) => (rng() + rng() + rng() - 1.5) / 1.5; // ~[-1,1], centre-heavy

/* Particle generation. Roles: 0 rail dust, 1 core knot, 2 background sky,
   3 bright rail star, 4 the join dot (exactly one).
   Composition: ~14% background, ~1.6% core, bright stars rationed
   (~8.5% of strong bands, ~5.5% of the faint counter-band, ~0.4% hero
   flare stars), the rest dim dust. Rails are 3 workflow bands + 1 faint
   counter-band, density falling off toward the tips. */
function generate(count, seed) {
  const rng = mulberry32(seed);
  const position = new Float32Array(count * 3); // scattered-sky position
  const aSeed = new Float32Array(count * 4);
  const aRail = new Float32Array(count * 4);    // s, arm, scatterR, scatterZ
  const aMisc = new Float32Array(count * 4);    // baseSize, phase, role, alphaScale
  const aIndex = new Float32Array(count);       // rank among grid participants
  let rank = 0;
  const armWeights = [0.30, 0.27, 0.25, 0.18];
  const pickArm = () => {
    let r = rng();
    for (let i = 0; i < 4; i++) { if ((r -= armWeights[i]) <= 0) return i; }
    return 3;
  };
  for (let i = 0; i < count; i++) {
    const r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng();
    aSeed.set([r1, r2, r3, r4], i * 4);
    /* scattered position: wide sky, denser toward centre */
    const spread = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.72);
    position.set([
      spread(rng() * 2 - 1) * 6.2,
      spread(rng() * 2 - 1) * 3.8,
      -0.4 - rng() * 1.8,
    ], i * 3);
    const arm = pickArm();
    const s = Math.pow(rng(), 1.12); // density falloff: denser core, populated arms, thin tips
    aRail.set([s, arm, gauss(rng), gauss(rng)], i * 4);

    let role, size, alpha;
    const roll = rng();
    if (i === 0) { role = 4; size = 13; alpha = 1; }                    // join dot
    else if (roll < 0.14) { role = 2; size = 0.9 + Math.pow(rng(), 2) * 1.3; alpha = 0.34; }
    else if (roll < 0.156) { role = 1; size = 1.4 + Math.pow(rng(), 2.2) * 2.2; alpha = 0.55; }
    else {
      const brightP = arm === 3 ? 0.014 : 0.022; // rationed by count at 40k scale
      const tipCut = s > 0.85 ? 0.2 : 1; // bright stars rationed near tips
      if (rng() < brightP * tipCut) {
        role = 3;
        if (rng() < 0.06) { size = 6.5 + rng() * 4; alpha = 0.82; }     // hero flare
        else { size = 2.8 + rng() * 2.8; alpha = 0.70; }
      } else if (rng() < 0.018) { role = 0; size = 6 + rng() * 5; alpha = 0.055; } // bokeh dust
      else { role = 0; size = 1.0 + Math.pow(rng(), 2.2) * 1.7; alpha = 0.26; }
      if (arm === 3) alpha *= 0.5; // counter-band stays faint
    }
    aMisc.set([size, rng() * Math.PI * 2, role, alpha], i * 4);
    aIndex[i] = role === 2 ? -1 : rank++;
  }
  /* Shuffle build order so adaptive draw-range thinning is uniform
     (ranks travel with their particles; grid holes only under degradation). */
  const order = [...Array(count).keys()];
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const shuffle = (arr, stride) => {
    const out = new Float32Array(arr.length);
    order.forEach((src, dst) => out.set(arr.subarray(src * stride, src * stride + stride), dst * stride));
    return out;
  };
  return {
    position: shuffle(position, 3), aSeed: shuffle(aSeed, 4),
    aRail: shuffle(aRail, 4), aMisc: shuffle(aMisc, 4),
    aIndex: shuffle(aIndex, 1), participants: rank,
  };
}

/* ------------------------------------------------------------------ shaders
   Palette (authored sRGB, output direct — no tonemapping):
   ink #0B0A08 ground (clear colour), bone #F2EDE3, periwinkle #A9B6FF,
   deep star blue #4A5FC1, amber #FFB020 (holding only). */
const VERT = /* glsl */`
uniform float uTime, uMix, uFlowPhase, uCoreAngle, uTilt, uYaw, uPitch;
uniform float uFit, uSizeMul, uAlphaMul, uTwinkleAmp, uPointerAmp, uDim;
uniform float uHolding, uCountFrac, uJoin, uDpr, uMaxPointPx, uSizeBoost;
uniform int uFrom, uTo;
uniform vec2 uCenter, uGrid, uGridWorld, uBox, uWind;
uniform vec3 uPointer;        // xy world, z strength
uniform vec3 uGhost1, uGhost2; // wake: xy world, z strength
uniform vec4 uBurst;          // xy world, z start time, w strength
uniform float uPress, uParticipants;

attribute vec4 aSeed;
attribute vec4 aRail;   // s (0 core..1 tip), arm, scatterR, scatterZ
attribute vec4 aMisc;   // baseSize, phase, role, alphaScale
attribute float aIndex; // grid rank, -1 = background

varying vec3 vColor;
varying float vAlpha, vBlur, vHero, vHeat;

float gFade, gAmber, gSizeP, gAlphaP, gNoRot;
const float TAU = 6.2831853;

float hash1(float n) { return fract(sin(n) * 43758.5453); }
float role() { return aMisc.z; }

vec3 bgPos() {
  gNoRot = 1.0; gAlphaP = 0.8; gSizeP = 0.9;
  return vec3(position.x * 1.06, position.y, -1.7 - aSeed.z * 1.7);
}
vec3 corePos(float scale, vec2 offset) {
  float r = pow(aSeed.x, 1.3) * 0.72 * scale;
  float a = aSeed.y * TAU + uCoreAngle;
  gAlphaP = 1.5; gSizeP = 1.0;
  return vec3(cos(a) * r + offset.x, sin(a) * r * 0.62 + offset.y, (aSeed.z - 0.5) * 0.3);
}

/* Galaxy: workflow bands (rails) with density falloff, inward streaming.
   s streams toward the core and wraps at the tip; both ends fade. */
vec3 galaxyPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  if (role() > 0.5 && role() < 1.5) return corePos(1.0, vec2(0.0));
  if (role() > 3.5) { gSizeP = 0.55; gAlphaP = 0.9; return corePos(2.1, vec2(0.0)); }
  float s = fract(aRail.x - uFlowPhase * (0.55 + 0.7 * aSeed.z));
  float arm = aRail.y;
  float band = 0.35 + 0.65 * sin(3.14159 * clamp(s * 1.04, 0.0, 1.0));
  /* Density-wave lanes: a full disc whose spiral crests are the workflow
     rails, dark lanes between them. Streaming (s decreasing) spirals each
     dot inward along its lane toward the core. */
  float theta = aSeed.x * TAU + s * 1.15 + aRail.z * 0.16 * band;
  float r = 0.25 + pow(s, 0.9) * 3.1 + aRail.z * 0.34 * band;
  float wave = 0.5 + 0.5 * cos(3.0 * theta - s * 7.5 + (arm > 2.5 ? 2.1 : 0.0));
  gAlphaP = (0.18 + 1.30 * pow(wave, 2.2)) * (arm > 2.5 ? 0.55 : 1.0);
  float z = aRail.w * 0.5 * band * (0.35 + s);
  gFade = smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.92, 1.0, s));
  gFade *= 0.45 + 0.55 * smoothstep(0.0, 0.3, s);     // core density control
  gSizeP = mix(1.0, 0.4, smoothstep(0.75, 1.0, s)) * mix(0.7, 1.0, smoothstep(0.0, 0.2, s));
  return vec3(cos(theta) * r, sin(theta) * r, z);
}

/* Gathering: bands compress into plan lines, still streaming along them. */
vec3 gatheringPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  if (role() > 0.5 && role() < 1.5) return corePos(0.55, vec2(0.0));
  if (role() > 3.5) { gSizeP = 0.55; return corePos(1.7, vec2(0.0)); }
  float line = floor(hash1(aSeed.y * 91.7 + aRail.y * 13.1) * 9.0);
  float len = 2.7 + hash1(line * 1.37 + 4.0) * 2.3;
  float s = fract(aRail.x - uFlowPhase * 0.45);
  float x = (s - 0.5) * len + aRail.z * 0.05;
  float y = (line - 4.0) * 0.36 + aRail.z * 0.05;
  gFade = smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.94, 1.0, s));
  gSizeP = 0.9;
  return vec3(x, y, aRail.w * 0.14);
}

/* Holding: the gate. A shallow arc line, amber core above it, stillness. */
vec3 holdingPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  if (role() > 0.5 && role() < 1.5) { gAmber = 1.0; return corePos(0.95, vec2(0.0, 0.30)); }
  if (role() > 3.5) { gSizeP = 0.6; gAmber = 0.85; return corePos(1.8, vec2(0.0, 0.30)); }
  float u = aSeed.x * 2.0 - 1.0;
  float x = sign(u) * pow(abs(u), 1.35) * 3.5;
  float y = -0.48 + 0.20 * (1.0 - pow(x / 3.5, 2.0)) + aRail.z * 0.055;
  gAlphaP = 0.55 + 0.45 * (1.0 - abs(x) / 3.5);
  gSizeP = 0.85;
  return vec3(x, y, aRail.w * 0.1);
}

/* Settled: layered strata at the base, top layer brightest. */
vec3 settledPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  if (role() > 0.5 && role() < 1.5) return corePos(1.0, vec2(0.0, -0.28));
  if (role() > 3.5) { gSizeP = 0.6; return corePos(2.0, vec2(0.0, -0.55)); }
  float row = floor(pow(aSeed.y, 1.25) * 14.0);
  float x = (fract(aSeed.x * 13.73 + aIndex * 0.00137) * 2.0 - 1.0) * 3.25;
  float y = -2.05 + row * 0.16 + aRail.z * 0.03;
  gAlphaP = 0.55 + 0.85 * (row / 13.0);
  gSizeP = 0.8;
  return vec3(x, y, aRail.w * 0.12);
}

vec3 scatteredPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  float drift = uTwinkleAmp; // stillness damps drift too
  vec3 p = position;
  p.x += sin(uTime * 0.05 + aMisc.y) * 0.09 * drift;
  p.y += cos(uTime * 0.04 + aMisc.y * 1.7) * 0.07 * drift;
  gSizeP = 0.95;
  return p;
}

/* Counting: ordered lattice; lit fraction = jobs settled. The counting
   edge (newest row) burns bone-bright. No amber — that is holding only. */
vec3 countingPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  float rank = max(aIndex, 0.0);
  float col = mod(rank, uGrid.x);
  float row = floor(rank / uGrid.x);
  float x = (col / max(uGrid.x - 1.0, 1.0) - 0.5) * uGridWorld.x;
  float y = (0.5 - row / max(uGrid.y - 1.0, 1.0)) * uGridWorld.y;
  float frac = rank / max(uParticipants, 1.0);
  float lit = step(frac, uCountFrac);
  float edge = exp(-abs(frac - uCountFrac) * 90.0);
  gAlphaP = mix(0.16, 2.3, lit) + edge * 1.6;
  gSizeP = mix(0.65, 1.15, lit) + edge * 0.8;
  if (role() > 2.5 && role() < 3.5) { gAlphaP *= 0.4; gSizeP *= 0.45; }
  if (role() > 3.5) { gAlphaP *= 0.8; gSizeP *= 0.16; }
  return vec3(x, y, aRail.w * 0.05);
}

/* Bounded: free drift inside a visible frame; a few approach the edge
   and stop short of it. The boundary itself is drawn by its own dots. */
vec3 boundedPos() {
  if (role() > 1.5 && role() < 2.5) return bgPos();
  if (role() > 0.5 && role() < 1.5) return corePos(0.9, vec2(0.0));
  if (role() > 3.5) { gSizeP = 0.6; return corePos(1.9, vec2(0.0)); }
  if (aSeed.w < 0.16) { // perimeter
    float p = fract(aSeed.y * 7.31) * 4.0;
    float side = floor(p); float f = fract(p) * 2.0 - 1.0;
    vec2 q = side < 0.5 ? vec2(f * uBox.x, uBox.y)
           : side < 1.5 ? vec2(uBox.x, -f * uBox.y)
           : side < 2.5 ? vec2(-f * uBox.x, -uBox.y)
           : vec2(-uBox.x, f * uBox.y);
    gAlphaP = 1.15; gSizeP = 0.8;
    return vec3(q + vec2(aRail.z, aRail.w) * 0.02, 0.0);
  }
  vec2 home = vec2(aSeed.x * 2.0 - 1.0, aSeed.y * 2.0 - 1.0) * uBox * 0.88;
  home += vec2(sin(uTime * 0.07 + aMisc.y), cos(uTime * 0.06 + aMisc.y * 1.3)) * 0.07 * uTwinkleAmp;
  if (aSeed.w < 0.205) { // approachers: press toward the wall, stop short
    vec2 dir = normalize(home + vec2(0.001));
    float pulse = 0.5 + 0.5 * sin(uTime * 0.35 + aMisc.y * 3.0);
    vec2 wall = clamp(home * 1.6, -uBox * 0.94, uBox * 0.94);
    home = mix(home, wall, pulse * 0.75);
    gAlphaP = 0.9 + pulse * 0.5;
  }
  home = clamp(home, -uBox * 0.965, uBox * 0.965); // cannot cross
  return vec3(home, aRail.w * 0.22);
}

/* Join: the galaxy, and your one bone-bright dot travelling in. */
vec3 joinPos() {
  if (role() > 3.5) {
    float t = smoothstep(0.0, 1.0, uJoin);
    vec2 a = vec2(4.3, -2.5), b = vec2(2.1, -0.2), c = vec2(0.0, 0.1);
    vec2 p = mix(mix(a, b, t), mix(b, c, t), t);
    gSizeP = mix(1.15, 0.6, t); gAlphaP = 1.25;
    return vec3(p, 0.55 * (1.0 - t));
  }
  return galaxyPos();
}

vec3 posFor(int id) {
  gFade = 1.0; gAmber = 0.0; gSizeP = 1.0; gAlphaP = 1.0; gNoRot = 0.0;
  if (id == 0) return galaxyPos();
  if (id == 1) return gatheringPos();
  if (id == 2) return holdingPos();
  if (id == 3) return settledPos();
  if (id == 4) return scatteredPos();
  if (id == 5) return countingPos();
  if (id == 6) return boundedPos();
  return joinPos();
}

vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }

/* Pointer field, applied in screen-aligned space so repulsion always
   tracks the cursor exactly, whatever the disc tilt. */
vec2 pointerForce(vec2 p, vec3 ptr, float repelAmt) {
  vec2 d = p - ptr.xy;
  float dist = length(d);
  float fall = exp(-(dist * dist) / (2.0 * 1.05 * 1.05));
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  vec2 tangent = vec2(-dir.y, dir.x);
  return (dir * 0.82 + tangent * 0.46) * fall * ptr.z * repelAmt;
}

void main() {
  vec3 pA = posFor(uFrom);
  float fadeA = gFade, amberA = gAmber, sizeA = gSizeP, alphaA = gAlphaP, noRotA = gNoRot;
  vec3 pB = posFor(uTo);
  /* per-particle stagger + smootherstep; swirl bend peaks mid-flight */
  float lt = clamp((uMix - aSeed.z * 0.22) / 0.78, 0.0, 1.0);
  float e = lt * lt * lt * (lt * (lt * 6.0 - 15.0) + 10.0);
  vec3 pos = mix(pA, pB, e);
  float bend = sin(e * 3.14159) * step(0.001, uMix) * step(uMix, 0.999);
  float ba = bend * (0.35 + aSeed.x * 0.4);
  pos.xy = mat2(cos(ba), -sin(ba), sin(ba), cos(ba)) * pos.xy;
  pos.z += bend * (aSeed.y - 0.5) * 0.9;

  float fade = mix(fadeA, gFade, e);
  float amber = mix(amberA, gAmber, e);
  float sizeP = mix(sizeA, gSizeP, e);
  float alphaP = mix(alphaA, gAlphaP, e);
  float noRot = mix(noRotA, gNoRot, e);

  /* warm core under setHolding, any state — amber rationed to the core */
  float coreDist = length(pos.xy);
  amber = max(amber, uHolding * (role() > 0.5 && role() < 1.5 ? 1.0
                                 : exp(-coreDist * coreDist * 3.5) * 0.65));

  pos *= vec3(uFit, uFit, uFit * 0.75);
  vec3 rotated = rotX(rotY(pos, uYaw), uTilt + uPitch);
  pos = mix(rotated, pos, noRot);
  pos.xy += uCenter * (1.0 - noRot * 0.85);

  /* interaction */
  float pFactor = role() > 1.5 && role() < 2.5 ? 0.12
                : (role() > 0.5 && role() < 1.5 ? 0.35 : 1.0);
  float amp = uPointerAmp * pFactor;
  vec2 disp = pointerForce(pos.xy, uPointer, 0.62 * amp);
  disp += pointerForce(pos.xy, uGhost1, 0.30 * amp);
  disp += pointerForce(pos.xy, uGhost2, 0.16 * amp);
  /* press-hold gravity well: attract + orbit, never collapse to a point */
  {
    vec2 d = uPointer.xy - pos.xy;
    float dist = length(d);
    float fall = exp(-(dist * dist) / (2.0 * 1.5 * 1.5));
    vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
    vec2 tangent = vec2(-dir.y, dir.x);
    disp += (dir * min(dist, 1.7) * 0.42 + tangent * 0.34) * fall * uPress * amp;
  }
  /* touch wind */
  {
    vec2 d = pos.xy - uPointer.xy;
    float fall = exp(-dot(d, d) / (2.0 * 1.3 * 1.3));
    disp += uWind * fall * pFactor;
  }
  float heat = clamp(length(disp) * 1.1, 0.0, 1.0);
  /* burst pulse */
  float burstAge = uTime - uBurst.z;
  if (uBurst.w > 0.001 && burstAge > 0.0 && burstAge < 2.5) {
    vec2 d = pos.xy - uBurst.xy;
    float dist = length(d);
    float ring = burstAge * 3.4;
    float wave = exp(-pow(dist - ring, 2.0) / 0.16) * exp(-burstAge * 2.1) * uBurst.w;
    disp += (dist > 0.001 ? d / dist : vec2(0.0)) * wave * 0.45 * pFactor;
    heat = clamp(heat + wave * 0.7, 0.0, 1.0);
  }
  if (length(disp) > 0.95) disp *= 0.95 / length(disp);
  pos.xy += disp;
  pos.z += heat * 0.35;

  /* fake depth of field from post-tilt depth */
  float blur = clamp(abs(pos.z) * 0.42, 0.0, 1.0) * (1.0 - noRot * 0.6);
  float twinkle = 1.0 - uTwinkleAmp * 0.30 * (0.5 + 0.5 * sin(uTime * (1.1 + aSeed.y * 1.9) + aMisc.y));

  vec3 deep = vec3(0.290, 0.373, 0.757);   // #4A5FC1
  vec3 peri = vec3(0.663, 0.714, 1.000);   // #A9B6FF
  vec3 bone = vec3(0.949, 0.929, 0.890);   // #F2EDE3
  vec3 amberCol = vec3(1.000, 0.690, 0.125); // #FFB020
  float colorMix = hash1(aSeed.x * 57.3 + aSeed.w * 19.1);
  vec3 col = mix(deep, peri, 0.15 + colorMix * 0.7);
  if (role() > 2.5 && role() < 3.5) col = mix(peri, bone, 0.45);
  if (role() > 0.5 && role() < 1.5) col = mix(peri, bone, 0.45);
  if (role() > 3.5) col = bone;
  col = mix(col, bone, heat * 0.45);
  col = mix(col, amberCol, clamp(amber, 0.0, 1.0));

  float alpha = aMisc.w * alphaP * fade * twinkle * uAlphaMul * (1.0 - uDim * 0.78);
  alpha /= 1.0 + blur * blur * 1.9;                    // energy compensation
  float sizePx = aMisc.x * sizeP * uSizeMul * uSizeBoost * (1.0 + blur * 1.55);
  alpha *= smoothstep(0.55, 1.7, sizePx) * 0.75 + 0.25; // sub-pixel coverage
  vColor = col;
  vAlpha = alpha;
  vBlur = blur;
  vHero = (role() > 2.5 && role() < 3.5 && aMisc.x > 8.5) || role() > 3.5 ? 1.0 : 0.0;
  vHeat = heat;

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(sizePx * uDpr * (8.2 / max(-mv.z, 1.0)), 1.0, uMaxPointPx);
}
`;

const FRAG = /* glsl */`
precision mediump float;
varying vec3 vColor;
varying float vAlpha, vBlur, vHero, vHeat;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  float core = pow(smoothstep(1.0, 0.0, r), 2.6);
  float halo = pow(smoothstep(1.0, 0.0, r), 1.15) * (0.30 + vBlur * 0.22);
  float ring = smoothstep(0.55, 0.85, r) * smoothstep(1.0, 0.92, r) * vBlur * 0.16;
  /* diffraction cross, hero stars only — rationed sparkle */
  float rays = (pow(max(0.0, 1.0 - abs(c.x) * 15.0), 2.0)
              + pow(max(0.0, 1.0 - abs(c.y) * 15.0), 2.0))
              * smoothstep(1.0, 0.12, r) * vHero * 0.42;
  float a = (core + halo + ring + rays) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * (0.9 + vHeat * 0.5), a);
}
`;

/* ------------------------------------------------------------------ engine */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

let readyFired = false;
function fireReady(live) {
  if (readyFired) return;
  readyFired = true;
  document.body.dataset.fieldReady = String(live);
  window.dispatchEvent(new CustomEvent('settlefield:ready', { detail: { live } }));
  resolveReady(live);
}

function posterMode(reason) {
  document.body.classList.add('field-is-poster');
  document.body.classList.remove('field-is-live');
  impl = {
    setState() {}, burst() {}, setHolding() {},
    debug: () => ({ live: false, state: currentState, reason }),
  };
  queue.length = 0;
  fireReady(false);
}

async function boot() {
  const { canvas } = ensureDom();
  currentState = initialState();
  document.body.dataset.fieldState = currentState;
  watchEnterSections();

  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMQ.matches && !STILL;

  /* WebGL2 probe on a throwaway canvas so #field stays clean for Three. */
  try {
    const probe = document.createElement('canvas');
    if (!probe.getContext('webgl2')) return posterMode('no-webgl2');
  } catch { return posterMode('no-webgl2'); }

  let THREE;
  try {
    /* No hard timeout: the poster is already on screen, so a slow CDN
       just means a later fade-in, never a broken page. */
    THREE = await import(THREE_URL);
  } catch { return posterMode('three-load-failed'); }

  const tier = pickTier();
  const data = generate(tier.count, SEED);

  /* ---- mutable engine state ---- */
  const S = {
    stateTo: currentState, stateFrom: currentState,
    morphT: 1, morphDur: 1.6, morphing: false,
    cur: { ...PRESETS[currentState] }, presetFrom: { ...PRESETS[currentState] },
    dim: 0, dimTarget: 0,
    holding: params.get('holding') === '1' ? 1 : 0,
    countFrac: clamp(Number(params.get('count')) || 0.35, 0, 1),
    countTarget: clamp(Number(params.get('count')) || 0.35, 0, 1),
    join: currentState === 'join' ? 1 : 0, joinTarget: currentState === 'join' ? 1 : 0,
    time: STILL ? 12.0 : 0, flowPhase: STILL ? 0.37 : 0.12, coreAngle: 0.6,
    yaw: 0, yawTarget: 0, pitch: 0, pitchTarget: 0,
    press: 0, pressTarget: 0,
    pointer: { x: 0, y: 9, vx: 0, vy: 0, tx: 0, ty: 9, strength: 0, lastMove: -1e9, present: false },
    ghosts: [{ x: 0, y: 9, s: 0 }, { x: 0, y: 9, s: 0 }], ghostTimer: 0,
    wind: { x: 0, y: 0 },
    halfW: 5, halfH: 3.15, fit: 1, centerYOffset: 0, sizeBoost: 1,
    ladder: 0, drawFrac: 1, dprCap: tier.dprCap, sizeFactor: 1, fpsCap30: false,
    drawCap: tier.count, software: false, emaMs: 16, bootAt: performance.now(),
    lastLadderCheck: performance.now(), running: false, raf: 0, lastFrame: 0,
    intro: false, aliasHolding: false,
  };
  if (S.holding) holdingWanted = true;

  let renderer, scene, camera, material, geometry, uniforms;

  function buildScene() {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false,
    });
    renderer.setClearColor(0x0b0a08, 1);
    renderer.toneMapping = THREE.NoToneMapping;
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    S.software = /swiftshader|software|llvmpipe/i.test(rendererName);
    if (S.software && !params.get('quality')) {
      /* Software rendering (headless CI): cap work, adaptive ladder does
         the rest. ?quality=desktop overrides for screenshot passes. */
      S.drawCap = Math.min(S.drawCap, 16000);
      S.dprCap = Math.min(S.dprCap, 1.25);
    }
    const maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];

    camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 60);
    camera.position.z = 8.2;
    scene = new THREE.Scene();

    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(data.aSeed, 4));
    geometry.setAttribute('aRail', new THREE.BufferAttribute(data.aRail, 4));
    geometry.setAttribute('aMisc', new THREE.BufferAttribute(data.aMisc, 4));
    geometry.setAttribute('aIndex', new THREE.BufferAttribute(data.aIndex, 1));

    uniforms = {
      uTime: { value: S.time }, uMix: { value: 1 },
      uFrom: { value: STATE_ID[S.stateFrom] }, uTo: { value: STATE_ID[S.stateTo] },
      uFlowPhase: { value: S.flowPhase }, uCoreAngle: { value: S.coreAngle },
      uTilt: { value: S.cur.tilt }, uYaw: { value: 0 }, uPitch: { value: 0 },
      uFit: { value: 1 }, uSizeMul: { value: 1 }, uAlphaMul: { value: 1 },
      uTwinkleAmp: { value: 1 }, uPointerAmp: { value: 1 }, uDim: { value: 0 },
      uHolding: { value: S.holding }, uCountFrac: { value: S.countFrac },
      uJoin: { value: S.join }, uDpr: { value: 1 }, uMaxPointPx: { value: Math.min(72, maxPoint) },
      uSizeBoost: { value: 1 }, uCenter: { value: new THREE.Vector2(0, S.cur.centerY) },
      uGrid: { value: new THREE.Vector2(200, 160) },
      uGridWorld: { value: new THREE.Vector2(6.4, 4.4) },
      uBox: { value: new THREE.Vector2(3.0, 1.8) },
      uWind: { value: new THREE.Vector2(0, 0) },
      uPointer: { value: new THREE.Vector3(0, 9, 0) },
      uGhost1: { value: new THREE.Vector3(0, 9, 0) },
      uGhost2: { value: new THREE.Vector3(0, 9, 0) },
      uBurst: { value: new THREE.Vector4(0, 0, -10, 0) },
      uPress: { value: 0 }, uParticipants: { value: data.participants },
    };
    material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    scene.add(points);
    resize();
  }

  function drawCount() { return Math.floor(Math.min(tier.count, S.drawCap) * S.drawFrac); }

  function resize() {
    if (!renderer) return;
    const w = innerWidth, h = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, S.dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    S.halfH = Math.tan((42 / 2) * Math.PI / 180) * 8.2;
    S.halfW = S.halfH * camera.aspect;
    S.fit = clamp(Math.min(S.halfW / 3.7, S.halfH / 2.95), 0.38, 1.0);
    S.centerYOffset = camera.aspect < 0.8 ? 0.35 : camera.aspect < 1.2 ? 0.18 : 0;
    S.sizeBoost = camera.aspect < 0.8 ? 1.3 : 1.0;
    /* grid/box are sized post-fit, so divide the fit back out here */
    const gw = Math.min(6.6, S.halfW * 1.78 / S.fit), gh = Math.min(9, S.halfH * 1.55 / S.fit);
    const cols = Math.ceil(Math.sqrt(data.participants * gw / gh));
    uniforms.uGrid.value.set(cols, Math.ceil(data.participants / cols));
    uniforms.uGridWorld.value.set(gw, gh);
    uniforms.uBox.value.set(Math.min(3.0, S.halfW * 0.86 / S.fit), Math.min(4.2, S.halfH * 0.62 / S.fit));
    uniforms.uDpr.value = dpr;
    geometry.setDrawRange(0, drawCount());
    if (reduced || STILL) renderFrame(0);
  }

  function syncUniforms() {
    const u = uniforms;
    u.uTime.value = S.time % 3600;
    u.uMix.value = S.morphing ? S.morphT : 1;
    u.uFrom.value = STATE_ID[S.stateFrom];
    u.uTo.value = STATE_ID[S.stateTo];
    u.uFlowPhase.value = S.flowPhase;
    u.uCoreAngle.value = S.coreAngle;
    u.uTilt.value = S.cur.tilt;
    u.uYaw.value = S.yaw;
    u.uPitch.value = S.pitch;
    u.uFit.value = S.fit;
    u.uSizeMul.value = S.cur.size * S.sizeFactor;
    u.uAlphaMul.value = S.cur.alpha;
    u.uTwinkleAmp.value = S.cur.twinkle * (1 - S.holding * 0.85);
    u.uPointerAmp.value = S.cur.pointer;
    u.uDim.value = S.dim;
    u.uHolding.value = S.holding;
    u.uCountFrac.value = S.countFrac;
    u.uJoin.value = S.join;
    u.uSizeBoost.value = S.sizeBoost;
    u.uCenter.value.set(0, S.cur.centerY + S.centerYOffset);
    u.uPointer.value.set(S.pointer.x, S.pointer.y, S.pointer.strength);
    u.uGhost1.value.set(S.ghosts[0].x, S.ghosts[0].y, S.ghosts[0].s);
    u.uGhost2.value.set(S.ghosts[1].x, S.ghosts[1].y, S.ghosts[1].s);
    u.uWind.value.set(S.wind.x, S.wind.y);
    u.uPress.value = S.press;
  }

  function renderFrame() {
    syncUniforms();
    renderer.render(scene, camera);
  }

  /* ---- adaptive quality ladder: DPR -> draw range -> size -> 30fps.
         Measured frame time, hysteresis, only ever steps down. ---- */
  function applyLadder() {
    const base = tier.dprCap;
    const steps = [
      { dpr: base, frac: 1, size: 1, cap30: false },
      { dpr: Math.max(1, base * 0.85), frac: 1, size: 1, cap30: false },
      { dpr: Math.max(1, base * 0.85), frac: 0.72, size: 1, cap30: false },
      { dpr: 1, frac: 0.72, size: 0.92, cap30: false },
      { dpr: 1, frac: 0.5, size: 0.92, cap30: false },
      { dpr: 1, frac: 0.35, size: 0.85, cap30: true },
    ];
    const st = steps[S.ladder];
    S.dprCap = S.software && !params.get('quality') ? Math.min(st.dpr, 1.25) : st.dpr;
    S.drawFrac = st.frac; S.sizeFactor = st.size; S.fpsCap30 = st.cap30;
    resize();
  }

  function tick(now) {
    if (!S.running) return;
    S.raf = requestAnimationFrame(tick);
    if (document.hidden) { S.lastFrame = now; return; }
    const dtMs = S.lastFrame ? now - S.lastFrame : 16.7;
    if (S.fpsCap30 && dtMs < 30) return;
    S.lastFrame = now;
    const dt = clamp(dtMs / 1000, 0.001, 0.08);

    /* adaptive ladder */
    S.emaMs = S.emaMs * 0.95 + Math.min(dtMs, 100) * 0.05;
    if (now - S.bootAt > 4000 && now - S.lastLadderCheck > 2000 && S.ladder < 5) {
      S.lastLadderCheck = now;
      if (S.emaMs > 34) { S.ladder = Math.min(5, S.ladder + 2); applyLadder(); }
      else if (S.emaMs > 21) { S.ladder += 1; applyLadder(); }
    }

    S.time += dt;
    /* morph + preset lerp */
    if (S.morphing) {
      S.morphT += dt / S.morphDur;
      if (S.morphT >= 1) { S.morphT = 1; S.morphing = false; S.stateFrom = S.stateTo; S.intro = false; }
      const e = smoother(S.morphT);
      const to = PRESETS[S.stateTo];
      for (const k of Object.keys(to)) S.cur[k] = S.presetFrom[k] + (to[k] - S.presetFrom[k]) * e;
    }
    S.dim = damp(S.dim, S.dimTarget, 3, dt);
    const holdingTarget = (S.stateTo === 'holding' || holdingWanted || S.aliasHolding) ? 1 : 0;
    S.holding = damp(S.holding, holdingTarget, 2.4, dt);
    S.countFrac = damp(S.countFrac, S.countTarget, 5, dt);
    S.join = damp(S.join, S.joinTarget, 1.7, dt);

    const flowAmt = S.cur.flow * (1 - S.holding * 0.94);
    S.flowPhase = (S.flowPhase + dt * 0.030 * flowAmt) % 1;
    S.coreAngle += dt * 0.055 * Math.max(flowAmt, S.cur.flow * 0.15);

    /* pointer spring — underdamped, so stars coast back after a sweep */
    const p = S.pointer;
    const idleFor = now - p.lastMove;
    if (idleFor > 4000 && !S.pressTarget) {
      /* autonomous drift: field breathes when nobody is touching it */
      p.tx = Math.sin(S.time * 0.11) * S.halfW * 0.38;
      p.ty = Math.cos(S.time * 0.083) * S.halfH * 0.34 + S.cur.centerY;
      p.strength = damp(p.strength, 0.20, 1.2, dt);
    } else if (!p.present) {
      p.strength = damp(p.strength, 0, 2.5, dt);
    } else {
      const speed = Math.hypot(p.vx, p.vy);
      const target = idleFor > 1400 ? 0.16 : 0.55 + Math.min(speed * 0.22, 0.85);
      p.strength = damp(p.strength, target, 6, dt);
    }
    const ax = (p.tx - p.x) * 55 - p.vx * 10;
    const ay = (p.ty - p.y) * 55 - p.vy * 10;
    p.vx += ax * dt; p.vy += ay * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;

    S.ghostTimer += dt;
    if (S.ghostTimer > 0.11) {
      S.ghostTimer = 0;
      S.ghosts[1] = { ...S.ghosts[0] };
      S.ghosts[0] = { x: p.x, y: p.y, s: p.strength };
    } else {
      S.ghosts[0].s *= Math.exp(-dt * 3.5);
      S.ghosts[1].s *= Math.exp(-dt * 3.5);
    }
    S.wind.x *= Math.exp(-dt * 3.2);
    S.wind.y *= Math.exp(-dt * 3.2);
    S.press = damp(S.press, S.pressTarget, 5, dt);
    S.yaw = damp(S.yaw, S.yawTarget, 7, dt);
    S.pitch = damp(S.pitch, S.pitchTarget, 7, dt);

    renderFrame();
  }

  function startLoop() {
    if (S.running || reduced || STILL) return;
    S.running = true;
    S.lastFrame = 0;
    S.raf = requestAnimationFrame(tick);
  }
  function stopLoop() {
    S.running = false;
    cancelAnimationFrame(S.raf);
  }

  /* ---- state changes ---- */
  const DEFAULT_DUR = { holding: 2.2, scattered: 1.15, settled: 1.9, counting: 1.7, join: 2.4 };
  function setState(name, opts = {}) {
    S.aliasHolding = name === 'asking';
    if (ALIASES[name]) name = ALIASES[name];
    if (opts.count != null) S.countTarget = clamp(opts.count, 0, 1);
    if (opts.dim != null) S.dimTarget = clamp(opts.dim, 0, 1);
    else if (name !== S.stateTo) S.dimTarget = 0;
    if (name === 'join') {
      if (opts.join != null) S.joinTarget = clamp(opts.join, 0, 1);
      else if (S.stateTo !== 'join') { S.join = 0; S.joinTarget = 1; }
    }
    if (name === S.stateTo) { if (reduced || STILL) snapStatic(); return; }
    S.stateFrom = S.morphing && S.morphT < 0.5 ? S.stateFrom : S.stateTo;
    S.stateTo = name;
    S.presetFrom = { ...S.cur };
    S.morphDur = opts.duration || DEFAULT_DUR[name] || 1.6;
    S.morphT = 0;
    S.morphing = true;
    S.intro = false;
    if (reduced || STILL) snapStatic();
  }
  function snapStatic() {
    S.morphing = false; S.morphT = 1; S.stateFrom = S.stateTo;
    S.cur = { ...PRESETS[S.stateTo] };
    S.dim = S.dimTarget;
    S.holding = (S.stateTo === 'holding' || holdingWanted || S.aliasHolding) ? 1 : 0;
    S.countFrac = S.countTarget;
    S.join = S.joinTarget;
    renderFrame();
  }
  function burst(opts = {}) {
    if (reduced || STILL) return;
    const x = opts.x != null ? opts.x * S.halfW : 0;
    const y = opts.y != null ? opts.y * S.halfH : S.cur.centerY;
    uniforms.uBurst.value.set(x, y, S.time % 3600, clamp(opts.strength ?? 1, 0, 1.5));
  }

  impl = {
    setState, burst,
    setHolding(on) { if (reduced || STILL) snapStatic(); },
    debug: () => ({
      live: true, tier: tier.name, count: tier.count, drawCount: drawCount(),
      dpr: uniforms?.uDpr.value, ladder: S.ladder, state: S.stateTo,
      holding: S.holding, softwareRenderer: S.software,
      participants: data.participants, reducedMotion: reduced,
    }),
  };

  /* ---- pointer interaction: passive only, never blocks scroll ---- */
  const toWorld = (cx, cy) => ({
    x: (cx / innerWidth * 2 - 1) * S.halfW,
    y: -(cy / innerHeight * 2 - 1) * S.halfH,
  });
  const interactive = (t) => t instanceof Element &&
    t.closest('a,button,input,textarea,select,label,[data-field-ignore]');
  let down = null, pressTimer = 0, lastTouch = null;

  addEventListener('pointermove', (ev) => {
    const w = toWorld(ev.clientX, ev.clientY);
    const p = S.pointer;
    p.tx = w.x; p.ty = w.y; p.present = true; p.lastMove = performance.now();
    if (ev.pointerType === 'touch' && lastTouch) {
      /* touch wind from drag velocity; scroll is never prevented */
      const dx = (ev.clientX - lastTouch.x) / innerWidth * 2 * S.halfW;
      const dy = -(ev.clientY - lastTouch.y) / innerHeight * 2 * S.halfH;
      S.wind.x = clamp(S.wind.x + dx * 2.4, -0.55, 0.55);
      S.wind.y = clamp(S.wind.y + dy * 2.4, -0.55, 0.55);
      if (down && Math.abs(ev.clientY - down.y) > 14) { // scrolling: release hold
        clearTimeout(pressTimer); S.pressTarget = 0;
      }
    }
    if (ev.pointerType === 'touch') lastTouch = { x: ev.clientX, y: ev.clientY };
    if (down && ev.pointerType === 'mouse') {
      const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
      if (moved > 6) { // drag rotate, accumulate-and-hold
        S.yawTarget += (ev.clientX - down.lx) * 0.005;
        S.pitchTarget = clamp(S.pitchTarget + (ev.clientY - down.ly) * 0.003, -0.5, 0.5);
        if (moved > 24) S.pressTarget = 0;
      }
      down.lx = ev.clientX; down.ly = ev.clientY;
    }
  }, { passive: true });

  addEventListener('pointerdown', (ev) => {
    if (S.intro && S.morphing) S.morphT = Math.max(S.morphT, 0.85);
    if (interactive(ev.target)) return;
    down = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY,
             type: ev.pointerType, at: performance.now() };
    const w = toWorld(ev.clientX, ev.clientY);
    S.pointer.tx = w.x; S.pointer.ty = w.y; S.pointer.present = true;
    S.pointer.lastMove = performance.now();
    if (ev.pointerType === 'touch') {
      lastTouch = { x: ev.clientX, y: ev.clientY };
      pressTimer = setTimeout(() => { if (down) S.pressTarget = 1; }, 240);
    } else {
      S.pressTarget = 1;
    }
  }, { passive: true });

  const endPointer = (ev) => {
    clearTimeout(pressTimer);
    if (down && S.pressTarget && performance.now() - down.at > 350 &&
        Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 24) {
      const w = toWorld(ev.clientX, ev.clientY);
      burst({ x: w.x / S.halfW, y: w.y / S.halfH, strength: 0.55 });
    }
    S.pressTarget = 0;
    down = null; lastTouch = null;
  };
  addEventListener('pointerup', endPointer, { passive: true });
  addEventListener('pointercancel', endPointer, { passive: true });
  document.addEventListener('pointerleave', () => { S.pointer.present = false; });
  addEventListener('dblclick', (ev) => {
    if (interactive(ev.target)) return;
    S.yawTarget = 0; S.pitchTarget = 0;
  }, { passive: true });
  addEventListener('scroll', () => {
    if (S.intro && S.morphing) S.morphT = Math.max(S.morphT, 0.85);
  }, { passive: true });

  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });

  /* context loss: poster shows, restore re-inits once */
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    stopLoop();
    document.body.classList.remove('field-is-live');
    document.body.classList.add('field-is-poster');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      buildScene();
      document.body.classList.add('field-is-live');
      document.body.classList.remove('field-is-poster');
      if (reduced || STILL) renderFrame(); else startLoop();
    } catch { posterMode('context-restore-failed'); }
  });

  reducedMQ.addEventListener?.('change', (ev) => {
    reduced = ev.matches && !STILL;
    document.body.classList.toggle('field-is-static', reduced);
    if (reduced) { stopLoop(); snapStatic(); }
    else startLoop();
  });

  /* ---- go ---- */
  try {
    buildScene();
  } catch { return posterMode('renderer-failed'); }

  document.body.classList.add('field-is-live');
  document.body.classList.toggle('field-is-static', reduced);
  document.body.classList.remove('field-is-poster');

  if (STILL) {
    /* deterministic verification frame */
    const ptr = params.get('pointer');
    if (ptr) {
      const [px, py] = ptr.split(',').map(Number);
      S.pointer.x = S.pointer.tx = (px || 0) * S.halfW;
      S.pointer.y = S.pointer.ty = (py || 0) * S.halfH;
      S.pointer.strength = 1.1;
      S.ghosts[0] = { x: S.pointer.x - 0.7, y: S.pointer.y + 0.2, s: 0.8 };
    }
    if (params.get('press') === '1') S.press = 1;
    snapStatic();
    let frames = 0;
    const warm = () => { renderFrame(); if (++frames < 4) requestAnimationFrame(warm);
      else document.body.dataset.fieldStill = 'true'; };
    requestAnimationFrame(warm);
  } else if (reduced) {
    snapStatic();
  } else {
    if (currentState !== 'scattered') {
      /* intro: scattered sky condenses into the resting state */
      S.stateFrom = 'scattered';
      S.presetFrom = { ...PRESETS.scattered };
      S.cur = { ...PRESETS.scattered };
      S.morphDur = 2.6; S.morphT = 0; S.morphing = true; S.intro = true;
    }
    startLoop();
  }

  /* flush queued API calls */
  for (const [method, ...args] of queue.splice(0)) impl[method](...args);
  fireReady(true);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
