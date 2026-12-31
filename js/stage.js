/* Ferro v2 — document glue. Owns: menu, waitlist form, billing toggle,
   typed command, and Act 1 scroll choreography.
   Drives the metal ONLY through the contract (js/metal.js, hard-stuff owned):
     FerroMetal.mount(stageEl, canvasEl)
     FerroMetal.setProgress(0..1)   scroll morph pool->sheet->gate->ingot
     FerroMetal.setVelocity(-1..1)  scroll velocity, decays internally
     FerroMetal.setGate(heldBool)   gate-beat strain state
   Pointer / heat / poke are handled inside metal.js.
   If metal.js is absent or mount fails, the static ingot SVG stays. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  console.log("%cFERRO%c cast, not generated. The gate is the product.",
    "font-weight:700;letter-spacing:.14em", "");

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
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "Menu";
      }
    });
  }

  /* ---------- pricing billing toggle ---------- */
  var billBtns = $$("[data-billing]");
  if (billBtns.length) {
    var setBilling = function (mode) {
      billBtns.forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-billing") === mode));
      });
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
  }

  /* ---------- waitlist form (front-end only) ---------- */
  var wl = $("#waitlist-form");
  if (wl) {
    var success = $("#waitlist-success");
    function fieldError(input, message) {
      var field = input.closest(".field");
      if (!field) return;
      field.classList.toggle("has-error", Boolean(message));
      input.setAttribute("aria-invalid", String(Boolean(message)));
      var err = $(".field-error", field);
      if (err) err.textContent = message || "";
    }
    function validate() {
      var checks = [
        [$("#wl-name"), $("#wl-name").value.trim().length >= 2 ? "" : "Add your name so the invite has someone to address."],
        [$("#wl-email"), /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($("#wl-email").value.trim()) ? "" : "That email looks incomplete. Check for a missing @ or domain."],
        [$("#wl-company"), $("#wl-company").value.trim().length >= 2 ? "" : "Add the company or team name."],
        [$("#wl-size"), $("#wl-size").value ? "" : "Pick a team size. It decides which onboarding batch you join."]
      ];
      var firstBad = null;
      checks.forEach(function (pair) {
        fieldError(pair[0], pair[1]);
        if (pair[1] && !firstBad) firstBad = pair[0];
      });
      if (firstBad) firstBad.focus();
      return !firstBad;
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
      try { localStorage.setItem("ferro-waitlist", JSON.stringify({ email: email, queue: queue })); } catch (err) {}
      wl.hidden = true;
      if (success) {
        success.classList.add("show");
        var n = $("#success-name"); if (n) n.textContent = name;
        var q = $("#success-queue"); if (q) q.textContent = "#" + queue.toLocaleString("en-AU");
        var em = $("#success-email"); if (em) em.textContent = email;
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

  /* ---------- typed command: typed once when the ledger arrives ---------- */
  var typed = $("#typed-cmd");
  if (typed && !reduced && "IntersectionObserver" in window) {
    var cmd = typed.getAttribute("data-cmd") || typed.textContent;
    typed.textContent = "";
    var io = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      var i = 0;
      (function step() {
        i += 1;
        typed.textContent = cmd.slice(0, i);
        if (i < cmd.length) setTimeout(step, 26);
      })();
    }, { threshold: 0.6 });
    io.observe(typed);
  }

  /* ---------- Act 1: the pour ---------- */
  var pour = $("#pour"), stage = $("#stage"), canvas = $("#metal");
  if (!pour || !stage || !canvas) return;

  var metal = (typeof window.FerroMetal === "object" && window.FerroMetal) || null;
  var mounted = false;
  function mountMetal() {
    if (!metal || mounted || reduced) return;
    try {
      /* metal.js adds .metal-ready to the stage after its first frame and
         .no-webgl on fallback; the still retires on that signal, not a timer. */
      var result = metal.mount(stage, canvas, {
        onReady: function () { mounted = true; kick(); },
        onFallback: function () { mounted = false; }
      });
      if (!result) return; /* no canvas: static ingot stays */
      mounted = true; /* contract calls are safe pre-ready; progress applies on first frame */
    } catch (err) { /* static ingot stays */ }
  }
  if ("requestIdleCallback" in window) requestIdleCallback(mountMetal, { timeout: 1200 });
  else setTimeout(mountMetal, 200);

  /* ---------- hero: hand it a job ----------
     The microinteraction is the product in miniature. Pick a job and the
     iron gathers into the sheet (reading), stops at the gate (held, heat
     rim), and waits — the evidence line shows what it is holding. Then it
     cools and melts back to the pool, still holding it. Nothing is sent;
     that is the point. Scrolling cancels: the pour owns the metal then. */
  var JOBS = {
    invoices: {
      working: "reading 14 invoices against purchase orders",
      found: "13 matched · 1 does not",
      evidence: "INV-2291 · billed $1,140 · PO-881 covers $912 · gap $228 · held"
    },
    tickets: {
      working: "reading 23 unread tickets",
      found: "6 billing · 2 outage reports · 15 replies drafted",
      evidence: "2 outage reports · same workspace · replies drafted, unsent · held"
    },
    report: {
      working: "querying shipments, refunds, supplier lead times",
      found: "1,284 shipped · 31 refunds · slowest: Halloway Print, 9.4 days",
      evidence: "Monday report drafted · queries attached · not sent · held"
    }
  };
  var jobBtns = $$(".job[data-job]");
  var heroEvidence = $("#hero-evidence");
  var heroStatus = $("#hero-status");
  var jobRunning = false;
  var jobRaf = null;

  function setJobPressed(name) {
    jobBtns.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-job") === name));
      b.disabled = jobRunning;
    });
  }
  function endJobRun(cancelled) {
    jobRunning = false;
    if (jobRaf) cancelAnimationFrame(jobRaf);
    jobRaf = null;
    if (mounted && metal.setWarmth) metal.setWarmth(0);
    if (cancelled && heroStatus) heroStatus.textContent = "";
    jobBtns.forEach(function (b) { b.disabled = false; });
  }
  function runJob(name) {
    var job = JOBS[name];
    if (!job || jobRunning) return;
    setJobPressed(name);
    if (reduced) {
      if (heroEvidence) heroEvidence.textContent = job.evidence;
      if (heroStatus) heroStatus.textContent = "waiting for you";
      return;
    }
    jobRunning = true;
    setJobPressed(name);
    var start = performance.now();
    /* [endMs, progressFrom, progressTo, status] — sheet, hold, gate, hold, melt */
    var phases = [
      [1000, 0, 0.34, job.working],
      [1700, 0.34, 0.34, job.found],
      [2600, 0.34, 0.66, "waiting for you"],
      [4400, 0.66, 0.66, "waiting for you"],
      [5600, 0.66, 0, ""]
    ];
    var evidenceSwapped = false, gateSet = false;
    if (mounted && metal.setWarmth) metal.setWarmth(0.22);
    function frame(now) {
      if (!jobRunning) return;
      var t = now - start;
      var phase = phases[phases.length - 1], prevEnd = 0;
      for (var i = 0; i < phases.length; i++) {
        if (t <= phases[i][0]) { phase = phases[i]; prevEnd = i ? phases[i - 1][0] : 0; break; }
      }
      var f = Math.min(1, Math.max(0, (t - prevEnd) / (phase[0] - prevEnd)));
      var eased = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
      var progress = phase[1] + (phase[2] - phase[1]) * eased;
      if (mounted) metal.setProgress(progress);
      if (heroStatus && heroStatus.textContent !== phase[3]) heroStatus.textContent = phase[3];
      if (t >= 1700 && !evidenceSwapped) {
        evidenceSwapped = true;
        if (heroEvidence) heroEvidence.textContent = job.evidence;
      }
      if (t >= 2000 && !gateSet) {
        gateSet = true;
        if (mounted) metal.setGate(true);
      }
      if (t >= 4400 && mounted && metal.setWarmth) metal.setWarmth(0);
      if (t >= phases[phases.length - 1][0]) { endJobRun(false); return; }
      jobRaf = requestAnimationFrame(frame);
    }
    jobRaf = requestAnimationFrame(frame);
  }
  jobBtns.forEach(function (b) {
    b.addEventListener("click", function () { runJob(b.getAttribute("data-job")); });
  });
  window.addEventListener("scroll", function () {
    if (jobRunning) endJobRun(true);
  }, { passive: true });

  if (reduced) return; /* stacked beats, static ingot, identical content */

  document.documentElement.classList.add("pour-live");
  var beats = $$(".beat", pour);
  /* progress thresholds: pool | sheet | gate (held) | ingot */
  var THRESHOLDS = [0, 0.27, 0.52, 0.8];
  var GATE_FROM = 0.52, GATE_TO = 0.79;
  var target = 0, shown = 0, lastScrollY = window.scrollY, velocity = 0;
  var activeBeat = 1, gateHeld = null, rafId = null, lastFrame = 0;

  function readTarget() {
    var rect = pour.getBoundingClientRect();
    var runway = rect.height - window.innerHeight;
    target = runway > 0 ? Math.min(1, Math.max(0, -rect.top / runway)) : 0;
    var dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    velocity = Math.max(-1, Math.min(1, dy / 90));
  }
  function apply(now) {
    /* catch-up smoothing, hand-rolled scrub; time-based so the pour settles
       in ~0.6s regardless of frame rate */
    var dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / 60;
    lastFrame = now;
    shown += (target - shown) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - shown) < 0.0004) shown = target;
    velocity *= 0.92;
    if (mounted && !jobRunning) {
      metal.setProgress(shown);
      if (Math.abs(velocity) > 0.001) metal.setVelocity(velocity);
    }
    var beat = 1;
    for (var i = 0; i < THRESHOLDS.length; i++) if (shown >= THRESHOLDS[i]) beat = i + 1;
    if (beat !== activeBeat) {
      activeBeat = beat;
      pour.setAttribute("data-beat", String(beat));
      beats.forEach(function (b) {
        b.setAttribute("data-active", String(Number(b.getAttribute("data-beat")) === beat));
      });
    }
    var held = shown >= GATE_FROM && shown <= GATE_TO;
    if (held !== gateHeld) {
      gateHeld = held;
      pour.setAttribute("data-gate", held ? "held" : "open");
      if (mounted) metal.setGate(held);
    }
    if (shown !== target || Math.abs(velocity) > 0.001) {
      rafId = requestAnimationFrame(apply);
    } else {
      rafId = null;
      lastFrame = 0;
    }
  }
  function kick() {
    readTarget();
    if (rafId === null) rafId = requestAnimationFrame(apply);
  }
  window.addEventListener("scroll", kick, { passive: true });
  window.addEventListener("resize", kick);
  kick();
})();
