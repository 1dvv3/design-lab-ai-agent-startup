/* ============================================================================
   Ferro — liquid-iron WebGL system (Design Lab v3, "Cast Iron", builder B)
   ----------------------------------------------------------------------------
   Raw WebGL1, one fullscreen triangle, one fragment shader, no libraries.
   V3 rebuild: the metal is what it reflects. A procedural foundry studio
   (one long softbox work-light, black flags, warm floor bounce) is sampled
   through Schlick Fresnel with ACES tonemapping; normals come from a
   heightfield over the SDF (puddle meniscus, cast plate, frame jaws, ingot
   bevel), so ripples, grooves and merges shade for free. The object sits on
   a real ground line with contact shadow and a reflection smear. Heat is a
   per-pixel blackbody field (5-stop ramp), never a rim halo.

     progress 0.00  POOL    flat puddle, meniscus rim, droplet necking off
     progress 0.33  SHEET   cast ledger plate, per-job groove pattern
     progress 0.66  GATE    cast frame jaws; droplet flattened against the
                            gap, straining, heat at the contact ring
     progress 1.00  INGOT   cast bar, parting line, crisp debossed F stamp

   CONTRACT API (frozen with builder C; layout drives the metal only here):
     FerroMetal.mount(stage, canvas[, opts])   // also mount(canvas, opts)
     FerroMetal.setProgress(0..1)              // scroll morph, dwell per beat
     FerroMetal.setVelocity(-1..1)             // scroll velocity, decays inside
     FerroMetal.setGate(true|false|'held'|'released')
     FerroMetal.setJobPattern(0|1|2)           // 0 invoices 1 tickets 2 report
     FerroMetal.setStrain(0..1)                // external gate strain (rubber-band)
     FerroMetal.onSettled(fn)                  // fn(progress) when progress
                                               // reaches its target and rests
     FerroMetal.setWarmth(0..1)                // external heat floor (job run)
     FerroMetal.poke(x, y) / FerroMetal.state() / FerroMetal.destroy()
   opts: { stage, onReady, onFallback, onSettled, immediate, touchAction }
   Signals: stage classes 'metal-ready' / 'no-webgl', canvas events
   'ferro:metal-ready' / 'ferro:metal-fallback', canvas.dataset.state.

   Behaviour: droplet springs toward a nearby hand (lag + overshoot,
   volume-preserving stretch), neck snap spawns satellite droplets that fall,
   bounce once soft (restitution ~0.25) and re-merge. Pointer holds the light:
   the softbox drifts +-12deg with lag. Press-and-hold heats through the
   blackbody ramp, thinnest parts hottest; release cools edges-first.
   Poke = ripple ring in the heightfield + droplet kick + satellites.
   Touch: drag moves droplet (pan-y safe), tap pokes, no hold-heat.
   Reduced motion: one static frame; setProgress redraws a still.

   Performance: DPR cap 1.5 / 1.25, adaptive render scale, 3 height taps per
   pixel, early discard, pause offscreen/hidden, ~30fps idle breathing,
   full stop when the ingot is settled.
   ============================================================================ */
