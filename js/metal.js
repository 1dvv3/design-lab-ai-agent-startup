/* ============================================================================
   Ferro — liquid-iron WebGL system (Design Lab v2, "Cast Iron")
   ----------------------------------------------------------------------------
   Raw WebGL1, one fullscreen triangle, one fragment shader, no libraries.
   The metal is the product story told as matter changing state:

     progress 0.00  POOL    flattened puddle of iron, waiting for work
     progress 0.33  SHEET   ledger sheet with grooves (the invoice it reads)
     progress 0.66  GATE    ring with a gap; a droplet is held in the centre,
                            heat-rimmed, straining — it does not pass
     progress 1.00  INGOT   trapezoid bar, cooling to dull iron, letter F
                            debossed as a stamp (not a morph target)

   Material rules (binding, from the v2 plan + research amendments):
   dull, heavy, warm-grey cast iron; broad soft light; pitted/mottled surface;
   heat-orange (#ff5a1f family) ONLY as emissive rim when hot or held at the
   gate. No chrome env-stripes, no iridescence, no glow halo, no white orb.

   CONTRACT API (layout builder drives the metal only through this):
     FerroMetal.mount(canvas, opts)          // also accepts mount(stage, canvas[, opts])
     FerroMetal.setProgress(0..1)            // scroll morph; holds dwell at each beat
     FerroMetal.setVelocity(-1..1)           // scroll velocity; decays internally
     FerroMetal.setGate(true|false|'held'|'released')
     FerroMetal.destroy()
   Extras (debug / polish): FerroMetal.state(), FerroMetal.poke(x, y)

   opts: {
     stage:        element that receives pointer/keyboard input
                   (default: canvas.parentElement). Pointer events are taken
                   on the stage, not the canvas, so the canvas may overflow.
     onReady:      fn() after the first frame is drawn — hide the SVG still here.
     onFallback:   fn(reason) if WebGL is unavailable / lost / shader fails —
                   show the static ingot still here.
     immediate:    true to skip idle-init (default: requestIdleCallback).
     touchAction:  false to not set stage style touch-action: pan-y (default sets it).
   }
   Signals, so CSS can react without callbacks:
     stage.classList 'metal-ready'  after first frame
     stage.classList 'no-webgl'     on fallback (removed again if context restores)
     canvas events 'ferro:metal-ready' / 'ferro:metal-fallback' (detail: {reason})
     canvas.dataset.state = 'ready' | 'fallback' | 'reduced-motion'

   Layout obligations:
     - canvas aria-hidden="true"; beat sentences are real DOM text.
     - stage focusable (tabindex="0") with an aria-label if keyboard play is
       wanted: arrow keys move the droplet, holding Space heats. Metal adds
       the key handlers; it does not set tabindex (layout owns semantics).
     - stage CSS touch-action: pan-y (metal also sets it inline as a guard).
     - A static SVG ingot still under the canvas for first paint / fallback.

   Behaviour:
     - Satellite droplet follows the pointer on a spring (lag + overshoot),
       stretches along its velocity, merges into the body via smin (surface
       tension neck) and snaps free when pulled away. First ~2s it orbits the
       pool once to demonstrate itself, then settles in; any input cancels.
     - Pointer bulges the surface toward it and drags the light with it.
     - Press-and-hold (fine pointer / Space) heats: emissive rim, softening,
       spreading. Release cools over ~2s. Quick click/tap pokes: ripple ring
       + droplet kicked away. Touch: drag moves the droplet (pan-y safe,
       vertical scroll never trapped), tap pokes, NO hold-heat (scroll
       velocity feeds a little heat at the gate instead).
     - Scroll velocity shears/sloshes the form; it settles flat at rest.
     - As progress approaches the ingot the metal solidifies: wobble, dent and
       droplet all damp down. Heat re-softens it.
     - setGate(true): held droplet strains toward the gap, rim heats, tremble
       rises. setGate(false): droplet passes through the gap and cools.
       If setGate is never called, the gate beat still shows its heat rim.
       Scrolling away from the gate beat re-arms the gate.
     - prefers-reduced-motion: no loop, no orbit/wobble/heat/pointer effects.
       One static frame is drawn; setProgress redraws a single still frame
       (scroll position, not animation) so a stacked-beats layout can reuse it.
       Reacts live if the preference changes.

   Performance budget (hard gates from the plan):
     - DPR cap 1.5 desktop / 1.25 mobile (coarse pointer or narrow viewport),
       adaptive render-scale step-down 1 -> 0.85 -> 0.7 -> 0.55 if frame time
       stays over ~21ms, step back up after 2s of headroom.
     - Shader: 3 scene() evaluations per pixel (centre + 2 forward-difference
       gradient taps; v1 used 5), morph evaluates only the two adjacent beat
       shapes, early discard outside the form + its contact shadow, no loops.
     - One canvas, pause offscreen (IntersectionObserver) and on
       visibilitychange, ~30fps breathing when settled, full stop when the
       ingot is settled and nothing is touching it.
   ============================================================================ */
