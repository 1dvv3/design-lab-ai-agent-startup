/* Ferro: fictional demo site. Vanilla JS, no dependencies. */
(function () {
  "use strict";
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- theme switcher ---------- */
  var THEMES = ["glass", "trust", "neon", "swiss"];
  var select = $("#skin-select");
  function currentTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    return THEMES.indexOf(t) >= 0 ? t : "glass";
  }
  if (select) {
    select.value = currentTheme();
    select.addEventListener("change", function () {
      document.documentElement.setAttribute("data-theme", select.value);
      try { localStorage.setItem("ferro-skin", select.value); } catch (e) { /* private mode */ }
      document.dispatchEvent(new CustomEvent("ferro:theme", { detail: select.value }));
    });
  }

  /* ---------- mobile menu ---------- */
  var menuBtn = $("#menu-btn"), nav = $("#main-nav");
  if (menuBtn && nav) {
    menuBtn.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.textContent = open ? "Close" : "Menu";
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "Menu";
        menuBtn.focus();
      }
    });
  }

  /* ---------- reveals ---------- */
  var revealEls = $$(".reveal");
  if ("IntersectionObserver" in window && !reduced) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- typed terminal line ---------- */
  var typed = $("#typed-cmd");
  if (typed) {
    var full = typed.getAttribute("data-cmd") || "";
    if (reduced) {
      typed.textContent = full;
    } else {
      typed.textContent = "";
      var i = 0;
      var tick = function () {
        i += 1;
        typed.textContent = full.slice(0, i);
        if (i < full.length) setTimeout(tick, 34 + (full[i - 1] === " " ? 90 : 0));
      };
      setTimeout(tick, 650);
    }
  }

  /* ---------- liquid-metal SDF shader ---------- */
  var canvas = $("#metal");
  var stage = $("#stage");
  var shapeLabel = $("#shape-name");
  var SHAPE_NAMES = ["a disc", "a rounded square", "the letter F", "a ring", "a play mark"];
  var PALETTES = {
    glass: { deep: [0.10, 0.12, 0.15], mid: [0.55, 0.62, 0.70], hi: [1.0, 1.0, 1.0], edge: [0.49, 0.85, 0.76] },
    trust: { deep: [0.06, 0.16, 0.29], mid: [0.35, 0.55, 0.78], hi: [1.0, 1.0, 1.0], edge: [0.11, 0.37, 0.76] },
    swiss: { deep: [0.07, 0.07, 0.07], mid: [0.45, 0.45, 0.44], hi: [1.0, 0.99, 0.97], edge: [0.85, 0.0, 0.11] },
    neon:  { deep: [0.16, 0.03, 0.28], mid: [0.13, 0.90, 1.0], hi: [1.0, 1.0, 1.0], edge: [1.0, 0.18, 0.53] }
  };

  var VERT = [
    "attribute vec2 aPos;",
    "void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }"
  ].join("\n");

  var FRAG = [
    "precision mediump float;",
    "uniform vec2 uRes;",
    "uniform float uTime;",
    "uniform vec2 uPointer;",
    "uniform vec3 uDeep; uniform vec3 uMid; uniform vec3 uHi; uniform vec3 uEdge;",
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
    "float sdTri(vec2 p, float r){",
    "  const float k = 1.7320508;",
    "  p.x = abs(p.x);",
    "  p.y = p.y + r*0.5;",
    "  if (p.x + k*p.y > 0.0) p = vec2(p.x - k*p.y, -k*p.x - p.y) * 0.5;",
    "  p.x -= clamp(p.x, -2.0*r, 0.0);",
    "  return -length(p) * sign(p.y);",
    "}",
    "float sdF(vec2 p){",
    "  float stem = sdRoundBox(p - vec2(-0.30, 0.0), vec2(0.13, 0.52), 0.05);",
    "  float top  = sdRoundBox(p - vec2(0.02, 0.40), vec2(0.45, 0.12), 0.05);",
    "  float mid  = sdRoundBox(p - vec2(-0.05, 0.02), vec2(0.38, 0.11), 0.05);",
    "  return smin(smin(stem, top, 0.10), mid, 0.10);",
    "}",
    "float shapeAt(float idx, vec2 p){",
    "  float wob = 0.018 * sin(uTime*1.4 + p.y*4.0) * sin(uTime*1.1 + p.x*3.0);",
    "  if (idx < 0.5) return sdCircle(p, 0.56) + wob;",
    "  if (idx < 1.5) return sdRoundBox(p, vec2(0.50, 0.50), 0.20) + wob;",
    "  if (idx < 2.5) return sdF(p) + wob*0.6;",
    "  if (idx < 3.5) return sdRing(p, 0.44, 0.16) + wob;",
    "  vec2 q = p - vec2(0.06, 0.0);",
    "  q = mat2(0.0, -1.0, 1.0, 0.0) * q;",
    "  return sdTri(q, 0.52) + wob*0.7;",
    "}",
    "float scene(vec2 p){",
    "  float cycle = 3.4;",
    "  float t = mod(uTime, cycle * 5.0);",
    "  float idx = floor(t / cycle);",
    "  float local = t - idx * cycle;",
    "  float m = smoothstep(cycle - 1.5, cycle, local);",
    "  float next = mod(idx + 1.0, 5.0);",
    "  float a = shapeAt(idx, p);",
    "  float b = shapeAt(next, p);",
    "  float d = mix(a, b, m);",
    "  d -= 0.10 * sin(m * 3.14159);",  /* gooey bulge mid-melt, exact shapes at rest */
    "  return d;",
    "}",
    "void main(){",
    "  vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / min(uRes.x, uRes.y);",
    "  vec2 p = uv * 1.12;",
    "  p += uPointer * 0.05;",
    "  float d = scene(p);",
    "  float aa = 2.5 / min(uRes.x, uRes.y);",
    "  float alpha = smoothstep(aa, -aa, d);",
    "  if (alpha < 0.003) discard;",
    "  float e = 0.012;",
    "  float gx = scene(p + vec2(e, 0.0)) - scene(p - vec2(e, 0.0));",
    "  float gy = scene(p + vec2(0.0, e)) - scene(p - vec2(0.0, e));",
    "  vec3 n = normalize(vec3(gx, gy, 0.55));",
    "  float env = 0.5 + 0.5 * sin((n.y * 2.6 + p.y * 1.8 + uTime * 0.22) * 3.14159);",
    "  env = pow(env, 1.6);",
    "  vec3 col = mix(uDeep, uMid, env);",
    "  col = mix(col, uHi, pow(max(0.0, n.z), 6.0) * (0.35 + 0.65 * env));",
    "  float spec = pow(max(0.0, dot(n, normalize(vec3(-0.45, 0.75, 0.8)))), 42.0);",
    "  col += uHi * spec * 0.9;",
    "  float rim = smoothstep(0.10, 0.0, abs(d));",
    "  col = mix(col, uEdge, rim * 0.38);",
    "  float shade = smoothstep(0.9, -0.7, p.y) * 0.18;",
    "  col *= 1.0 - shade;",
    "  gl_FragColor = vec4(col, alpha);",
    "}"
  ].join("\n");

  function initShader() {
    if (!canvas || !stage) return;
    var gl = null;
    try {
      gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" }) ||
           canvas.getContext("experimental-webgl", { alpha: true });
    } catch (e) { gl = null; }
    if (!gl) { stage.classList.add("no-webgl"); if (shapeLabel) shapeLabel.textContent = "the letter F (static)"; return; }

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (window.console) console.warn("Ferro shader:", gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) { stage.classList.add("no-webgl"); return; }
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { stage.classList.add("no-webgl"); return; }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    var u = {};
    ["uRes", "uTime", "uPointer", "uDeep", "uMid", "uHi", "uEdge"].forEach(function (name) {
      u[name] = gl.getUniformLocation(prog, name);
    });

    function setPalette() {
      var pal = PALETTES[currentTheme()] || PALETTES.glass;
      gl.uniform3fv(u.uDeep, pal.deep);
      gl.uniform3fv(u.uMid, pal.mid);
      gl.uniform3fv(u.uHi, pal.hi);
      gl.uniform3fv(u.uEdge, pal.edge);
    }
    setPalette();
    document.addEventListener("ferro:theme", function () { setPalette(); draw(performance.now()); });

    var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    stage.addEventListener("pointermove", function (e) {
      var r = stage.getBoundingClientRect();
      pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      pointer.ty = -((e.clientY - r.top) / r.height - 0.5) * 2;
    });
    stage.addEventListener("pointerleave", function () { pointer.tx = 0; pointer.ty = 0; });

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var w = Math.max(2, Math.round(canvas.clientWidth * dpr));
      var h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }
    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { resize(); draw(performance.now()); }, 120);
    });

    var start = performance.now();
    var STATIC_T = 2 * 3.4 + 1.2; /* resting frame: the letter F, settled */
    function draw(now) {
      resize();
      var t = reduced ? STATIC_T : (now - start) / 1000;
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform1f(u.uTime, t);
      gl.uniform2f(u.uPointer, reduced ? 0 : pointer.x, reduced ? 0 : pointer.y);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (shapeLabel) {
        var idx = Math.floor((t % (3.4 * 5)) / 3.4);
        var name = SHAPE_NAMES[idx];
        if (shapeLabel.textContent !== name) shapeLabel.textContent = name;
      }
    }

    if (reduced) { draw(performance.now()); return; }

    var running = true, visible = true, raf = null;
    function loop(now) {
      if (!running || !visible) { raf = null; return; }
      draw(now);
      raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf && running && visible) raf = requestAnimationFrame(loop); }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        kick();
      }, { threshold: 0.02 }).observe(stage);
    }
    document.addEventListener("visibilitychange", function () {
      running = !document.hidden;
      kick();
    });
    canvas.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      stage.classList.add("no-webgl");
    });
    kick();
  }
  if (canvas) {
    if ("requestIdleCallback" in window) requestIdleCallback(initShader, { timeout: 1200 });
    else setTimeout(initShader, 60);
  }

  /* ---------- capability tabs ---------- */
  var capRows = $$(".cap-row");
  capRows.forEach(function (row) {
    row.addEventListener("click", function () { selectCap(row); });
    row.addEventListener("keydown", function (e) {
      var idx = capRows.indexOf(row);
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault(); var n = capRows[(idx + 1) % capRows.length]; n.focus(); selectCap(n);
      }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault(); var p = capRows[(idx - 1 + capRows.length) % capRows.length]; p.focus(); selectCap(p);
      }
    });
  });
  function selectCap(row) {
    capRows.forEach(function (r) { r.setAttribute("aria-selected", String(r === row)); });
    $$(".cap-panel").forEach(function (panel) {
      panel.classList.toggle("active", panel.id === row.getAttribute("aria-controls"));
    });
  }

  /* ---------- FAQ accordion ---------- */
  $$(".faq-item").forEach(function (item) {
    var btn = $(".faq-q", item);
    btn.addEventListener("click", function () {
      var open = item.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(open));
    });
  });

  /* ---------- pricing toggle ---------- */
  var billBtns = $$("[data-billing]");
  if (billBtns.length) {
    var setBilling = function (mode) {
      billBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-billing") === mode)); });
      $$("[data-monthly]").forEach(function (el) {
        el.textContent = mode === "annual" ? el.getAttribute("data-annual") : el.getAttribute("data-monthly");
      });
      $$("[data-note-monthly]").forEach(function (el) {
        el.textContent = mode === "annual" ? el.getAttribute("data-note-annual") : el.getAttribute("data-note-monthly");
      });
    };
    billBtns.forEach(function (b) {
      b.addEventListener("click", function () { setBilling(b.getAttribute("data-billing")); });
    });
    setBilling("monthly");
  }

  /* ---------- chat demo ---------- */
  var chat = $("#chat");
  if (chat) initChat();

  function initChat() {
    var statePill = $("#demo-state");
    var stateText = $("#demo-state-text");
    var live = $("#demo-live");
    var runBtn = $("#demo-run");
    var stopBtn = $("#demo-stop");
    var form = $("#composer-form");
    var input = $("#composer-input");
    var chips = $$(".chip[data-scenario]");
    var runId = 0;
    var busy = false;

    var SCENARIOS = {
      invoice: [
        { type: "user", text: "Check last week's supplier invoices against purchase orders. Flag anything over $500 that does not match." },
        { type: "think", label: "Reading the request, picking tools", ms: 1100 },
        { type: "tool", name: "invoices.list", args: "{\n  \"range\": \"2026-12-21..2026-12-27\",\n  \"status\": \"unpaid\"\n}", result: "14 invoices returned. Total $18,240.60.", ms: 1300 },
        { type: "tool", name: "orders.match", args: "{\n  \"tolerance\": 0.01,\n  \"flag_over\": 500\n}", result: "11 matched. 2 matched within tolerance. 1 mismatch: INV-2291.", ms: 1500 },
        { type: "agent", text: "Done. Thirteen of fourteen invoices match their purchase orders. One needs your eye: INV-2291 from Corvid Packaging bills $1,140 for 400 cartons, but PO-881 covers 320 cartons at the same unit price. The gap is $228. I have left it unpaid and drafted a query to the supplier. Nothing was sent." },
        { type: "approval", title: "Approval needed", text: "Send the draft query to Corvid Packaging about INV-2291, and hold payment until they reply?", yes: "Approve and send", no: "Keep as draft",
          onYes: "Sent. Payment on INV-2291 is held. I will check for a reply each morning and tell you when one lands.",
          onNo: "Kept as a draft in your outbox folder. INV-2291 stays unpaid and flagged." }
      ],
      ticket: [
        { type: "user", text: "Triage the support inbox. Anything about billing goes to Priya, outages come to me straight away." },
        { type: "think", label: "Sorting by topic and urgency", ms: 1000 },
        { type: "tool", name: "inbox.scan", args: "{\n  \"folder\": \"support\",\n  \"unread_only\": true\n}", result: "23 unread. 6 billing, 2 outage reports, 15 general.", ms: 1400 },
        { type: "tool", name: "tickets.route", args: "{\n  \"billing\": \"priya\",\n  \"outage\": \"owner\",\n  \"general\": \"queue\"\n}", result: "Routed 23 tickets. Draft replies written for 15 general tickets.", ms: 1300 },
        { type: "agent", text: "Triage complete. Six billing tickets are with Priya, with account history attached. Two outage reports are in your inbox now: both mention the export job timing out, and both came from the same workspace, so it looks like one incident. Fifteen general tickets have draft replies waiting for a human to press send." }
      ],
      report: [
        { type: "user", text: "Build the Monday ops report: orders shipped, refunds, and the three slowest suppliers." },
        { type: "think", label: "Planning the queries", ms: 900 },
        { type: "tool", name: "warehouse.query", args: "{\n  \"table\": \"shipments\",\n  \"window\": \"7d\"\n}", result: "1,284 orders shipped. Median dispatch 1.9 days.", ms: 1200 },
        { type: "tool", name: "warehouse.query", args: "{\n  \"table\": \"refunds\",\n  \"window\": \"7d\"\n}", result: "31 refunds, $2,406 total. Top reason: damaged in transit.", ms: 1200 },
        { type: "tool", name: "suppliers.rank", args: "{\n  \"by\": \"lead_time_days\",\n  \"limit\": 3\n}", result: "Slowest: Halloway Print 9.4d, Corvid Packaging 7.1d, North Pier 6.8d.", ms: 1100 },
        { type: "agent", text: "Report ready. Orders shipped: 1,284, up from 1,190 the week before. Refunds: 31 totalling $2,406, with damaged-in-transit the top reason for the third week running. Slowest suppliers by lead time: Halloway Print at 9.4 days, Corvid Packaging at 7.1, North Pier at 6.8. The full report is in your drive as ops-report-2026-12-28, with the queries attached so anyone can check the numbers." }
      ],
      failure: [
        { type: "user", text: "Sync the stock counts from the warehouse system into the shop." },
        { type: "think", label: "Checking the connection", ms: 900 },
        { type: "tool", name: "warehouse.stock", args: "{\n  \"location\": \"main\",\n  \"format\": \"delta\"\n}", result: "Request timed out after 30s. No counts changed.", ms: 1600, fail: true },
        { type: "error", title: "The warehouse system did not answer.",
          text: "Ferro retried twice, then stopped. Stock counts in the shop are unchanged, so nothing is half-synced. This usually clears on its own. You can retry now, or leave it and Ferro will try again at the next scheduled run.",
          retry: "failure-retry" }
      ],
      "failure-retry": [
        { type: "think", label: "Retrying the stock sync", ms: 800 },
        { type: "tool", name: "warehouse.stock", args: "{\n  \"location\": \"main\",\n  \"format\": \"delta\"\n}", result: "412 SKUs checked. 37 counts updated.", ms: 1300 },
        { type: "agent", text: "Sync complete. 412 SKUs checked, 37 counts updated in the shop. The largest change was carton tape, down 64 units after the weekend orders. No counts went negative, and the change log is attached to the run." }
      ]
    };

    function setState(state, label) {
      statePill.setAttribute("data-state", state);
      stateText.textContent = label;
    }
    function scrollChat() { chat.scrollTop = chat.scrollHeight; }
    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    function addMsg(who, text) {
      var wrap = el("div", "msg " + (who === "You" ? "user" : "agent"));
      wrap.appendChild(el("div", "who", who));
      var bubble = el("div", "bubble", text || "");
      wrap.appendChild(bubble);
      chat.appendChild(wrap);
      scrollChat();
      return bubble;
    }
    function wait(ms, id) {
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(id === runId); }, reduced ? Math.min(ms, 60) : ms);
      });
    }
    function streamInto(bubble, text, id) {
      return new Promise(function (resolve) {
        if (reduced) { bubble.textContent = text; scrollChat(); resolve(id === runId); return; }
        var words = text.split(" ");
        var idx = 0;
        var caret = el("span", "stream-caret");
        caret.setAttribute("aria-hidden", "true");
        var step = function () {
          if (id !== runId) { caret.remove(); resolve(false); return; }
          idx += 1;
          bubble.textContent = words.slice(0, idx).join(" ");
          bubble.appendChild(caret);
          scrollChat();
          if (idx >= words.length) { caret.remove(); resolve(true); return; }
          var last = words[idx - 1];
          var delay = /[.!?]$/.test(last) ? 190 : (/,$/.test(last) ? 95 : 34);
          setTimeout(step, delay);
        };
        step();
      });
    }
    function addThinking(label) {
      var wrap = el("div", "msg agent");
      wrap.appendChild(el("div", "who", "Ferro"));
      var t = el("div", "thinking");
      t.appendChild(el("span", "tdot")); t.appendChild(el("span", "tdot")); t.appendChild(el("span", "tdot"));
      t.appendChild(el("span", null, label));
      wrap.appendChild(t);
      chat.appendChild(wrap);
      scrollChat();
      return wrap;
    }
    function addTool(step) {
      var card = el("div", "tool-card");
      var head = el("div", "tool-head");
      head.appendChild(el("span", null, "tool · " + step.name));
      var status = el("span", "tstatus running", "running");
      head.appendChild(status);
      card.appendChild(head);
      card.appendChild(el("div", "tool-body", step.args));
      chat.appendChild(card);
      requestAnimationFrame(function () { card.classList.add("in"); });
      scrollChat();
      return { card: card, status: status };
    }
    function finishTool(tool, step) {
      tool.status.textContent = step.fail ? "failed" : "done";
      tool.status.className = "tstatus " + (step.fail ? "failed" : "done");
      tool.card.appendChild(el("div", "tool-result", step.result));
      scrollChat();
    }
    function addApproval(step, id) {
      return new Promise(function (resolve) {
        var card = el("div", "approval");
        card.appendChild(el("strong", null, step.title));
        card.appendChild(el("p", null, step.text));
        var row = el("div", "row");
        var yes = el("button", "btn btn-primary", step.yes);
        var no = el("button", "btn btn-quiet", step.no);
        yes.type = "button"; no.type = "button";
        row.appendChild(yes); row.appendChild(no);
        card.appendChild(row);
        chat.appendChild(card);
        scrollChat();
        setState("idle", "Waiting for you");
        yes.focus({ preventScroll: true });
        function choose(text) {
          yes.disabled = true; no.disabled = true;
          if (id !== runId) { resolve(false); return; }
          setState("answer", "Answered");
          var bubble = addMsg("Ferro", "");
          streamInto(bubble, text, id).then(function (ok) { resolve(ok); });
        }
        yes.addEventListener("click", function () { choose(step.onYes); });
        no.addEventListener("click", function () { choose(step.onNo); });
      });
    }
    function addError(step, id) {
      var card = el("div", "error-card");
      card.setAttribute("role", "alert");
      card.appendChild(el("strong", null, step.title));
      card.appendChild(el("p", null, step.text));
      var retry = el("button", "btn btn-quiet", "Retry the sync");
      retry.type = "button";
      retry.addEventListener("click", function () {
        retry.disabled = true;
        runScenario(step.retry, false);
      });
      card.appendChild(retry);
      chat.appendChild(card);
      scrollChat();
      if (live) live.textContent = step.title + " " + step.text;
      return id === runId;
    }

    function runSteps(steps, id) {
      var chain = Promise.resolve(true);
      steps.forEach(function (step) {
        chain = chain.then(function (alive) {
          if (!alive || id !== runId) return false;
          if (step.type === "user") {
            setState("idle", "Idle");
            addMsg("You", step.text);
            return wait(420, id);
          }
          if (step.type === "think") {
            setState("thinking", "Thinking");
            var t = addThinking(step.label);
            return wait(step.ms, id).then(function (ok) { t.remove(); return ok; });
          }
          if (step.type === "tool") {
            setState("tool", "Running " + step.name);
            var tool = addTool(step);
            return wait(step.ms, id).then(function (ok) {
              if (ok) finishTool(tool, step);
              return ok;
            });
          }
          if (step.type === "agent") {
            setState("answer", "Answering");
            var bubble = addMsg("Ferro", "");
            return streamInto(bubble, step.text, id).then(function (ok) {
              if (ok && live) live.textContent = step.text;
              return ok;
            });
          }
          if (step.type === "approval") return addApproval(step, id);
          if (step.type === "error") {
            setState("error", "Needs attention");
            return wait(250, id).then(function () { return addError(step, id); });
          }
          return true;
        });
      });
      return chain;
    }

    function setBusy(v) {
      busy = v;
      runBtn.disabled = v;
      stopBtn.disabled = !v;
      chips.forEach(function (c) { c.disabled = v; });
    }
    function runScenario(name, clear) {
      var steps = SCENARIOS[name];
      if (!steps) return;
      runId += 1;
      var id = runId;
      if (clear) chat.innerHTML = "";
      setBusy(true);
      chips.forEach(function (c) {
        c.setAttribute("aria-pressed", String(c.getAttribute("data-scenario") === name));
      });
      runSteps(steps, id).then(function () {
        if (id !== runId) return;
        setBusy(false);
        if (statePill.getAttribute("data-state") !== "error") setState("idle", "Idle");
      });
    }

    runBtn.addEventListener("click", function () {
      var active = $(".chip[aria-pressed='true']");
      runScenario(active ? active.getAttribute("data-scenario") : "invoice", true);
    });
    stopBtn.addEventListener("click", function () {
      runId += 1;
      setBusy(false);
      setState("idle", "Stopped");
      addMsg("Ferro", "Stopped. Nothing further will run from that request.");
    });
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        runScenario(chip.getAttribute("data-scenario"), true);
      });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text || busy) return;
      input.value = "";
      var lower = text.toLowerCase();
      if (lower.indexOf("invoice") >= 0) { runScenario("invoice", false); return; }
      if (lower.indexOf("ticket") >= 0 || lower.indexOf("inbox") >= 0) { runScenario("ticket", false); return; }
      if (lower.indexOf("report") >= 0) { runScenario("report", false); return; }
      if (lower.indexOf("fail") >= 0 || lower.indexOf("sync") >= 0) { runScenario("failure", false); return; }
      runId += 1;
      var id = runId;
      setBusy(true);
      runSteps([
        { type: "user", text: text },
        { type: "think", label: "Working out what this needs", ms: 900 },
        { type: "agent", text: "This is a scripted demo, so Ferro cannot run that one for real here. In the product it would break the request into steps, show you the tools it plans to use, and ask before anything leaves the building. Try one of the scenarios above: invoice checks, inbox triage, the Monday report, or a sync that fails and recovers." }
      ], id).then(function () {
        if (id !== runId) return;
        setBusy(false);
        setState("idle", "Idle");
      });
    });

    /* Opening state: one finished exchange, so the panel reads before anyone presses play. */
    addMsg("You", "Morning. What needs my attention today?");
    addMsg("Ferro", "Two things. INV-2291 does not match its purchase order, and the export job timed out for one workspace twice overnight. Everything else ran clean. Press run demo to watch a full task, tool calls and all.");
    setState("idle", "Idle");
    stopBtn.disabled = true;
  }

  /* ---------- waitlist form ---------- */
  var wl = $("#waitlist-form");
  if (wl) {
    var success = $("#waitlist-success");
    function fieldError(input, message) {
      var field = input.closest(".field");
      if (!field) return;
      field.classList.toggle("has-error", Boolean(message));
      input.setAttribute("aria-invalid", String(Boolean(message)));
      var err = $(".field-error", field);
      if (err && message) err.textContent = message;
    }
    function validate() {
      var ok = true, firstBad = null;
      var name = $("#wl-name"), email = $("#wl-email"), company = $("#wl-company"), size = $("#wl-size");
      var checks = [
        [name, name.value.trim().length >= 2 ? "" : "Add your name so the invite has someone to address."],
        [email, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim()) ? "" : "That email looks incomplete. Check for a missing @ or domain."],
        [company, company.value.trim().length >= 2 ? "" : "Add the company or team name."],
        [size, size.value ? "" : "Pick a team size. It decides which onboarding batch you join."]
      ];
      checks.forEach(function (pair) {
        fieldError(pair[0], pair[1]);
        if (pair[1]) { ok = false; if (!firstBad) firstBad = pair[0]; }
      });
      if (firstBad) firstBad.focus();
      return ok;
    }
    ["wl-name", "wl-email", "wl-company", "wl-size"].forEach(function (id) {
      var input = document.getElementById(id);
      if (input) input.addEventListener("input", function () { fieldError(input, ""); });
    });
    wl.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate()) return;
      var email = $("#wl-email").value.trim();
      var name = $("#wl-name").value.trim().split(" ")[0];
      var queue = 1200 + (email.length * 37) % 480;
      try {
        localStorage.setItem("ferro-waitlist", JSON.stringify({ email: email, queue: queue }));
      } catch (err) { /* storage optional */ }
      wl.hidden = true;
      if (success) {
        success.classList.add("show");
        var nameEl = $("#success-name"); if (nameEl) nameEl.textContent = name;
        var qEl = $("#success-queue"); if (qEl) qEl.textContent = "#" + queue.toLocaleString("en-AU");
        var eEl = $("#success-email"); if (eEl) eEl.textContent = email;
        success.setAttribute("tabindex", "-1");
        success.focus({ preventScroll: false });
      }
    });
    var again = $("#waitlist-again");
    if (again) again.addEventListener("click", function () {
      success.classList.remove("show");
      wl.hidden = false;
      wl.reset();
      $("#wl-name").focus();
    });
  }
})();