(function (global) {
  "use strict";

  var SCALE = 1.08; // stage-space half-height; must match shader p = uv * SCALE
  var GROUND_Y = -0.52;

  var VERT = [
    "attribute vec2 aPos;",
    "void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }"
  ].join("\n");

  var FRAG = [
    "precision mediump float;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform float uProgress;",
    "uniform float uHeat;",
    "uniform float uGateStrain;",
    "uniform float uGateRelease;",
    "uniform float uVelocity;",
    "uniform float uLiquid;",
    "uniform float uWobble;",
    "uniform vec2 uPointer;",
    "uniform float uPointerAmt;",
    "uniform vec2 uLight;",        /* lagged softbox offset, -1..1 */
    "uniform vec2 uDrop;",
    "uniform vec2 uDropVel;",
    "uniform float uDropR;",
    "uniform vec4 uRipple;",       /* xy centre, z age s, w amplitude */
    "uniform float uJobPattern;",  /* 0 invoices, 1 tickets, 2 report */
    "uniform vec4 uSats[6];",      /* satellite droplets: xy centre, z radius, w on */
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
    "float sdEllipse(vec2 p, vec2 r){",
    "  vec2 q = p/r;",
    "  return (length(q) - 1.0)*min(r.x, r.y);",
    "}",
    "/* the F stamp: hard groove walls, small corner radius — cast, not drawn */",
    "float sdF(vec2 p){",
    "  float stem = sdRoundBox(p - vec2(-0.30, 0.0), vec2(0.13, 0.52), 0.018);",
    "  float top  = sdRoundBox(p - vec2(0.02, 0.40), vec2(0.45, 0.12), 0.018);",
    "  float mid  = sdRoundBox(p - vec2(-0.05, 0.02), vec2(0.38, 0.11), 0.018);",
    "  return min(min(stem, top), mid);",
    "}",
    "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }",
    "float noise(vec2 p){",
    "  vec2 i = floor(p), f = fract(p);",
    "  f = f*f*(3.0 - 2.0*f);",
    "  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),",
    "             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);",
    "}",
    "/* progress -> beat coordinate 0..3, deep dwell at each catch-point */",
    "float beatT(float prog){",
    "  float t = clamp(prog, 0.0, 1.0)*3.0;",
    "  float seg = min(floor(t), 2.0);",
    "  float f = clamp(t - seg, 0.0, 1.0);",
    "  return seg + smoothstep(0.30, 0.85, f);",
    "}",
    "vec4 beatW(){", /* weights: pool, sheet, gate, ingot */
    "  float bt = beatT(uProgress);",
    "  return vec4(clamp(1.0-abs(bt),0.0,1.0), clamp(1.0-abs(bt-1.0),0.0,1.0),",
    "              clamp(1.0-abs(bt-2.0),0.0,1.0), clamp(bt-2.0,0.0,1.0));",
    "}",
    "float wobble(vec2 p, float amp){",
    "  return uWobble*amp*sin(uTime*1.15 + p.y*3.2)*sin(uTime*0.85 + p.x*2.5);",
    "}",
    "/* ---- shapes: every base rests on the ground line y = -0.52 ---- */",
    "float shapePool(vec2 p){",
    "  vec2 c = vec2(0.0, -0.21);",
    "  float ang = atan(p.y - c.y, p.x - c.x);",
    "  float irr = 1.0 + 0.020*sin(ang*3.0 + 1.7) + 0.012*sin(ang*5.0 - 0.6)",
    "                  + uWobble*0.006*sin(ang*3.0 + uTime*0.35);",
    "  float d = sdEllipse(p - c, vec2(0.84, 0.31)*irr);",
    "  return d + wobble(p, 0.004 + 0.016*uHeat + 0.024*abs(uVelocity));",
    "}",
    "float shapeSheet(vec2 p){",
    "  float d = sdRoundBox(p - vec2(0.0, -0.10), vec2(0.66, 0.42), 0.025);",
    "  return d + wobble(p, 0.0025 + 0.010*uHeat + 0.014*abs(uVelocity));",
    "}",
    "float shapeGate(vec2 p){",
    "  float frame = sdRoundBox(p, vec2(0.64, 0.52), 0.030);",
    "  frame = max(frame, -sdRoundBox(p, vec2(0.42, 0.33), 0.020));",
    "  frame = max(frame, -sdRoundBox(p - vec2(0.64, 0.0), vec2(0.20, 0.14), 0.02)); /* the gap */",
    "  float tremble = uWobble*(0.25 + uGateStrain);",
    "  vec2 dc = vec2(0.10 + 0.10*uGateStrain + 0.92*uGateRelease, 0.0);",
    "  dc += tremble*vec2(sin(uTime*21.0), cos(uTime*17.0))*0.006;",
    "  float drop = sdEllipse(p - dc, vec2(0.34, 0.30)*(1.0 - 0.35*uGateRelease));",
    "  vec2 bc = vec2(0.60 + 0.07*uGateStrain + 0.55*uGateRelease, 0.0);",
    "  float bulge = sdEllipse(p - bc,",
    "    vec2(0.12 + 0.06*uGateStrain, 0.115)*(1.0 - 0.45*uGateRelease));",
    "  float d = smin(frame, smin(drop, bulge, 0.06), 0.045);",
    "  return d + wobble(p, 0.002 + 0.008*uHeat);",
    "}",
    "float shapeIngot(vec2 p){",
    "  float t = clamp((p.y + 0.52)/0.84, 0.0, 1.0);",
    "  vec2 q = vec2(p.x*(1.0 + 0.34*t), p.y + 0.10); /* draft angle: wide base */",
    "  float d = sdRoundBox(q, vec2(0.68, 0.42), 0.035);",
    "  return d + wobble(p, 0.0008 + 0.010*uHeat);",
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
    "  if (sp > 0.02) { /* volume-preserving stretch along velocity */",
    "    vec2 dir = uDropVel/sp;",
    "    float along = dot(q, dir);",
    "    float perp = dot(q, vec2(-dir.y, dir.x));",
    "    float s = clamp(sp*0.18, 0.0, 0.5);",
    "    q -= dir*along*(s/(1.0 + s));",
    "    q += vec2(-dir.y, dir.x)*perp*s*0.38;",
    "  }",
    "  return length(q) - uDropR;",
    "}",
    "float scene(vec2 p){",
    "  p.x += uVelocity*0.09*p.y;            /* slosh shear */",
    "  p.y *= 1.0 - abs(uVelocity)*0.04;",
    "  float bt = beatT(uProgress);",
    "  float seg = min(floor(bt), 2.0);",
    "  float m = clamp(bt - seg, 0.0, 1.0);",
    "  float d = mix(shapeAt(seg, p), shapeAt(seg + 1.0, p), m);",
    "  d -= 0.055*sin(m*3.14159)*uLiquid;    /* gooey bulge mid-melt */",
    "  d -= 0.030*uHeat*uLiquid;             /* hot metal spreads */",
    "  if (uPointerAmt > 0.01) {",
    "    float pd = length(p - uPointer);",
    "    d -= 0.070*uPointerAmt*uLiquid*exp(-pd*pd*5.5); /* surface reaches */",
    "  }",
    "  d = smin(d, dropSDF(p), 0.040 + 0.12*uLiquid); /* surface-tension neck */",
    "  for (int i = 0; i < 6; i++) {",
    "    if (uSats[i].w > 0.5) d = smin(d, sdCircle(p - uSats[i].xy, uSats[i].z), 0.035);",
    "  }",
    "  return d;",
    "}",
    "/* sheet groove field per job pattern; returns groove depth 0..1 */",
    "float grooveField(vec2 p){",
    "  float mask = smoothstep(0.60, 0.54, abs(p.x))*smoothstep(0.36, 0.30, abs(p.y + 0.10));",
    "  float rows = abs(fract((p.y + 0.44)/0.115) - 0.5)*0.115;",
    "  float g = smoothstep(0.010, 0.003, rows);",
    "  if (uJobPattern > 0.5 && uJobPattern < 1.5) { /* tickets: three clusters */",
    "    float c1 = smoothstep(-0.56,-0.50,p.x)*smoothstep(-0.14,-0.20,p.x);",
    "    float c2 = smoothstep(-0.06,-0.00,p.x)*smoothstep(0.28,0.22,p.x);",
    "    float c3 = smoothstep(0.36,0.42,p.x)*smoothstep(0.58,0.52,p.x);",
    "    float off = c2*0.038 + c3*0.076;",
    "    float r2 = abs(fract((p.y + 0.44 + off)/0.115) - 0.5)*0.115;",
    "    g = smoothstep(0.010, 0.003, r2)*max(max(c1, c2), c3);",
    "  } else if (uJobPattern > 1.5) { /* report: rows left, raised bar block right */",
    "    g *= smoothstep(0.18, 0.10, p.x);",
    "  }",
    "  return g*mask;",
    "}",
    "float barBlock(vec2 p){ /* report chart block, raised */",
    "  if (uJobPattern < 1.5) return 0.0;",
    "  float b = sdRoundBox(p - vec2(0.39, -0.08), vec2(0.15, 0.25), 0.015);",
    "  float bars = smoothstep(0.012, 0.004, abs(fract((p.x - 0.27)/0.075) - 0.5)*0.075);",
    "  return smoothstep(0.01, -0.01, b)*(1.0 - bars*0.7);",
    "}",
    "/* heightfield over the SDF: meniscus / plate / bevel profile per beat */",
    "float heightAt(vec2 p, float d){",
    "  vec4 w = beatW();",
    "  float H  = w.x*0.15 + w.y*0.07 + w.z*0.09 + w.w*0.16;",
    "  float rimW = w.x*0.11 + w.y*0.045 + w.z*0.055 + w.w*0.16;",
    "  float dome = w.x*0.004 + w.y*0.008 + w.z*0.014;",
    "  float depth = max(-d, 0.0);",
    "  float x = clamp(depth/rimW, 0.0, 1.0);",
    "  float h = H*sqrt(max(1.0 - (1.0-x)*(1.0-x), 0.0)); /* quarter-circle meniscus */",
    "  h += dome*smoothstep(0.05, 0.60, depth);",
    "  h *= 1.0 - 0.25*uHeat*uLiquid; /* hotter = flatter, more liquid */",
    "  if (w.y > 0.01) {",
    "    h -= grooveField(p)*0.013*w.y*w.y;",
    "    h += barBlock(p)*0.034*w.y;",
    "    h += 0.010*sin(p.x*2.2 + 0.8)*w.y; /* slight plate warp bends reflections */",
    "  }",
    "  if (w.w > 0.01) {",
    "    float f = sdF((p - vec2(0.0, -0.06))*2.15)/2.15;",
    "    h -= smoothstep(0.010, -0.004, f)*0.022*w.w;         /* F stamp groove */",
    "    h -= smoothstep(0.013, 0.004, abs(p.y + 0.20))*0.016*w.w; /* parting line */",
    "  }",
    "  if (uRipple.w > 0.001) { /* poke ripple rings in the surface */",
    "    float rd = length(p - uRipple.xy);",
    "    h += uRipple.w*sin(rd*30.0 - uRipple.z*26.0)",
    "         *exp(-uRipple.z*3.0)*exp(-rd*1.9)*uLiquid;",
    "  }",
    "  return h;",
    "}",
    "/* procedural foundry studio: softbox, window strip, black flags, floor */",
    "vec3 studio(vec3 R, float rough){",
    "  vec3 col = mix(vec3(0.050, 0.035, 0.024), vec3(0.010, 0.009, 0.009),",
    "                 smoothstep(-0.7, 0.8, R.y));",
    "  col += vec3(0.060, 0.034, 0.017)*smoothstep(0.10, -0.70, R.y); /* floor bounce */",
    "  vec2 q = vec2((R.x + 0.18 - uLight.x*0.34)*0.52,",
    "                (R.y - 0.17 - uLight.y*0.22)*3.20); /* long softbox, upper left */",
    "  float sb = exp(-dot(q, q)*mix(3.4, 1.5, rough));",
    "  col += vec3(0.74, 0.69, 0.62)*sb*mix(1.0, 0.48, rough);",
    "  vec2 q2 = vec2((R.x - 0.80)*2.7, (R.y - 0.02)*0.80); /* dim window strip */",
    "  col += vec3(0.42, 0.40, 0.37)*exp(-dot(q2, q2)*mix(2.6, 1.3, rough))*0.45;",
    "  col += vec3(0.038, 0.036, 0.033)*smoothstep(0.30, 0.95, R.y); /* ceiling wash */",
    "  return col;",
    "}",
    "vec3 blackbody(float t){ /* 5-stop ramp, iron never goes blue-white */",
    "  t = clamp(t, 0.0, 1.0);",
    "  vec3 c = mix(vec3(0.165,0.031,0.020), vec3(0.659,0.141,0.031), smoothstep(0.0,0.30,t));",
    "  c = mix(c, vec3(1.0,0.416,0.063), smoothstep(0.30,0.55,t));",
    "  c = mix(c, vec3(1.0,0.710,0.271), smoothstep(0.55,0.80,t));",
    "  c = mix(c, vec3(1.0,0.957,0.863), smoothstep(0.80,1.0,t));",
    "  return c;",
    "}",
    "vec3 aces(vec3 x){",
    "  return clamp(x*(2.51*x + 0.03)/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0);",
    "}",
    "void main(){",
    "  vec2 uv = (gl_FragCoord.xy*2.0 - uRes)/min(uRes.x, uRes.y);",
    "  vec2 p = uv*" + SCALE.toFixed(2) + ";",
    "  float d = scene(p);",
    "  float aa = 2.2/min(uRes.x, uRes.y)*" + SCALE.toFixed(2) + ";",
    "  vec4 w = beatW();",
    "  float heatBase = clamp(uHeat + w.z*(0.04 + 0.11*uGateStrain)*(1.0 - 0.85*uGateRelease)",
    "                   + w.w*(1.0 - smoothstep(0.82, 1.0, uProgress))*0.42, 0.0, 1.15);",
    "  if (d > aa) { /* ground plane: light pool, contact shadow, reflection */",
    "    float groundY = " + GROUND_Y.toFixed(2) + ";",
    "    if (p.y > groundY + 0.03) discard;",
    "    float width = w.x*0.82 + w.y*0.68 + w.z*0.66 + w.w*0.70;",
    "    vec2 sp = vec2(p.x/width, (p.y - groundY + 0.025)/0.075);",
    "    float shadow = exp(-dot(sp, sp)*1.9)*0.62; /* tight, dark, under the base */",
    "    vec2 dp = vec2((p.x - uDrop.x)/0.16, (p.y - groundY + 0.02)/0.05);",
    "    shadow += exp(-dot(dp, dp)*1.6)*0.30*smoothstep(0.02, 0.12, uDropR);",
    "    vec2 lp = vec2((p.x + 0.12)/0.95, (p.y - groundY + 0.08)/0.30);",
    "    float pool = exp(-dot(lp, lp)*1.7)*smoothstep(groundY + 0.03, groundY - 0.05, p.y);",
    "    float streakX = p.x + 0.02*sin(p.y*22.0 + uTime*0.6*uWobble);",
    "    float refl = exp(-pow(streakX/width, 2.0)*2.2)",
    "               *exp(-max(groundY - p.y, 0.0)*3.4)*step(p.y, groundY);",
    "    vec3 floorCol = vec3(0.085, 0.068, 0.055)*pool;",
    "    vec3 reflCol = mix(vec3(0.30, 0.26, 0.21), blackbody(clamp(heatBase,0.0,1.0)),",
    "                       clamp(heatBase*0.85, 0.0, 0.85));",
    "    floorCol += reflCol*refl*0.20;",
    "    float alpha = clamp(pool*0.30 + refl*0.20, 0.0, 1.0);",
    "    floorCol = mix(floorCol, vec3(0.0), clamp(shadow, 0.0, 1.0));",
    "    alpha = max(alpha, clamp(shadow, 0.0, 1.0)*0.85);",
    "    alpha *= smoothstep(aa, aa*3.0, d);",
    "    if (alpha < 0.004) discard;",
    "    gl_FragColor = vec4(pow(aces(floorCol*1.15), vec3(0.88)), alpha);",
    "    return;",
    "  }",
    "  float alpha = smoothstep(aa, -aa, d);",
    "  /* normal from heightfield gradient (2 taps; 3 scene evals/pixel) */",
    "  float e = 0.014;",
    "  float h0 = heightAt(p, d);",
    "  float hx = heightAt(p + vec2(e, 0.0), scene(p + vec2(e, 0.0)));",
    "  float hy = heightAt(p + vec2(0.0, e), scene(p + vec2(0.0, e)));",
    "  vec3 n = normalize(vec3(-(hx - h0)/e*0.62, -(hy - h0)/e*0.62, 1.0));",
    "  vec3 V = vec3(0.0, 0.0, 1.0);",
    "  vec3 R = reflect(-V, n);",
    "  float rough = w.x*0.30 + w.y*0.52 + w.z*0.48 + w.w*0.68;",
    "  rough = clamp(rough - uHeat*0.18*uLiquid, 0.10, 0.85); /* heat polishes */",
    "  float cosT = clamp(dot(n, V), 0.0, 1.0);",
    "  float fres = 0.56 + 0.44*pow(1.0 - cosT, 5.0); /* Schlick, iron F0 */",
    "  vec3 env = studio(R, rough);",
    "  vec3 col = env*mix(0.30, 1.05, fres)*vec3(0.97, 0.95, 0.93);",
    "  /* a whisper of diffuse so cast faces never go dead black */",
    "  vec3 lightDir = normalize(vec3(-0.38 + uLight.x*0.3, 0.55 + uLight.y*0.2, 0.74));",
    "  col += vec3(0.070, 0.066, 0.060)*clamp(dot(n, lightDir), 0.0, 1.0)*(0.35 + rough);",
    "  /* softbox band across the pool flat top, as in the generated still */",
    "  col += vec3(0.16, 0.145, 0.12)*exp(-pow((p.y + 0.15)*5.5, 2.0))*w.x",
    "       *smoothstep(0.85, 0.25, abs(p.x));",
    "  /* cast texture: low frequency only, no scratchiness */",
    "  float n1 = noise(p*3.4);",
    "  col *= 0.96 + 0.075*n1;",
    "  /* fake self-reflection: body darkens under the hovering droplet */",
    "  vec2 dd = p - uDrop;",
    "  col *= 1.0 - 0.22*exp(-dot(dd, dd)*7.0)*smoothstep(0.03, 0.11, uDropR);",
    "  /* contact AO where the form meets the ground */",
    "  col *= 1.0 - 0.38*smoothstep(-0.30, -0.52, p.y)*smoothstep(0.10, 0.0, -d);",
    "  /* sheet grooves shade + lip; gap row carries the heat tint */",
    "  if (w.y > 0.01) {",
    "    float g = grooveField(p);",
    "    col *= 1.0 - g*w.y*w.y*0.30;",
    "    float lip = grooveField(p + vec2(0.0, -0.017));",
    "    col += vec3(0.055, 0.052, 0.048)*lip*w.y*(1.0 - g);",
    "    float gapRow = smoothstep(0.060, 0.022, abs(p.y + 0.045));",
    "    col = mix(col, vec3(0.30, 0.12, 0.05), gapRow*w.y*0.16);",
    "  }",
    "  /* ingot stamp + parting line shading */",
    "  if (w.w > 0.01) {",
    "    float f = sdF((p - vec2(0.0, -0.06))*2.15)/2.15;",
    "    float groove = smoothstep(0.010, -0.004, f);",
    "    col *= 1.0 - groove*w.w*0.32;",
    "    float fLip = sdF((p - vec2(0.0, -0.082))*2.15)/2.15;",
    "    col += vec3(0.13, 0.12, 0.105)*smoothstep(0.009, 0.002, abs(fLip))",
    "         *w.w*(1.0 - groove); /* one bright lip edge catches the light */",
    "    col *= 1.0 - smoothstep(0.013, 0.004, abs(p.y + 0.20))*w.w*0.30;",
    "  }",
    "  /* blackbody heat field: thinnest / contact / core-lagging, no halo */",
    "  float depth = max(-d, 0.0);",
    "  float thin = smoothstep(0.10, 0.0, depth);",
    "  float patch = noise(p*2.6 + 4.7);",
    "  vec2 gp = p - vec2(0.58, 0.0);",
    "  float gateContact = exp(-dot(gp, gp)*9.0)*w.z;",
    "  float stampHeat = 0.0;",
    "  if (w.w > 0.01) {",
    "    float f = sdF((p - vec2(0.0, -0.06))*2.15)/2.15;",
    "    stampHeat = smoothstep(0.02, -0.01, f)*w.w + smoothstep(-0.34, -0.52, p.y)*w.w*0.7;",
    "  }",
    "  float heatT = heatBase*(0.30 + 0.72*thin)*(0.72 + 0.50*patch)",
    "              + uGateStrain*gateContact*0.42*(1.0 - uGateRelease)",
    "              + heatBase*stampHeat*0.55;",
    "  heatT = clamp(heatT, 0.0, 1.12);",
    "  if (heatT > 0.02) {",
    "    vec3 bb = blackbody(heatT);",
    "    col = mix(col, bb*0.42, clamp(heatT*0.60, 0.0, 0.50));",
    "    col += bb*pow(clamp(heatT, 0.0, 1.0), 2.3)*0.52; /* T^4-ish value bloom */",
    "  }",
    "  col = pow(aces(col*1.05), vec3(0.90));",
    "  gl_FragColor = vec4(col, alpha);",
    "}"
  ].join("\n");

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  var inst = null; // single canvas per page, per plan
  var settledListeners = [];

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
    this.settled = true;
    this.velocity = 0;
    this.heat = 0;
    this.warmth = 0;
    this.holding = false;
    this.holdSince = 0;
    this.gateExplicit = false;
    this.gateHeld = true;
    this.gateStrain = 0;
    this.gateRelease = 0;
    this.strainExternal = 0;
    this.jobPattern = 0;
    this.pointer = { x: 0, y: 0, amt: 0, active: false, coarse: false, down: false, downAt: 0, downX: 0, downY: 0 };
    this.light = { x: 0, y: 0 }; /* lagged softbox position */
    this.drop = { x: 0.04, y: -0.10, vx: 0, vy: 0, r: 0.08, tx: 0.04, ty: -0.10 };
    this.sats = []; /* satellite droplets {x,y,vx,vy,r,age} */
    this.satCooldown = 0;
    this.releaseFired = false;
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

  Metal.prototype.fireSettled = function () {
    var p = this.progressTarget;
    if (this.opts.onSettled) { try { this.opts.onSettled(p); } catch (e) {} }
    settledListeners.slice().forEach(function (fn) { try { fn(p); } catch (e) {} });
    try {
      this.canvas.dispatchEvent(new CustomEvent("ferro:metal-settled", { detail: { progress: p } }));
    } catch (e) { /* older engines */ }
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
      "uVelocity", "uLiquid", "uWobble", "uPointer", "uPointerAmt", "uLight",
      "uDrop", "uDropVel", "uDropR", "uRipple", "uJobPattern", "uSats"];
    for (var i = 0; i < names.length; i++) {
      this.u[names[i]] = gl.getUniformLocation(prog, names[i] === "uSats" ? "uSats[0]" : names[i]);
    }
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
      if (coarse && !self.pointer.down) return;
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

  Metal.prototype.spawnSat = function (x, y, vx, vy, r) {
    if (this.sats.length >= 6) this.sats.shift();
    this.sats.push({ x: x, y: y, vx: vx, vy: vy, r: r, age: 0 });
  };

  Metal.prototype.poke = function (x, y) {
    this.ripple.x = x; this.ripple.y = y; this.ripple.age = 0; this.ripple.amp = 0.035;
    var dx = this.drop.x - x, dy = this.drop.y - y;
    var len = Math.hypot(dx, dy) || 1;
    this.drop.vx += (dx / len) * 1.7;
    this.drop.vy += (dy / len) * 1.7 + 0.55;
    /* two satellites kicked off the surface, liquid not rubber */
    this.spawnSat(x, y + 0.05, (dx / len) * 0.9 + 0.25, 1.15, 0.032);
    this.spawnSat(x + 0.06, y + 0.02, (dx / len) * 0.6 - 0.35, 0.85, 0.024);
    this.kick();
  };

  Metal.prototype.gateWeight = function () {
    var t = clamp(this.progress, 0, 1) * 3;
    var seg = Math.min(Math.floor(t), 2);
    var f = clamp(t - seg, 0, 1);
    var s = f <= 0.30 ? 0 : (f >= 0.85 ? 1 : (function (x) { x = (x - 0.30) / 0.55; return x * x * (3 - 2 * x); })(f));
    var bt = seg + s;
    return clamp(1 - Math.abs(bt - 2), 0, 1);
  };

  Metal.prototype.step = function (dt, now) {
    var prevProgress = this.progress;
    var k = 1 - Math.exp(-dt * 14); /* mass: arrives a beat late, settles */
    this.progress += (this.progressTarget - this.progress) * k;
    if (Math.abs(this.progressTarget - this.progress) < 0.0006) {
      this.progress = this.progressTarget;
      if (!this.settled) { this.settled = true; this.fireSettled(); }
    }
    var derivedVel = dt > 0 ? clamp((this.progress - prevProgress) / dt * 0.55, -1, 1) : 0;
    if (Math.abs(derivedVel) > Math.abs(this.velocity)) this.velocity = derivedVel;
    this.velocity *= Math.exp(-dt * 4.6);
    if (Math.abs(this.velocity) < 0.001) this.velocity = 0;

    var heatTarget = this.warmth;
    if (this.holding && now - this.holdSince > 160) heatTarget = 1;
    if (this.pointer.coarse) heatTarget = Math.max(heatTarget, Math.abs(this.velocity) * this.gateWeight() * 0.45);
    var rate = heatTarget > this.heat ? dt / 1.15 : dt / 2.4; /* cooling lags */
    this.heat += clamp(heatTarget - this.heat, -rate, rate);
    this.heat = clamp(this.heat, 0, 1);

    var gw = this.gateWeight();
    if (gw < 0.04 && this.gateExplicit && Math.abs(this.progressTarget - 2 / 3) > 0.2) {
      this.gateExplicit = false;
      this.gateHeld = true;
      this.gateRelease = 0;
      this.releaseFired = false;
    }
    var strainTarget = this.gateExplicit ? (this.gateHeld ? 1 : 0) : gw * 0.55;
    strainTarget = Math.max(strainTarget, this.strainExternal * gw);
    this.gateStrain += (strainTarget - this.gateStrain) * (1 - Math.exp(-dt * 5));
    var releaseTarget = (this.gateExplicit && !this.gateHeld) ? 1 : 0;
    this.gateRelease += clamp(releaseTarget - this.gateRelease, -dt / 0.65, dt / 0.9);
    this.gateRelease = clamp(this.gateRelease, 0, 1);
    if (!this.releaseFired && this.gateRelease > 0.45 && gw > 0.3) {
      this.releaseFired = true; /* squeeze-through snap sheds satellites */
      this.spawnSat(0.72, 0.10, 0.85, 0.55, 0.034);
      this.spawnSat(0.68, -0.08, 0.65, -0.15, 0.026);
      this.spawnSat(0.78, 0.02, 1.05, 0.25, 0.020);
    }
    if (this.gateHeld) this.releaseFired = false;

    var amtTarget = this.pointer.active ? 1 : 0;
    this.pointer.amt += (amtTarget - this.pointer.amt) * (1 - Math.exp(-dt * 7));

    /* the visitor holds the light: softbox drifts with lag, never snaps */
    var lx = this.pointer.active ? clamp(this.pointer.x, -1, 1) : 0;
    var ly = this.pointer.active ? clamp(this.pointer.y, -1, 1) : 0;
    var lk = 1 - Math.exp(-dt * 3.2);
    this.light.x += (lx - this.light.x) * lk;
    this.light.y += (ly - this.light.y) * lk;

    this.introT += dt;
    var drop = this.drop;
    var targetR = 0.125;
    if (!this.interacted && this.introT < 2.0 && this.progressTarget < 0.15) {
      var reach = Math.sin(Math.min(this.introT / 2.0, 1) * Math.PI);
      drop.tx = reach * 0.42;
      drop.ty = -0.10 + reach * 0.30;
      targetR = 0.07 + reach * 0.05;
    } else if (this.pointer.active) {
      var pDist = Math.hypot(this.pointer.x, this.pointer.y + 0.10);
      if (pDist < 1.12) {
        var clampR = Math.min(pDist, 0.95) / (pDist || 1);
        drop.tx = this.pointer.x * clampR;
        drop.ty = (this.pointer.y + 0.10) * clampR - 0.10;
      } else {
        drop.tx = 0.0; drop.ty = -0.10;
        targetR = 0.035;
      }
    } else {
      drop.tx = 0.0; drop.ty = -0.10;
      targetR = 0.035;
    }
    var ingotW = clamp(clamp(this.progress, 0, 1) * 3 - 2, 0, 1);
    targetR *= 1 - ingotW * 0.45 * (1 - this.heat);
    drop.r += (targetR - drop.r) * (1 - Math.exp(-dt * 6));

    /* spring with overshoot — leading edge stiff, trailing edge lazy */
    var prevDropDist = Math.hypot(drop.x, drop.y + 0.10);
    var stiffness = 54, damping = 9.4;
    drop.vx += ((drop.tx - drop.x) * stiffness - drop.vx * damping) * dt;
    drop.vy += ((drop.ty - drop.y) * stiffness - drop.vy * damping) * dt;
    drop.x += drop.vx * dt;
    drop.y += drop.vy * dt;

    /* neck snap: pulled fast away from the body, the neck sheds satellites */
    this.satCooldown -= dt;
    var dropDist = Math.hypot(drop.x, drop.y + 0.10);
    var dropSpeed = Math.hypot(drop.vx, drop.vy);
    if (this.satCooldown <= 0 && dropDist > 0.72 && dropDist > prevDropDist &&
        dropSpeed > 1.15 && this.progressTarget < 0.4) {
      this.satCooldown = 0.9;
      var mx = drop.x * 0.72, my = -0.10 + (drop.y + 0.10) * 0.72;
      this.spawnSat(mx, my, drop.vx * 0.35, drop.vy * 0.35 + 0.3, 0.030);
      this.spawnSat(mx * 0.9, my - 0.05, drop.vx * 0.2, drop.vy * 0.2, 0.022);
    }

    /* satellites: gravity, one soft bounce on the ground, then re-merge */
    for (var i = this.sats.length - 1; i >= 0; i--) {
      var s = this.sats[i];
      s.age += dt;
      s.vy -= 3.4 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      var floorY = GROUND_Y + s.r * 0.55;
      if (s.y < floorY && s.vy < 0) {
        s.y = floorY;
        s.vy = -s.vy * 0.25; /* liquid, not rubber */
        s.vx *= 0.55;
        if (Math.abs(s.vy) < 0.22) s.vy = 0;
      }
      var homeDist = Math.hypot(s.x, s.y + 0.10);
      if (s.age > 1.6) s.r -= dt * 0.05; /* drawn back into the pool */
      if (s.r < 0.008 || (homeDist < 0.55 && s.age > 0.8) || s.age > 3.2) {
        this.sats.splice(i, 1);
      }
    }

    this.ripple.age += dt;
    if (this.ripple.age > 1.2) this.ripple.amp = 0;
  };

  Metal.prototype.isActive = function () {
    var dropSpeed = Math.hypot(this.drop.vx, this.drop.vy);
    var dropDist = Math.hypot(this.drop.tx - this.drop.x, this.drop.ty - this.drop.y);
    return this.pointer.active || this.pointer.amt > 0.02 || this.heat > 0.01 || this.holding ||
      Math.abs(this.velocity) > 0.01 ||
      Math.abs(this.progressTarget - this.progress) > 0.0006 ||
      dropSpeed > 0.03 || dropDist > 0.02 || this.sats.length > 0 ||
      Math.abs(this.light.x) > 0.01 || Math.abs(this.light.y) > 0.01 ||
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
    gl.uniform1f(u.uGateStrain, staticFrame ? 0.55 : this.gateStrain);
    gl.uniform1f(u.uGateRelease, this.gateRelease);
    gl.uniform1f(u.uVelocity, staticFrame ? 0 : this.velocity);
    gl.uniform1f(u.uLiquid, liquid);
    gl.uniform1f(u.uWobble, staticFrame ? 0 : 1);
    gl.uniform2f(u.uPointer, this.pointer.x, this.pointer.y);
    gl.uniform1f(u.uPointerAmt, staticFrame ? 0 : this.pointer.amt);
    gl.uniform2f(u.uLight, staticFrame ? 0 : this.light.x, staticFrame ? 0 : this.light.y);
    gl.uniform2f(u.uDrop, this.drop.x, this.drop.y);
    gl.uniform2f(u.uDropVel, staticFrame ? 0 : this.drop.vx, staticFrame ? 0 : this.drop.vy);
    gl.uniform1f(u.uDropR, this.drop.r);
    gl.uniform4f(u.uRipple, this.ripple.x, this.ripple.y, this.ripple.age, staticFrame ? 0 : this.ripple.amp);
    gl.uniform1f(u.uJobPattern, this.jobPattern);
    var satData = new Float32Array(24);
    if (!staticFrame) {
      for (var i = 0; i < Math.min(this.sats.length, 6); i++) {
        satData[i * 4] = this.sats[i].x;
        satData[i * 4 + 1] = this.sats[i].y;
        satData[i * 4 + 2] = this.sats[i].r;
        satData[i * 4 + 3] = 1;
      }
    }
    if (u.uSats) gl.uniform4fv(u.uSats, satData);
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
    if (!this.visible || document.hidden) return;
    var dtMs = this.lastNow ? now - this.lastNow : 16.7;
    this.lastNow = now;
    var dt = clamp(dtMs / 1000, 0.001, 0.30);
    var active = this.isActive();
    var ingotSettled = this.progress > 0.985 && !active;
    if (ingotSettled) { this.draw(now, false); return; }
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
        if (opts.onSettled) inst.opts.onSettled = opts.onSettled;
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
      if (Math.abs(target - inst.progressTarget) > 0.0006) inst.settled = false;
      inst.progressTarget = target;
      if (inst.reduced) {
        inst.progress = target;
        inst.draw(performance.now(), true);
        if (!inst.settled) { inst.settled = true; inst.fireSettled(); }
        return;
      }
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
    setJobPattern: function (n) {
      if (!inst || inst.destroyed) return;
      var next = clamp(Math.round(Number(n) || 0), 0, 2);
      if (next === inst.jobPattern) return;
      inst.jobPattern = next;
      if (inst.reduced) inst.draw(performance.now(), true);
      else inst.kick();
    },
    setStrain: function (v) {
      if (!inst || inst.destroyed || inst.reduced) return;
      inst.strainExternal = clamp(Number(v) || 0, 0, 1);
      inst.kick();
    },
    onSettled: function (fn) {
      if (typeof fn !== "function") return function () {};
      settledListeners.push(fn);
      return function () {
        var i = settledListeners.indexOf(fn);
        if (i >= 0) settledListeners.splice(i, 1);
      };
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
        settled: inst.settled, jobPattern: inst.jobPattern,
        velocity: inst.velocity, heat: inst.heat,
        gateStrain: inst.gateStrain, gateRelease: inst.gateRelease,
        satellites: inst.sats.length,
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