(function (global) {
  "use strict";

  var SCALE = 1.08; // stage-space half-height; must match shader p = uv * SCALE

  var VERT = [
    "attribute vec2 aPos;",
    "void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }"
  ].join("\n");

  var FRAG = [
    "precision mediump float;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uProgress;",     /* raw scroll progress 0..1 */
    "uniform float uHeat;",         /* press-and-hold heat 0..1 */
    "uniform float uGateStrain;",   /* 0..1 held droplet straining */
    "uniform float uGateRelease;",  /* 0..1 droplet passing the gap */
    "uniform float uVelocity;",     /* scroll velocity -1..1, decaying */
    "uniform float uLiquid;",       /* softness 0..1 (solidifies at ingot) */
    "uniform float uWobble;",       /* 0 under reduced motion */
    "uniform vec2 uPointer;",       /* stage space */
    "uniform float uPointerAmt;",   /* pointer influence 0..1 */
    "uniform vec2 uDrop;",          /* satellite droplet centre, stage space */
    "uniform vec2 uDropVel;",       /* droplet velocity, stage units/s */
    "uniform float uDropR;",
    "uniform vec4 uRipple;",        /* xy centre, z age s, w amplitude */
    "",
    "float smin(float a, float b, float k){",
    "  float h = clamp(0.5 + 0.5*(b-a)/k, 0.0, 1.0);",
    "  return mix(b, a, h) - k*h*(1.0-h);",
    "}",
    "float sdCircle(vec2 p, float r){ return length(p) - r; }",
    "float sdRoundBox(vec2 p, vec2 b, float r){",
    "  vec2 q = abs(p) - b + r;",
    "  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;",
    "}",
    "float sdRing(vec2 p, float r, float t){ return abs(length(p) - r) - t; }",
    /* the F, kept from v1 — now a debossed stamp, not a morph target */
    "float sdF(vec2 p){",
    "  float stem = sdRoundBox(p - vec2(-0.30, 0.0), vec2(0.13, 0.52), 0.05);",
    "  float top  = sdRoundBox(p - vec2(0.02, 0.40), vec2(0.45, 0.12), 0.05);",
    "  float mid  = sdRoundBox(p - vec2(-0.05, 0.02), vec2(0.38, 0.11), 0.05);",
    "  return smin(smin(stem, top, 0.10), mid, 0.10);",
    "}",
    "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }",
    "float noise(vec2 p){",
    "  vec2 i = floor(p), f = fract(p);",
    "  f = f*f*(3.0 - 2.0*f);",
    "  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),",
    "             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);",
    "}",
    /* progress -> beat coordinate 0..3 with dwell holds around each beat */
    "float beatT(float prog){",
    "  float t = clamp(prog, 0.0, 1.0)*3.0;",
    "  float seg = min(floor(t), 2.0);",
    "  float f = clamp(t - seg, 0.0, 1.0);",
    "  return seg + smoothstep(0.28, 0.88, f);",
    "}",
    "float wobble(vec2 p, float amp){",
    "  return uWobble*amp*sin(uTime*1.25 + p.y*3.4)*sin(uTime*0.9 + p.x*2.7);",
    "}",
    "float shapePool(vec2 p){",
    "  float ang = atan(p.y + 0.02, p.x);",
    "  float r = 0.68 + 0.010*sin(ang*3.0 + uTime*0.22*uWobble)",
    "                 + 0.006*sin(ang*5.0 - uTime*0.16*uWobble);",
    "  vec2 q = vec2(p.x, (p.y + 0.02)*1.42);",
    "  float d = (length(q) - r)*0.80;",
    "  d = max(d, -(p.y + 0.46));", /* puddle sits: flattish underside */
    "  return d + wobble(p, 0.010 + 0.022*uHeat + 0.030*abs(uVelocity));",
    "}",
    "float shapeSheet(vec2 p){",
    "  float d = sdRoundBox(p - vec2(0.0, 0.02), vec2(0.64, 0.45), 0.07);",
    "  return d + wobble(p, 0.005 + 0.014*uHeat + 0.018*abs(uVelocity));",
    "}",
    "float shapeGate(vec2 p){",
    "  float ring = sdRing(p, 0.47, 0.135);",
    "  ring = max(ring, -sdCircle(p - vec2(0.47, 0.12), 0.165));", /* the gap */
    "  vec2 held = vec2(-0.02 + 0.11*uGateStrain + 0.88*uGateRelease, 0.0);",
    "  held += uWobble*(0.35 + uGateStrain)*vec2(sin(uTime*23.0), cos(uTime*19.0))*0.007;",
    "  float drop = sdCircle(p - held, 0.165*(1.0 - 0.30*uGateRelease));",
    "  float d = smin(ring, drop, 0.055);", /* neck strains toward the ring */
    "  return d + wobble(p, 0.004 + 0.010*uHeat);",
    "}",
    "float shapeIngot(vec2 p){",
    "  float t = clamp((p.y + 0.37)/0.68, 0.0, 1.0);",
    "  vec2 q = vec2(p.x*(1.0 + 0.30*t), p.y + 0.03);", /* wider at the base */
    "  float d = sdRoundBox(q, vec2(0.54, 0.34), 0.05);",
    "  return d + wobble(p, 0.0015 + 0.012*uHeat);", /* solid: barely moves */
    "}",
    "float shapeAt(float idx, vec2 p){",
    "  if (idx < 0.5) return shapePool(p);",
    "  if (idx < 1.5) return shapeSheet(p);",
    "  if (idx < 2.5) return shapeGate(p);",
    "  return shapeIngot(p);",
    "}",
    "float dropSDF(vec2 p){",
    "  vec2 q = p - uDrop;",
    "  float sp = length(uDropVel);",
    "  if (sp > 0.02) {", /* stretch along velocity, volume roughly kept */
    "    vec2 dir = uDropVel/sp;",
    "    float along = dot(q, dir);",
    "    float s = clamp(sp*0.16, 0.0, 0.45);",
    "    q -= dir*along*(s/(1.0 + s));",
    "    q += vec2(-dir.y, dir.x)*dot(q, vec2(-dir.y, dir.x))*s*0.35;",
    "  }",
    "  return length(q) - uDropR;",
    "}",
    "float scene(vec2 p){",
    "  p.x += uVelocity*0.10*p.y;",              /* slosh shear */
    "  p.y *= 1.0 - abs(uVelocity)*0.045;",       /* and elongate */
    "  float bt = beatT(uProgress);",
    "  float seg = min(floor(bt), 2.0);",
    "  float m = clamp(bt - seg, 0.0, 1.0);",
    "  float d = mix(shapeAt(seg, p), shapeAt(seg + 1.0, p), m);",
    "  d -= 0.065*sin(m*3.14159)*uLiquid;",       /* gooey bulge mid-melt */
    "  d -= 0.028*uHeat*uLiquid;",                /* hot metal spreads */
    "  if (uPointerAmt > 0.01) {",
    "    float pd = length(p - uPointer);",
    "    d -= 0.078*uPointerAmt*uLiquid*exp(-pd*pd*5.5);", /* surface reaches for the hand */
    "  }",
    "  if (uRipple.w > 0.001) {",
    "    float rd = length(p - uRipple.xy);",
    "    d += uRipple.w*sin(rd*26.0 - uRipple.z*24.0)",
    "         *exp(-uRipple.z*3.2)*exp(-rd*1.7);",
    "  }",
    "  d = smin(d, dropSDF(p), 0.045 + 0.13*uLiquid);", /* surface-tension neck */
    "  return d;",
    "}",
    "void main(){",
    "  vec2 uv = (gl_FragCoord.xy*2.0 - uRes)/min(uRes.x, uRes.y);",
    "  vec2 p = uv*" + SCALE.toFixed(2) + ";",
    "  float d = scene(p);",
    "  float aa = 2.2/min(uRes.x, uRes.y)*" + SCALE.toFixed(2) + ";",
    "  if (d > 0.24) discard;", /* outside form + contact shadow: done */
    "  if (d > aa) {", /* contact shadow + faint warm floor reflection */
    "    float sh = smoothstep(0.24, 0.02, d)*smoothstep(0.30, -0.55, p.y)*0.42;",
    "    float refl = smoothstep(0.24, 0.0, d)*smoothstep(-0.30, -0.52, p.y)",
    "               *smoothstep(-1.05, -0.62, p.y)*0.10;",
    "    vec3 floorCol = vec3(0.30, 0.16, 0.08)*refl;",
    "    gl_FragColor = vec4(floorCol, (sh + refl)*smoothstep(aa, aa*3.0, d));",
    "    return;",
    "  }",
    "  float alpha = smoothstep(aa, -aa, d);",
    "  /* 2-tap forward-difference gradient: 3 scene() evals/pixel total (v1: 5) */",
    "  float e = 0.016;",
    "  float gx = (scene(p + vec2(e, 0.0)) - d)/e;",
    "  float gy = (scene(p + vec2(0.0, e)) - d)/e;",
    "  vec2 grad = vec2(gx, gy);",
    "  float gl2 = length(grad);",
    "  vec2 gdir = grad/max(gl2, 0.001);",
    "  float bevel = smoothstep(0.22, 0.02, -d)*clamp(gl2, 0.0, 1.4);",
    "  vec3 n = normalize(vec3(gdir*bevel*0.85, 1.0 - bevel*0.38));", /* flat face, bevelled rim: cast, not a ball */
    "  float bt = beatT(uProgress);",
    "  float sheetW = clamp(1.0 - abs(bt - 1.0), 0.0, 1.0);",
    "  float gateW = clamp(1.0 - abs(bt - 2.0), 0.0, 1.0);",
    "  float ingotW = clamp(bt - 2.0, 0.0, 1.0);",
    "  /* --- cast-iron body: warm grey ladder, broad light, matte --- */",
    "  vec3 deep = vec3(0.105, 0.096, 0.088);",
    "  vec3 mid  = vec3(0.305, 0.282, 0.256);",
    "  vec3 top  = vec3(0.545, 0.508, 0.462);",
    "  vec3 col = mix(deep, mid, smoothstep(-0.68, 0.12, p.y));",
    "  col = mix(col, top, smoothstep(0.12, 0.78, p.y)*0.78);",
    "  vec3 lightDir = normalize(vec3(",
    "    mix(-0.42, uPointer.x*0.65, uPointerAmt*0.65),",
    "    mix(0.62, 0.34 + uPointer.y*0.45, uPointerAmt*0.65), 0.78));",
    "  float diff = clamp(dot(n, lightDir), 0.0, 1.0);",
    "  col *= 0.66 + 0.72*diff;",
    "  float spec = pow(max(dot(reflect(-lightDir, n), vec3(0.0, 0.0, 1.0)), 0.0), 26.0);",
    "  col += vec3(0.88, 0.82, 0.74)*spec*0.30;", /* broad dull sheen: metal, not stone */,
    "  /* soft sheen band across the liquid surface, following the top contour */",
    "  float sheenY = 0.16 + 0.10*sin(p.x*1.5 + 0.6);",
    "  float sheen = exp(-pow((p.y - sheenY)*3.4, 2.0))*uLiquid;",
    "  col += vec3(0.34, 0.31, 0.27)*sheen*0.45*(0.55 + 0.45*diff);",
    "  col += vec3(0.13, 0.12, 0.11)*smoothstep(0.45, 0.95, n.y)*0.6;", /* top edge catches light */,
    "  /* warm bounce off the floor onto the underside */",
    "  col += vec3(0.16, 0.08, 0.035)*smoothstep(0.1, -0.55, p.y)*0.5;",
    "  float edge = smoothstep(0.10, 0.0, abs(d));",
    "  col *= 1.0 - edge*0.10;", /* dark cast edge defines the silhouette */,
    "  /* mottling + pitting: cast, not polished */",
    "  float n1 = noise(p*5.0);",
    "  float n2 = noise(p*14.0);",
    "  col *= 0.95 + 0.10*(n1*0.62 + n2*0.38);",
    "  col *= 1.0 - smoothstep(0.78, 0.94, n2)*0.045;",
    "  float band = sin(p.y*9.0 + n1*4.5 + uTime*0.12*uWobble);",
    "  col *= 1.0 + band*0.022*uLiquid;", /* slow flow bands while liquid */,
    "  /* --- sheet: ledger grooves, one row warmed (the gap row) --- */",
    "  if (sheetW > 0.01) {",
    "    float mask = smoothstep(0.62, 0.55, abs(p.x))*smoothstep(0.44, 0.37, abs(p.y - 0.02));",
    "    float ld = abs(fract((p.y + 0.345)/0.145) - 0.5)*0.145;",
    "    float groove = smoothstep(0.013, 0.004, ld);",
    "    col *= 1.0 - groove*mask*sheetW*0.34;",
    "    float ld2 = abs(fract((p.y + 0.331)/0.145) - 0.5)*0.145;",
    "    col += vec3(0.05)*smoothstep(0.010, 0.003, ld2)*mask*sheetW;", /* groove lip light */,
    "    float gapRow = smoothstep(0.075, 0.030, abs(p.y - 0.035));",
    "    col = mix(col, vec3(0.30, 0.13, 0.06), gapRow*mask*sheetW*0.20);",
    "  }",
    "  /* --- ingot: debossed F stamp --- */",
    "  if (ingotW > 0.01) {",
    "    float f = sdF((p - vec2(0.0, -0.02))*1.98)/1.98;",
    "    float groove = smoothstep(0.028, -0.008, f);",
    "    col *= 1.0 - groove*ingotW*0.38;",
    "    float fOff = sdF((p - vec2(0.0, -0.048))*1.98)/1.98;",
    "    col += vec3(0.085, 0.080, 0.072)",
    "         *smoothstep(0.032, 0.006, abs(fOff))*ingotW*(1.0 - groove);",
    "  }",
    "  /* --- heat: emissive rim only, quarantined orange --- */",
    "  float gateHeat = gateW*(0.14 + 0.27*uGateStrain)*(1.0 - 0.82*uGateRelease);",
    "  float residual = ingotW*(1.0 - smoothstep(0.80, 1.0, uProgress))*0.55;",
    "  float heatAmt = clamp(uHeat + gateHeat + residual, 0.0, 1.15);",
    "  if (heatAmt > 0.01) {",
    "    float rimHeat = smoothstep(0.085, 0.0, abs(d));",
    "    float core = smoothstep(0.55, 0.95, n1);",
    "    vec3 heatCol = vec3(1.0, 0.35, 0.10);",
    "    col = mix(col, vec3(0.42, 0.15, 0.05), clamp(heatAmt - 0.45, 0.0, 0.5)*rimHeat);",
    "    col += heatCol*(rimHeat*heatAmt*0.72 + core*heatAmt*heatAmt*0.22);",
    "  }",
    "  gl_FragColor = vec4(col, alpha);",
    "}"
  ].join("\n");

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  var inst = null; // single canvas per page, per plan

  function Metal(canvas, stage, opts) {
    this.canvas = canvas;
    this.stage = stage;
    this.opts = opts || {};
    this.destroyed = false;
    this.ready = false;
    this.fallback = false;
    this.reduced = false;
    this.gl = null;
    this.prog = null;
    this.u = {};
    this.ac = ("AbortController" in global) ? new AbortController() : null;
    this.signal = this.ac ? { signal: this.ac.signal } : undefined;

    /* choreography state (JS owns decisions; shader only reads uniforms) */
    this.progressTarget = 0;
    this.progress = 0;
    this.velocity = 0;
    this.heat = 0;
    this.warmth = 0; /* external heat floor (hero task run), via setWarmth */
    this.holding = false;
    this.holdSince = 0;
    this.gateExplicit = false;
    this.gateHeld = true;
    this.gateStrain = 0;
    this.gateRelease = 0;
    this.pointer = { x: 0, y: 0, amt: 0, active: false, coarse: false, down: false, downAt: 0, downX: 0, downY: 0 };
    this.drop = { x: 0.04, y: -0.04, vx: 0, vy: 0, r: 0.09, tx: 0.04, ty: -0.04 };
    this.ripple = { x: 0, y: 0, age: 10, amp: 0 };
    this.introT = 0;
    this.interacted = false;
    this.keys = {};
    this.kbTarget = null;

    /* loop / perf state */
    this.raf = null;
    this.visible = true;
    this.lastNow = 0;
    this.lastDraw = 0;
    this.startAt = 0;
    this.renderScale = 1;
    this.scaleSteps = [1, 0.85, 0.7, 0.55];
    this.scaleIdx = 0;
    this.frameEma = 16.7;
    this.framesSinceEval = 0;
    this.headroomSince = 0;
    this.fpsEma = 60;
  }

  Metal.prototype.isMobileClass = function () {
    var coarse = global.matchMedia && global.matchMedia("(pointer: coarse)").matches;
    return coarse || Math.min(global.innerWidth || 9999, global.innerHeight || 9999) < 560;
  };
  Metal.prototype.dprCap = function () { return this.isMobileClass() ? 1.25 : 1.5; };

  Metal.prototype.signalFallback = function (reason) {
    this.fallback = true;
    this.ready = false;
    this.canvas.dataset.state = "fallback";
    if (this.stage) {
      this.stage.classList.add("no-webgl");
      this.stage.classList.remove("metal-ready");
    }
    try {
      this.canvas.dispatchEvent(new CustomEvent("ferro:metal-fallback", { detail: { reason: reason } }));
    } catch (e) { /* older engines */ }
    if (this.opts.onFallback) this.opts.onFallback(reason);
  };

  Metal.prototype.signalReady = function () {
    if (this.ready) return;
    this.ready = true;
    this.fallback = false;
    this.canvas.dataset.state = this.reduced ? "reduced-motion" : "ready";
    if (this.stage) {
      this.stage.classList.add("metal-ready");
      this.stage.classList.remove("no-webgl");
    }
    try {
      this.canvas.dispatchEvent(new CustomEvent("ferro:metal-ready", { detail: {} }));
    } catch (e) { /* older engines */ }
    if (this.opts.onReady) this.opts.onReady();
  };

  Metal.prototype.initGL = function () {
    var gl = null;
    try {
      var attrs = { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" };
      gl = this.canvas.getContext("webgl", attrs) || this.canvas.getContext("experimental-webgl", attrs);
    } catch (e) { gl = null; }
    if (!gl) { this.signalFallback("no-webgl-context"); return false; }
    this.gl = gl;

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (global.console) console.warn("Ferro metal shader:", gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) { this.signalFallback("shader-compile"); return false; }
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      this.signalFallback("program-link");
      return false;
    }
    this.prog = prog;
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);

    var names = ["uRes", "uTime", "uProgress", "uHeat", "uGateStrain", "uGateRelease",
      "uVelocity", "uLiquid", "uWobble", "uPointer", "uPointerAmt",
      "uDrop", "uDropVel", "uDropR", "uRipple"];
    for (var i = 0; i < names.length; i++) this.u[names[i]] = gl.getUniformLocation(prog, names[i]);
    this.resize(true);
    return true;
  };

  Metal.prototype.resize = function (force) {
    if (!this.gl) return;
    var dpr = Math.min(global.devicePixelRatio || 1, this.dprCap()) * this.renderScale;
    var w = Math.max(2, Math.round((this.canvas.clientWidth || 300) * dpr));
    var h = Math.max(2, Math.round((this.canvas.clientHeight || 300) * dpr));
    if (force || this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  };

  Metal.prototype.toStage = function (clientX, clientY) {
    var r = this.canvas.getBoundingClientRect();
    var minSide = Math.min(r.width, r.height) || 1;
    return {
      x: ((clientX - r.left) / r.width * 2 - 1) * (r.width / minSide) * SCALE,
      y: -((clientY - r.top) / r.height * 2 - 1) * (r.height / minSide) * SCALE
    };
  };

  Metal.prototype.bindInput = function () {
    var self = this;
    var stage = this.stage;
    if (this.opts.touchAction !== false && stage.style) stage.style.touchAction = "pan-y";

    function onPointerMove(e) {
      if (self.reduced || self.destroyed) return;
      var coarse = e.pointerType === "touch" || e.pointerType === "pen";
      self.pointer.coarse = coarse;
      if (coarse && !self.pointer.down) return; // touch: drag only, never hover
      var p = self.toStage(e.clientX, e.clientY);
      self.pointer.x = clamp(p.x, -1.6, 1.6);
      self.pointer.y = clamp(p.y, -1.25, 1.25);
      self.pointer.active = true;
      self.interacted = true;
      self.kbTarget = null;
      self.kick();
    }
    function onPointerDown(e) {
      if (self.reduced || self.destroyed) return;
      var coarse = e.pointerType === "touch" || e.pointerType === "pen";
      self.pointer.coarse = coarse;
      self.pointer.down = true;
      self.pointer.downAt = performance.now();
      self.pointer.downX = e.clientX;
      self.pointer.downY = e.clientY;
      var p = self.toStage(e.clientX, e.clientY);
      self.pointer.x = clamp(p.x, -1.6, 1.6);
      self.pointer.y = clamp(p.y, -1.25, 1.25);
      self.pointer.active = true;
      self.interacted = true;
      self.kbTarget = null;
      if (!coarse) { self.holding = true; self.holdSince = performance.now(); }
      self.kick();
    }
    function endPointer(e, cancelled) {
      if (self.destroyed) return;
      var wasDown = self.pointer.down;
      var heldMs = performance.now() - self.pointer.downAt;
      var moved = Math.hypot(e.clientX - self.pointer.downX, e.clientY - self.pointer.downY);
      self.pointer.down = false;
      self.holding = false;
      if (self.pointer.coarse) self.pointer.active = false;
      /* quick tap/click = poke; a real hold was for heat, not a poke */
      if (wasDown && !cancelled && !self.reduced && heldMs < 280 && moved < 14) {
        var p = self.toStage(e.clientX, e.clientY);
        self.poke(p.x, p.y);
      }
      self.kick();
    }
    stage.addEventListener("pointermove", onPointerMove, this.signal);
    stage.addEventListener("pointerdown", onPointerDown, this.signal);
    stage.addEventListener("pointerup", function (e) { endPointer(e, false); }, this.signal);
    stage.addEventListener("pointercancel", function (e) { endPointer(e, true); }, this.signal);
    stage.addEventListener("pointerleave", function () {
      if (!self.pointer.down) self.pointer.active = false;
      self.holding = false;
      self.kick();
    }, this.signal);

    /* keyboard parity (stage must be focusable — layout owns tabindex/label) */
    stage.addEventListener("keydown", function (e) {
      if (self.reduced || self.destroyed) return;
      var step = 0.14, handled = true;
      if (!self.kbTarget) self.kbTarget = { x: self.drop.x, y: self.drop.y };
      if (e.key === "ArrowLeft") self.kbTarget.x -= step;
      else if (e.key === "ArrowRight") self.kbTarget.x += step;
      else if (e.key === "ArrowUp") self.kbTarget.y += step;
      else if (e.key === "ArrowDown") self.kbTarget.y -= step;
      else if (e.key === " " || e.key === "Spacebar") {
        if (!self.holding) { self.holding = true; self.holdSince = performance.now(); }
      } else handled = false;
      if (handled) {
        e.preventDefault();
        self.kbTarget.x = clamp(self.kbTarget.x, -1.3, 1.3);
        self.kbTarget.y = clamp(self.kbTarget.y, -1.05, 1.05);
        self.pointer.x = self.kbTarget.x;
        self.pointer.y = self.kbTarget.y;
        self.pointer.active = true;
        self.interacted = true;
        self.kick();
      }
    }, this.signal);
    stage.addEventListener("keyup", function (e) {
      if (e.key === " " || e.key === "Spacebar") { self.holding = false; self.kick(); }
    }, this.signal);
    stage.addEventListener("blur", function () {
      self.holding = false;
      self.pointer.active = false;
    }, this.signal);

    if ("ResizeObserver" in global) {
      this.ro = new ResizeObserver(function () {
        self.resize(false);
        self.drawStaticOrKick();
      });
      this.ro.observe(this.canvas);
    } else {
      global.addEventListener("resize", function () {
        self.resize(false);
        self.drawStaticOrKick();
      }, this.signal);
    }

    if ("IntersectionObserver" in global) {
      this.io = new IntersectionObserver(function (entries) {
        self.visible = entries[0].isIntersecting;
        if (self.visible) self.kick();
      }, { threshold: 0.02 });
      this.io.observe(stage);
    }
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) self.kick();
    }, this.signal);

    this.canvas.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      self.stopLoop();
      self.gl = null;
      self.ready = false;
      self.signalFallback("context-lost");
    }, this.signal);
    this.canvas.addEventListener("webglcontextrestored", function () {
      if (self.destroyed) return;
      if (self.initGL()) { self.drawStaticOrKick(); }
    }, this.signal);

    if (global.matchMedia) {
      this.mq = global.matchMedia("(prefers-reduced-motion: reduce)");
      this.reduced = this.mq.matches;
      var onMq = function () {
        self.reduced = self.mq.matches;
        self.canvas.dataset.state = self.reduced ? "reduced-motion" : (self.ready ? "ready" : self.canvas.dataset.state);
        if (self.reduced) { self.stopLoop(); self.draw(performance.now(), true); }
        else self.kick();
      };
      if (this.mq.addEventListener) this.mq.addEventListener("change", onMq, this.signal);
      else if (this.mq.addListener) this.mq.addListener(onMq);
    }
  };

  Metal.prototype.poke = function (x, y) {
    this.ripple.x = x; this.ripple.y = y; this.ripple.age = 0; this.ripple.amp = 0.045;
    var dx = this.drop.x - x, dy = this.drop.y - y;
    var len = Math.hypot(dx, dy) || 1;
    this.drop.vx += (dx / len) * 1.6;
    this.drop.vy += (dy / len) * 1.6 + 0.5;
    this.kick();
  };

  Metal.prototype.gateWeight = function () {
    var t = clamp(this.progress, 0, 1) * 3;
    var seg = Math.min(Math.floor(t), 2);
    var f = clamp(t - seg, 0, 1);
    var s = f <= 0.28 ? 0 : (f >= 0.88 ? 1 : (function (x) { x = (x - 0.28) / 0.6; return x * x * (3 - 2 * x); })(f));
    var bt = seg + s;
    return clamp(1 - Math.abs(bt - 2), 0, 1);
  };

  Metal.prototype.step = function (dt, now) {
    /* progress: near-direct, just enough smoothing to kill steppiness.
       The scrub's catch-up belongs to the layout's scroll choreography. */
    var prevProgress = this.progress;
    var k = 1 - Math.exp(-dt * 18);
    this.progress += (this.progressTarget - this.progress) * k;
    if (Math.abs(this.progressTarget - this.progress) < 0.0004) this.progress = this.progressTarget;
    var derivedVel = dt > 0 ? clamp((this.progress - prevProgress) / dt * 0.55, -1, 1) : 0;
    if (Math.abs(derivedVel) > Math.abs(this.velocity)) this.velocity = derivedVel;
    this.velocity *= Math.exp(-dt * 4.6); /* ~0.92/frame at 60fps */
    if (Math.abs(this.velocity) < 0.001) this.velocity = 0;

    /* heat: ramp ~1.2s under hold (after a short delay so taps don't heat),
       cool over ~2s. Touch never hold-heats; scroll velocity warms the gate. */
    var heatTarget = this.warmth;
    if (this.holding && now - this.holdSince > 160) heatTarget = 1;
    if (this.pointer.coarse) heatTarget = Math.max(heatTarget, Math.abs(this.velocity) * this.gateWeight() * 0.45);
    var rate = heatTarget > this.heat ? dt / 1.2 : dt / 2.0;
    this.heat += clamp(heatTarget - this.heat, -rate, rate);
    this.heat = clamp(this.heat, 0, 1);

    /* gate strain / release; re-arm when scrolled away from the beat */
    var gw = this.gateWeight();
    if (gw < 0.04 && this.gateExplicit && Math.abs(this.progressTarget - 2 / 3) > 0.2) {
      this.gateExplicit = false;
      this.gateHeld = true;
      this.gateRelease = 0;
    }
    var strainTarget = this.gateExplicit ? (this.gateHeld ? 1 : 0) : gw * 0.55;
    this.gateStrain += (strainTarget - this.gateStrain) * (1 - Math.exp(-dt * 5));
    var releaseTarget = (this.gateExplicit && !this.gateHeld) ? 1 : 0;
    this.gateRelease += clamp(releaseTarget - this.gateRelease, -dt / 0.7, dt / 0.9);
    this.gateRelease = clamp(this.gateRelease, 0, 1);

    /* pointer influence envelope */
    var amtTarget = this.pointer.active ? 1 : 0;
    this.pointer.amt += (amtTarget - this.pointer.amt) * (1 - Math.exp(-dt * 7));

    /* droplet target: intro reach -> hand (only when near) -> settle home.
       The droplet is attention, not a cursor pet: it pulls out of the body
       toward a nearby hand and snaps home when the hand leaves. It never
       chases across the stage. */
    this.introT += dt;
    var drop = this.drop;
    var targetR = 0.125;
    if (!this.interacted && this.introT < 2.0 && this.progressTarget < 0.15) {
      /* demonstrate once: reach up-right as if listening, then merge back */
      var reach = Math.sin(Math.min(this.introT / 2.0, 1) * Math.PI);
      drop.tx = 0.0 + reach * 0.40;
      drop.ty = -0.08 + reach * 0.30;
      targetR = 0.07 + reach * 0.045;
    } else if (this.pointer.active) {
      var pDist = Math.hypot(this.pointer.x, this.pointer.y + 0.02);
      if (pDist < 1.08) {
        var clampR = Math.min(pDist, 0.92) / (pDist || 1);
        drop.tx = this.pointer.x * clampR;
        drop.ty = (this.pointer.y + 0.02) * clampR - 0.02;
      } else {
        drop.tx = 0.0; drop.ty = -0.08; /* hand too far: attention returns */
        targetR = 0.07;
      }
    } else {
      drop.tx = 0.0; drop.ty = -0.08; /* merges home */
      targetR = 0.07;
    }
    /* solidifying metal gives the droplet up */
    var ingotW = clamp(clamp(this.progress, 0, 1) * 3 - 2, 0, 1);
    targetR *= 1 - ingotW * 0.45 * (1 - this.heat);
    drop.r += (targetR - drop.r) * (1 - Math.exp(-dt * 6));

    /* spring with slight overshoot — arrives a beat late, like mass */
    var stiffness = 52, damping = 9.6;
    drop.vx += ((drop.tx - drop.x) * stiffness - drop.vx * damping) * dt;
    drop.vy += ((drop.ty - drop.y) * stiffness - drop.vy * damping) * dt;
    drop.x += drop.vx * dt;
    drop.y += drop.vy * dt;

    this.ripple.age += dt;
    if (this.ripple.age > 1.2) this.ripple.amp = 0;
  };

  Metal.prototype.isActive = function () {
    var dropSpeed = Math.hypot(this.drop.vx, this.drop.vy);
    var dropDist = Math.hypot(this.drop.tx - this.drop.x, this.drop.ty - this.drop.y);
    return this.pointer.active || this.pointer.amt > 0.02 || this.heat > 0.01 || this.holding ||
      Math.abs(this.velocity) > 0.01 ||
      Math.abs(this.progressTarget - this.progress) > 0.0006 ||
      dropSpeed > 0.03 || dropDist > 0.02 ||
      this.ripple.amp > 0 || this.gateWeight() > 0.08 || this.warmth > 0.01 ||
      (!this.interacted && this.introT < 2.8 && this.progressTarget < 0.15);
  };

  Metal.prototype.draw = function (now, staticFrame) {
    if (!this.gl || this.destroyed) return;
    var gl = this.gl, u = this.u;
    this.resize(false);
    var ingotW = clamp(clamp(this.progress, 0, 1) * 3 - 2, 0, 1);
    var liquid = clamp(1 - ingotW * 0.85 + this.heat * 0.55, 0.08, 1);
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uTime, staticFrame ? 4.0 : (now - this.startAt) / 1000);
    gl.uniform1f(u.uProgress, this.progress);
    gl.uniform1f(u.uHeat, staticFrame ? 0 : this.heat);
    gl.uniform1f(u.uGateStrain, staticFrame ? 0.4 : this.gateStrain);
    gl.uniform1f(u.uGateRelease, this.gateRelease);
    gl.uniform1f(u.uVelocity, staticFrame ? 0 : this.velocity);
    gl.uniform1f(u.uLiquid, liquid);
    gl.uniform1f(u.uWobble, staticFrame ? 0 : 1);
    gl.uniform2f(u.uPointer, this.pointer.x, this.pointer.y);
    gl.uniform1f(u.uPointerAmt, staticFrame ? 0 : this.pointer.amt);
    gl.uniform2f(u.uDrop, this.drop.x, this.drop.y);
    gl.uniform2f(u.uDropVel, staticFrame ? 0 : this.drop.vx, staticFrame ? 0 : this.drop.vy);
    gl.uniform1f(u.uDropR, this.drop.r);
    gl.uniform4f(u.uRipple, this.ripple.x, this.ripple.y, this.ripple.age, staticFrame ? 0 : this.ripple.amp);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.lastDraw = now;
    this.signalReady();
  };

  Metal.prototype.adaptQuality = function (frameMs, now) {
    if (frameMs > 250) return;
    this.frameEma = this.frameEma * 0.88 + frameMs * 0.12;
    this.fpsEma = 1000 / Math.max(this.frameEma, 0.01);
    this.framesSinceEval++;
    if (this.framesSinceEval < 24) return;
    this.framesSinceEval = 0;
    if (this.frameEma > 21 && this.scaleIdx < this.scaleSteps.length - 1) {
      this.scaleIdx++;
      this.renderScale = this.scaleSteps[this.scaleIdx];
      this.headroomSince = 0;
      this.resize(true);
    } else if (this.frameEma < 12.5 && this.scaleIdx > 0) {
      if (!this.headroomSince) this.headroomSince = now;
      else if (now - this.headroomSince > 2000) {
        this.scaleIdx--;
        this.renderScale = this.scaleSteps[this.scaleIdx];
        this.headroomSince = 0;
        this.resize(true);
      }
    } else {
      this.headroomSince = 0;
    }
  };

  Metal.prototype.loop = function (now) {
    this.raf = null;
    if (this.destroyed || this.reduced || !this.gl) return;
    if (!this.visible || document.hidden) return; /* IO/visibility will kick */
    var dtMs = this.lastNow ? now - this.lastNow : 16.7;
    this.lastNow = now;
    var dt = clamp(dtMs / 1000, 0.001, 0.30);
    var active = this.isActive();
    var ingotSettled = this.progress > 0.985 && !active;
    if (ingotSettled) { this.draw(now, false); return; } /* full stop until input */
    if (!active && now - this.lastDraw < 33) { /* ~30fps breathing */
      this.raf = requestAnimationFrame(this.loopBound);
      return;
    }
    var sub = Math.min(18, Math.max(1, Math.ceil(dt / 0.0167)));
    for (var i = 0; i < sub; i++) this.step(dt / sub, now);
    this.draw(now, false);
    if (active) this.adaptQuality(dtMs, now);
    this.raf = requestAnimationFrame(this.loopBound);
  };

  Metal.prototype.kick = function () {
    if (this.destroyed || this.reduced || !this.gl) return;
    if (!this.raf && this.visible && !document.hidden) {
      this.lastNow = 0;
      this.raf = requestAnimationFrame(this.loopBound);
    }
  };
  Metal.prototype.stopLoop = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
  };
  Metal.prototype.drawStaticOrKick = function () {
    if (!this.gl || this.destroyed) return;
    if (this.reduced) this.draw(performance.now(), true);
    else this.kick();
  };

  Metal.prototype.start = function () {
    this.loopBound = this.loop.bind(this);
    this.bindInput();
    var self = this;
    function begin() {
      if (self.destroyed) return;
      self.startAt = performance.now();
      if (!self.initGL()) return;
      self.progress = self.progressTarget;
      if (self.reduced) self.draw(performance.now(), true);
      else self.kick();
    }
    if (this.opts.immediate) begin();
    else if ("requestIdleCallback" in global) requestIdleCallback(begin, { timeout: 900 });
    else setTimeout(begin, 60);
  };

  /* ---------------- public API ---------------- */
  var FerroMetal = {
    mount: function (a, b, c) {
      var canvas, stage, opts;
      if (a && a.tagName === "CANVAS") {
        canvas = a;
        opts = b || {};
        stage = opts.stage || canvas.parentElement;
      } else {
        stage = a;
        canvas = b;
        opts = c || {};
        if (canvas && canvas.tagName !== "CANVAS" && stage) {
          opts = canvas || {};
          canvas = stage.querySelector("canvas");
        }
      }
      if (!canvas) return null;
      if (inst && !inst.destroyed && inst.canvas === canvas) {
        if (opts.onReady) inst.opts.onReady = opts.onReady;
        if (opts.onFallback) inst.opts.onFallback = opts.onFallback;
        return FerroMetal;
      }
      if (inst && !inst.destroyed) inst.destroy();
      inst = new Metal(canvas, stage || canvas.parentElement, opts);
      inst.start();
      return FerroMetal;
    },
    setProgress: function (v) {
      if (!inst || inst.destroyed) return;
      var target = clamp(Number(v) || 0, 0, 1);
      if (inst.reduced) {
        inst.progressTarget = target;
        inst.progress = target;
        inst.draw(performance.now(), true); /* single still frame, no animation */
        return;
      }
      inst.progressTarget = target;
      inst.kick();
    },
    setVelocity: function (v) {
      if (!inst || inst.destroyed || inst.reduced) return;
      inst.velocity = clamp(Number(v) || 0, -1, 1);
      inst.kick();
    },
    setGate: function (state) {
      if (!inst || inst.destroyed) return;
      var held = state === true || state === "held" || state === "hold" || state === 1;
      inst.gateExplicit = true;
      inst.gateHeld = held;
      if (inst.reduced) {
        inst.gateStrain = held ? 1 : 0;
        inst.gateRelease = held ? 0 : 1;
        inst.draw(performance.now(), true);
        return;
      }
      inst.kick();
    },
    setWarmth: function (v) {
      if (!inst || inst.destroyed || inst.reduced) return;
      inst.warmth = clamp(Number(v) || 0, 0, 1);
      inst.kick();
    },
    poke: function (x, y) {
      if (inst && !inst.destroyed && !inst.reduced) inst.poke(Number(x) || 0, Number(y) || 0);
    },
    state: function () {
      if (!inst) return null;
      return {
        ready: inst.ready, fallback: inst.fallback, reducedMotion: inst.reduced,
        progress: inst.progress, progressTarget: inst.progressTarget,
        velocity: inst.velocity, heat: inst.heat,
        gateStrain: inst.gateStrain, gateRelease: inst.gateRelease,
        dprCap: inst.dprCap(), renderScale: inst.renderScale,
        canvasWidth: inst.canvas.width, canvasHeight: inst.canvas.height,
        frameMsEma: Math.round(inst.frameEma * 10) / 10,
        fpsEma: Math.round(inst.fpsEma)
      };
    },
    destroy: function () {
      if (!inst) return;
      var m = inst;
      inst = null;
      m.destroyed = true;
      m.stopLoop();
      if (m.ac) m.ac.abort();
      if (m.io) m.io.disconnect();
      if (m.ro) m.ro.disconnect();
      if (m.stage) m.stage.classList.remove("metal-ready");
      if (m.gl) {
        var ext = m.gl.getExtension("WEBGL_lose_context");
        if (ext) ext.loseContext();
      }
      m.gl = null;
    }
  };

  global.FerroMetal = FerroMetal;
})(typeof window !== "undefined" ? window : this);
